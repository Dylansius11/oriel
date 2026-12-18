use crate::events::{BadDebt, Foreclosed, LoanClosed};
use crate::math::{
    accrue_virtual, check_ltv_ge, collateral_value, compute_foreclosure, compute_rate_bps,
    debt_due, i256, u_scale, ForeclosureInput,
};
use crate::storage::{
    bump_persistent, is_sac_authorized, load_asset_config, load_init, load_live_loan,
    load_open_count, load_params, load_pool, read_fresh_nav, save_pool,
};
use crate::types::{
    AccountClient, CloseReason, ForeclosureReceipt, MarketError, MarketKey, MAX_AMOUNT,
};
use soroban_sdk::{token, Address, Env};

pub fn foreclose(
    env: &Env,
    loan_id: u64,
    liquidator: Address,
) -> Result<ForeclosureReceipt, MarketError> {
    let init = load_init(env)?;
    let mut loan = load_live_loan(env, loan_id)?;

    let allowed: bool = env
        .storage()
        .persistent()
        .get(&MarketKey::Liquidator(liquidator.clone()))
        .unwrap_or(false);
    if !allowed {
        return Err(MarketError::LiquidatorNotAllowed);
    }

    let cfg = load_asset_config(env, &loan.asset)?;
    let nav = read_fresh_nav(env, &cfg)?;

    if !is_sac_authorized(env, &loan.asset, &liquidator) {
        return Err(MarketError::LiquidatorNotAllowed);
    }
    if !is_sac_authorized(env, &loan.asset, &loan.account) {
        return Err(MarketError::CollateralFrozen);
    }

    let params = load_params(env)?;
    let now = env.ledger().timestamp();
    let mut pool = accrue_virtual(env, &load_pool(env)?, &params, now)?;

    let bal = token::TokenClient::new(env, &loan.asset).balance(&loan.account);
    let effective = loan.pledged.min(bal);
    let val = collateral_value(env, effective, nav.price)?;
    let debt = debt_due(env, loan.debt_units, pool.index)?;

    if !check_ltv_ge(env, debt, val, cfg.liquidation_bps) {
        return Err(MarketError::NotForeclosable);
    }

    let receipt = compute_foreclosure(
        env,
        &ForeclosureInput {
            loan_units: loan.debt_units,
            index: pool.index,
            effective,
            nav: nav.price,
            discount_bps: cfg.discount_bps,
            fee_bps: cfg.foreclosure_fee_bps,
            existing_reserve_num: &pool.reserve_num,
        },
    )?;

    liquidator.require_auth();

    let self_addr = env.current_contract_address();
    let new_cash = pool
        .cash
        .checked_add(receipt.proceeds)
        .ok_or(MarketError::ArithmeticLimit)?;
    if new_cash > MAX_AMOUNT {
        return Err(MarketError::ArithmeticLimit);
    }

    if receipt.proceeds > 0 {
        let stable = token::TokenClient::new(env, &init.stablecoin);
        if stable.allowance(&liquidator, &self_addr) >= receipt.proceeds {
            stable.transfer_from(&self_addr, &liquidator, &self_addr, &receipt.proceeds);
        } else {
            stable.transfer(&liquidator, &self_addr, &receipt.proceeds);
        }
    }

    let u_sc = u_scale(env);
    let erased_debt_num = i256(env, loan.debt_units)
        .checked_mul(&i256(env, pool.index))
        .ok_or(MarketError::ArithmeticLimit)?;
    let debt_paid = receipt
        .debt
        .checked_sub(receipt.bad_debt)
        .ok_or(MarketError::ArithmeticLimit)?;
    let debt_paid_num = i256(env, debt_paid)
        .checked_mul(&u_sc)
        .ok_or(MarketError::ArithmeticLimit)?;
    let fee_num = i256(env, receipt.fee_collected)
        .checked_mul(&u_sc)
        .ok_or(MarketError::ArithmeticLimit)?;

    if erased_debt_num > debt_paid_num {
        pool.reserve_num = pool
            .reserve_num
            .checked_sub(&receipt.reserve_loss_num)
            .and_then(|v| v.checked_add(&fee_num))
            .ok_or(MarketError::ArithmeticLimit)?;
    } else {
        let rounding_surplus = debt_paid_num
            .checked_sub(&erased_debt_num)
            .ok_or(MarketError::ArithmeticLimit)?;
        pool.reserve_num = pool
            .reserve_num
            .checked_add(&rounding_surplus)
            .and_then(|v| v.checked_add(&fee_num))
            .ok_or(MarketError::ArithmeticLimit)?;
    }

    pool.cash = new_cash;
    pool.debt_units = pool
        .debt_units
        .checked_sub(loan.debt_units)
        .ok_or(MarketError::ArithmeticLimit)?;
    let (_, new_rate) = compute_rate_bps(env, pool.cash, pool.debt_units, pool.index, &params)?;
    pool.rate_bps = new_rate;
    save_pool(env, &pool);

    let close_reason = if receipt.bad_debt > 0 {
        CloseReason::ForeclosedBadDebt
    } else {
        CloseReason::Foreclosed
    };

    let account_addr = loan.account.clone();
    let asset_addr = loan.asset.clone();
    loan.debt_units = 0;
    loan.pledged = 0;
    loan.closed_at = Some(now);
    loan.close_reason = close_reason;

    let loan_key = MarketKey::Loan(loan_id);
    env.storage().persistent().set(&loan_key, &loan);
    bump_persistent(env, &loan_key);
    env.storage()
        .persistent()
        .remove(&MarketKey::Active(account_addr.clone()));
    let open = load_open_count(env).saturating_sub(1);
    env.storage().instance().set(&MarketKey::OpenCount, &open);

    // Release sold shares directly from OrielAccount to liquidator and clear the lien
    let rel_res = AccountClient::new(env, &account_addr).try_release_to_liquidator(
        &self_addr,
        &asset_addr,
        &loan_id,
        &receipt.shares_sold,
        &liquidator,
    );
    match rel_res {
        Ok(Ok(sold)) if sold == receipt.shares_sold => {}
        _ => return Err(MarketError::CollateralFrozen),
    }

    Foreclosed {
        loan_id,
        liquidator,
        account: account_addr.clone(),
        receipt: receipt.clone(),
    }
    .publish(env);

    if receipt.bad_debt > 0 {
        BadDebt {
            loan_id,
            account: account_addr.clone(),
            unpaid: receipt.bad_debt,
            reserve_loss_num: receipt.reserve_loss_num.clone(),
            lp_loss_num: receipt.lp_loss_num.clone(),
        }
        .publish(env);
    }

    LoanClosed {
        loan_id,
        account: account_addr,
        close_reason,
        timestamp: now,
    }
    .publish(env);

    Ok(receipt)
}
