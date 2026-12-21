use crate::events::{
    CollateralAdded, CollateralReleased, LoanClosed, LoanDrawn, LoanOpened, LoanRepaid,
    RescueRepaid,
};
use crate::math::{
    accrue_virtual, available_cash, burn_debt_units_partial, check_ltv_ge, check_ltv_le,
    collateral_value, compute_max_draw, compute_rate_bps, debt_due, i256, liquidation_nav,
    ltv_bps_display, mint_debt_units, origination_fee, u_scale,
};
use crate::storage::{
    bump_instance, bump_persistent, is_sac_authorized, load_asset_config, load_init,
    load_live_loan, load_open_count, load_params, load_pool, read_fresh_nav, save_pool,
};
use crate::types::{
    AccountClient, AccountRepayment, AssetConfig, CloseReason, CollateralMode, FactoryClient,
    Health, Loan, LoanQuote, LoanState, MarketError, MarketInit, MarketKey, MaybeNavReading,
    NavFeedClient, NavReading, Params, Pool, RepayMode, Repayment, RescuePolicy, DAY_SECS,
    MAX_AMOUNT, MAX_DEBT_UNITS,
};
use soroban_sdk::{token, Address, Env};

struct FullRepayCtx<'a> {
    init: &'a MarketInit,
    params: &'a Params,
    loan_id: u64,
    payer: &'a Address,
    debt: i128,
}

fn quote_refusal(code: MarketError) -> LoanQuote {
    LoanQuote {
        projected_rate_bps: 0,
        ltv_bps: 0,
        liquidation_nav: 0,
        origination_fee: 0,
        max_draw: 0,
        refusal: Some(code as u32),
    }
}

fn execute_full_repay(
    env: &Env,
    ctx: &FullRepayCtx<'_>,
    pool: &mut Pool,
    loan: &mut Loan,
    skip_account_callback: bool,
) -> Result<(Repayment, i128), MarketError> {
    let self_addr = env.current_contract_address();
    let u_sc = u_scale(env);
    let now = env.ledger().timestamp();

    let new_cash = pool
        .cash
        .checked_add(ctx.debt)
        .ok_or(MarketError::ArithmeticLimit)?;
    if new_cash > MAX_AMOUNT {
        return Err(MarketError::ArithmeticLimit);
    }

    if ctx.debt > 0 {
        let stable = token::TokenClient::new(env, &ctx.init.stablecoin);
        if stable.allowance(ctx.payer, &self_addr) >= ctx.debt {
            stable.transfer_from(&self_addr, ctx.payer, &self_addr, &ctx.debt);
        } else {
            stable.transfer(ctx.payer, &self_addr, &ctx.debt);
        }
    }

    let burned_units = loan.debt_units;
    let erased_debt_num = i256(env, burned_units)
        .checked_mul(&i256(env, pool.index))
        .ok_or(MarketError::ArithmeticLimit)?;
    let cash_in_num = i256(env, ctx.debt)
        .checked_mul(&u_sc)
        .ok_or(MarketError::ArithmeticLimit)?;
    if cash_in_num > erased_debt_num {
        let diff = cash_in_num
            .checked_sub(&erased_debt_num)
            .ok_or(MarketError::ArithmeticLimit)?;
        pool.reserve_num = pool
            .reserve_num
            .checked_add(&diff)
            .ok_or(MarketError::ArithmeticLimit)?;
    }

    pool.cash = new_cash;
    pool.debt_units = pool
        .debt_units
        .checked_sub(burned_units)
        .ok_or(MarketError::ArithmeticLimit)?;
    let (_, new_rate) = compute_rate_bps(env, pool.cash, pool.debt_units, pool.index, ctx.params)?;
    pool.rate_bps = new_rate;
    save_pool(env, pool);

    let old_pledged = loan.pledged;
    loan.debt_units = 0;
    loan.pledged = 0;
    loan.closed_at = Some(now);
    loan.close_reason = CloseReason::Repaid;

    let loan_key = MarketKey::Loan(ctx.loan_id);
    env.storage().persistent().set(&loan_key, loan);
    bump_persistent(env, &loan_key);
    env.storage()
        .persistent()
        .remove(&MarketKey::Active(loan.account.clone()));
    let open = load_open_count(env).saturating_sub(1);
    env.storage().instance().set(&MarketKey::OpenCount, &open);

    if old_pledged > 0 && !skip_account_callback {
        AccountClient::new(env, &loan.account).release_lien(
            &self_addr,
            &loan.asset,
            &ctx.loan_id,
            &old_pledged,
        );
    }

    LoanRepaid {
        loan_id: ctx.loan_id,
        payer: ctx.payer.clone(),
        paid: ctx.debt,
        debt_remaining: 0,
    }
    .publish(env);
    LoanClosed {
        loan_id: ctx.loan_id,
        account: loan.account.clone(),
        close_reason: CloseReason::Repaid,
        timestamp: now,
    }
    .publish(env);

    Ok((
        Repayment {
            paid: ctx.debt,
            debt_remaining: 0,
            closed: true,
        },
        old_pledged,
    ))
}

pub fn open_loan(
    env: &Env,
    account: Address,
    asset: Address,
    pledge: i128,
    draw: i128,
) -> Result<u64, MarketError> {
    open_loan_impl(env, account, asset, pledge, draw, false)
}

pub fn open_loan_by_account(
    env: &Env,
    account: Address,
    asset: Address,
    pledge: i128,
    draw: i128,
) -> Result<u64, MarketError> {
    open_loan_impl(env, account, asset, pledge, draw, true)
}

fn open_loan_impl(
    env: &Env,
    account: Address,
    asset: Address,
    pledge: i128,
    draw: i128,
    skip_account_callback: bool,
) -> Result<u64, MarketError> {
    let init = load_init(env)?;
    if asset != init.collateral {
        return Err(MarketError::UnknownIssuer);
    }
    let cfg = load_asset_config(env, &asset)?;
    if !cfg.enabled {
        return Err(MarketError::AssetDisabled);
    }
    let nav = read_fresh_nav(env, &cfg)?;

    if !FactoryClient::new(env, &init.factory).is_oriel_account(&account) {
        return Err(MarketError::NotOrielAccount);
    }
    let active_key = MarketKey::Active(account.clone());
    if env.storage().persistent().has(&active_key) {
        return Err(MarketError::LoanAlreadyOpen);
    }

    account.require_auth();

    if !(1..=MAX_AMOUNT).contains(&pledge) || !(1..=MAX_AMOUNT).contains(&draw) {
        return Err(MarketError::InvalidAmount);
    }
    if !is_sac_authorized(env, &asset, &account) {
        return Err(MarketError::CollateralFrozen);
    }

    let params = load_params(env)?;
    let now = env.ledger().timestamp();
    let mut pool = accrue_virtual(env, &load_pool(env)?, &params, now)?;
    let avail = available_cash(env, &pool)?;
    if draw > avail {
        return Err(MarketError::PoolCashLow);
    }

    let loan_id: u64 = env
        .storage()
        .instance()
        .get(&MarketKey::NextLoan)
        .unwrap_or(1);
    let next_id = loan_id.checked_add(1).ok_or(MarketError::ArithmeticLimit)?;
    env.storage().instance().set(&MarketKey::NextLoan, &next_id);

    let self_addr = env.current_contract_address();
    if !skip_account_callback {
        AccountClient::new(env, &account).register_lien(&self_addr, &asset, &loan_id, &pledge);
    }

    let bal = token::TokenClient::new(env, &asset).balance(&account);
    if bal < pledge {
        return Err(MarketError::InvalidAmount);
    }
    let effective = pledge.min(bal);
    let val = collateral_value(env, effective, nav.price)?;

    let fee = origination_fee(env, draw, params.origination_bps)?;
    let gross = draw.checked_add(fee).ok_or(MarketError::ArithmeticLimit)?;
    if gross > MAX_AMOUNT {
        return Err(MarketError::ArithmeticLimit);
    }
    let minted_units = mint_debt_units(env, gross, pool.index)?;
    let new_pool_units = pool
        .debt_units
        .checked_add(minted_units)
        .ok_or(MarketError::ArithmeticLimit)?;
    if new_pool_units > MAX_DEBT_UNITS {
        return Err(MarketError::ArithmeticLimit);
    }

    let debt = debt_due(env, minted_units, pool.index)?;
    if !check_ltv_le(env, debt, val, cfg.max_ltv_bps) {
        return Err(MarketError::OverMaxLtv);
    }
    let ltv_bps = ltv_bps_display(env, debt, val);

    let u_sc = u_scale(env);
    let added_debt_num = i256(env, minted_units)
        .checked_mul(&i256(env, pool.index))
        .ok_or(MarketError::ArithmeticLimit)?;
    let draw_num = i256(env, draw)
        .checked_mul(&u_sc)
        .ok_or(MarketError::ArithmeticLimit)?;
    let res_delta = added_debt_num
        .checked_sub(&draw_num)
        .ok_or(MarketError::ArithmeticLimit)?;
    pool.reserve_num = pool
        .reserve_num
        .checked_add(&res_delta)
        .ok_or(MarketError::ArithmeticLimit)?;
    pool.cash = pool
        .cash
        .checked_sub(draw)
        .ok_or(MarketError::ArithmeticLimit)?;
    pool.debt_units = new_pool_units;
    let (_, new_rate) = compute_rate_bps(env, pool.cash, pool.debt_units, pool.index, &params)?;
    pool.rate_bps = new_rate;
    save_pool(env, &pool);

    let loan = Loan {
        account: account.clone(),
        asset: asset.clone(),
        pledged: pledge,
        debt_units: minted_units,
        opened_at: now,
        closed_at: None,
        close_reason: CloseReason::None,
    };
    let loan_key = MarketKey::Loan(loan_id);
    env.storage().persistent().set(&loan_key, &loan);
    bump_persistent(env, &loan_key);
    env.storage().persistent().set(&active_key, &loan_id);
    bump_persistent(env, &active_key);
    let open = load_open_count(env)
        .checked_add(1)
        .ok_or(MarketError::ArithmeticLimit)?;
    env.storage().instance().set(&MarketKey::OpenCount, &open);

    token::TokenClient::new(env, &init.stablecoin).transfer(&self_addr, &account, &draw);

    LoanOpened {
        loan_id,
        account,
        asset,
        pledged: pledge,
        draw,
        origination_fee: fee,
        debt,
        nav: nav.price,
        ltv_bps,
    }
    .publish(env);

    Ok(loan_id)
}

pub fn borrow_more(env: &Env, loan_id: u64, draw: i128) -> Result<i128, MarketError> {
    let init = load_init(env)?;
    let mut loan = load_live_loan(env, loan_id)?;
    let cfg = load_asset_config(env, &loan.asset)?;
    if !cfg.enabled {
        return Err(MarketError::AssetDisabled);
    }
    let nav = read_fresh_nav(env, &cfg)?;
    loan.account.require_auth();

    if !(1..=MAX_AMOUNT).contains(&draw) {
        return Err(MarketError::InvalidAmount);
    }
    if !is_sac_authorized(env, &loan.asset, &loan.account) {
        return Err(MarketError::CollateralFrozen);
    }

    let params = load_params(env)?;
    let mut pool = accrue_virtual(env, &load_pool(env)?, &params, env.ledger().timestamp())?;
    let avail = available_cash(env, &pool)?;
    if draw > avail {
        return Err(MarketError::PoolCashLow);
    }

    let fee = origination_fee(env, draw, params.origination_bps)?;
    let gross = draw.checked_add(fee).ok_or(MarketError::ArithmeticLimit)?;
    if gross > MAX_AMOUNT {
        return Err(MarketError::ArithmeticLimit);
    }
    let minted_units = mint_debt_units(env, gross, pool.index)?;
    let new_loan_units = loan
        .debt_units
        .checked_add(minted_units)
        .ok_or(MarketError::ArithmeticLimit)?;
    let new_pool_units = pool
        .debt_units
        .checked_add(minted_units)
        .ok_or(MarketError::ArithmeticLimit)?;
    if new_loan_units > MAX_DEBT_UNITS || new_pool_units > MAX_DEBT_UNITS {
        return Err(MarketError::ArithmeticLimit);
    }

    let debt_after = debt_due(env, new_loan_units, pool.index)?;
    let bal = token::TokenClient::new(env, &loan.asset).balance(&loan.account);
    let effective = loan.pledged.min(bal);
    let val = collateral_value(env, effective, nav.price)?;
    if !check_ltv_le(env, debt_after, val, cfg.max_ltv_bps) {
        return Err(MarketError::OverMaxLtv);
    }

    let u_sc = u_scale(env);
    let added_debt_num = i256(env, minted_units)
        .checked_mul(&i256(env, pool.index))
        .ok_or(MarketError::ArithmeticLimit)?;
    let draw_num = i256(env, draw)
        .checked_mul(&u_sc)
        .ok_or(MarketError::ArithmeticLimit)?;
    let res_delta = added_debt_num
        .checked_sub(&draw_num)
        .ok_or(MarketError::ArithmeticLimit)?;
    pool.reserve_num = pool
        .reserve_num
        .checked_add(&res_delta)
        .ok_or(MarketError::ArithmeticLimit)?;
    pool.cash = pool
        .cash
        .checked_sub(draw)
        .ok_or(MarketError::ArithmeticLimit)?;
    pool.debt_units = new_pool_units;
    let (_, new_rate) = compute_rate_bps(env, pool.cash, pool.debt_units, pool.index, &params)?;
    pool.rate_bps = new_rate;
    save_pool(env, &pool);

    loan.debt_units = new_loan_units;
    let loan_key = MarketKey::Loan(loan_id);
    env.storage().persistent().set(&loan_key, &loan);
    bump_persistent(env, &loan_key);

    let self_addr = env.current_contract_address();
    token::TokenClient::new(env, &init.stablecoin).transfer(&self_addr, &loan.account, &draw);

    LoanDrawn {
        loan_id,
        account: loan.account,
        draw,
        origination_fee: fee,
        debt_after,
    }
    .publish(env);

    Ok(debt_after)
}

pub fn add_collateral(
    env: &Env,
    loan_id: u64,
    amount: i128,
    mode: CollateralMode,
) -> Result<i128, MarketError> {
    let (_, new_pledged) = add_collateral_impl(env, loan_id, amount, mode, false)?;
    Ok(new_pledged)
}

pub fn add_collateral_by_account(
    env: &Env,
    loan_id: u64,
    amount: i128,
) -> Result<(Address, i128), MarketError> {
    add_collateral_impl(env, loan_id, amount, CollateralMode::Owner, true)
}

fn add_collateral_impl(
    env: &Env,
    loan_id: u64,
    amount: i128,
    mode: CollateralMode,
    skip_account_callback: bool,
) -> Result<(Address, i128), MarketError> {
    let mut loan = load_live_loan(env, loan_id)?;
    loan.account.require_auth();

    if !(1..=MAX_AMOUNT).contains(&amount) {
        return Err(MarketError::InvalidAmount);
    }
    if !is_sac_authorized(env, &loan.asset, &loan.account) {
        return Err(MarketError::CollateralFrozen);
    }

    if mode == CollateralMode::Helper {
        let cfg = load_asset_config(env, &loan.asset)?;
        if !cfg.enabled {
            return Err(MarketError::AssetDisabled);
        }
        let nav = read_fresh_nav(env, &cfg)?;
        let policy = load_enabled_rescue(env, &loan.account, &cfg)?;
        let params = load_params(env)?;
        let pool = accrue_virtual(env, &load_pool(env)?, &params, env.ledger().timestamp())?;
        let debt = debt_due(env, loan.debt_units, pool.index)?;
        let bal = token::TokenClient::new(env, &loan.asset).balance(&loan.account);
        let effective = loan.pledged.min(bal);
        let val = collateral_value(env, effective, nav.price)?;
        let threshold_bps = policy.warning_bps.max(cfg.warning_bps);
        if !check_ltv_ge(env, debt, val, threshold_bps) {
            return Err(MarketError::RescueNotAllowed);
        }
    }

    let new_pledged = loan
        .pledged
        .checked_add(amount)
        .ok_or(MarketError::ArithmeticLimit)?;
    if new_pledged > MAX_AMOUNT {
        return Err(MarketError::ArithmeticLimit);
    }

    let self_addr = env.current_contract_address();
    if !skip_account_callback {
        AccountClient::new(env, &loan.account).register_lien(
            &self_addr,
            &loan.asset,
            &loan_id,
            &amount,
        );
    }

    let asset = loan.asset.clone();
    loan.pledged = new_pledged;
    let loan_key = MarketKey::Loan(loan_id);
    env.storage().persistent().set(&loan_key, &loan);
    bump_persistent(env, &loan_key);
    bump_instance(env);

    CollateralAdded {
        loan_id,
        account: loan.account,
        added: amount,
        total_pledged: new_pledged,
    }
    .publish(env);

    Ok((asset, new_pledged))
}

pub fn release_collateral(env: &Env, loan_id: u64, amount: i128) -> Result<i128, MarketError> {
    let (_, pledge_after) = release_collateral_impl(env, loan_id, amount, false)?;
    Ok(pledge_after)
}

pub fn release_collateral_by_account(
    env: &Env,
    loan_id: u64,
    amount: i128,
) -> Result<(Address, i128), MarketError> {
    release_collateral_impl(env, loan_id, amount, true)
}

fn release_collateral_impl(
    env: &Env,
    loan_id: u64,
    amount: i128,
    skip_account_callback: bool,
) -> Result<(Address, i128), MarketError> {
    let mut loan = load_live_loan(env, loan_id)?;
    let cfg = load_asset_config(env, &loan.asset)?;
    if !cfg.enabled {
        return Err(MarketError::AssetDisabled);
    }
    let nav = read_fresh_nav(env, &cfg)?;
    loan.account.require_auth();

    if amount <= 0 || amount > loan.pledged {
        return Err(MarketError::InvalidAmount);
    }
    if !is_sac_authorized(env, &loan.asset, &loan.account) {
        return Err(MarketError::CollateralFrozen);
    }

    let params = load_params(env)?;
    let pool = accrue_virtual(env, &load_pool(env)?, &params, env.ledger().timestamp())?;
    let debt = debt_due(env, loan.debt_units, pool.index)?;

    let pledge_after = loan
        .pledged
        .checked_sub(amount)
        .ok_or(MarketError::ArithmeticLimit)?;
    let bal = token::TokenClient::new(env, &loan.asset).balance(&loan.account);
    let effective_after = pledge_after.min(bal);
    let val_after = collateral_value(env, effective_after, nav.price)?;
    if !check_ltv_le(env, debt, val_after, cfg.max_ltv_bps) {
        return Err(MarketError::OverMaxLtv);
    }

    let self_addr = env.current_contract_address();
    if !skip_account_callback {
        AccountClient::new(env, &loan.account).release_lien(
            &self_addr,
            &loan.asset,
            &loan_id,
            &amount,
        );
    }

    let asset = loan.asset.clone();
    save_pool(env, &pool);
    loan.pledged = pledge_after;
    let loan_key = MarketKey::Loan(loan_id);
    env.storage().persistent().set(&loan_key, &loan);
    bump_persistent(env, &loan_key);

    CollateralReleased {
        loan_id,
        account: loan.account,
        released: amount,
        total_pledged: pledge_after,
    }
    .publish(env);

    Ok((asset, pledge_after))
}

fn load_enabled_rescue(
    env: &Env,
    account: &Address,
    cfg: &AssetConfig,
) -> Result<RescuePolicy, MarketError> {
    let Some(policy) = AccountClient::new(env, account).autopilot_status() else {
        return Err(MarketError::RescueNotAllowed);
    };
    if !policy.enabled
        || policy.warning_bps < cfg.max_ltv_bps
        || policy.warning_bps >= cfg.liquidation_bps
    {
        return Err(MarketError::RescueNotAllowed);
    }
    Ok(policy)
}

struct PartialRepayCtx<'a> {
    init: &'a MarketInit,
    params: &'a Params,
    loan_id: u64,
    payer: &'a Address,
    paid: i128,
}

fn settle_partial_repay(
    env: &Env,
    ctx: &PartialRepayCtx<'_>,
    pool: &mut Pool,
    loan: &mut Loan,
) -> Result<Repayment, MarketError> {
    let new_cash = pool
        .cash
        .checked_add(ctx.paid)
        .ok_or(MarketError::ArithmeticLimit)?;
    if new_cash > MAX_AMOUNT {
        return Err(MarketError::ArithmeticLimit);
    }

    let self_addr = env.current_contract_address();
    let stable = token::TokenClient::new(env, &ctx.init.stablecoin);
    if stable.allowance(ctx.payer, &self_addr) >= ctx.paid {
        stable.transfer_from(&self_addr, ctx.payer, &self_addr, &ctx.paid);
    } else {
        stable.transfer(ctx.payer, &self_addr, &ctx.paid);
    }

    let burned_units = burn_debt_units_partial(env, ctx.paid, pool.index)?;
    let u_sc = u_scale(env);
    let erased_debt_num = i256(env, burned_units)
        .checked_mul(&i256(env, pool.index))
        .ok_or(MarketError::ArithmeticLimit)?;
    let cash_in_num = i256(env, ctx.paid)
        .checked_mul(&u_sc)
        .ok_or(MarketError::ArithmeticLimit)?;
    if cash_in_num > erased_debt_num {
        let diff = cash_in_num
            .checked_sub(&erased_debt_num)
            .ok_or(MarketError::ArithmeticLimit)?;
        pool.reserve_num = pool
            .reserve_num
            .checked_add(&diff)
            .ok_or(MarketError::ArithmeticLimit)?;
    }

    pool.cash = new_cash;
    pool.debt_units = pool
        .debt_units
        .checked_sub(burned_units)
        .ok_or(MarketError::ArithmeticLimit)?;
    loan.debt_units = loan
        .debt_units
        .checked_sub(burned_units)
        .ok_or(MarketError::ArithmeticLimit)?;
    let (_, new_rate) = compute_rate_bps(env, pool.cash, pool.debt_units, pool.index, ctx.params)?;
    pool.rate_bps = new_rate;
    save_pool(env, pool);

    let loan_key = MarketKey::Loan(ctx.loan_id);
    env.storage().persistent().set(&loan_key, loan);
    bump_persistent(env, &loan_key);

    let debt_remaining = debt_due(env, loan.debt_units, pool.index)?;

    LoanRepaid {
        loan_id: ctx.loan_id,
        payer: ctx.payer.clone(),
        paid: ctx.paid,
        debt_remaining,
    }
    .publish(env);

    Ok(Repayment {
        paid: ctx.paid,
        debt_remaining,
        closed: false,
    })
}

pub fn repay(
    env: &Env,
    loan_id: u64,
    payer: Address,
    amount: i128,
    mode: RepayMode,
) -> Result<Repayment, MarketError> {
    let init = load_init(env)?;
    let mut loan = load_live_loan(env, loan_id)?;
    payer.require_auth();

    if !(1..=MAX_AMOUNT).contains(&amount) {
        return Err(MarketError::InvalidAmount);
    }

    let params = load_params(env)?;
    let mut pool = accrue_virtual(env, &load_pool(env)?, &params, env.ledger().timestamp())?;
    let debt = debt_due(env, loan.debt_units, pool.index)?;
    let paid = amount.min(debt);

    let rescue_remaining = if mode == RepayMode::Rescue {
        if payer != loan.account {
            return Err(MarketError::RescueNotAllowed);
        }
        let cfg = load_asset_config(env, &loan.asset)?;
        let nav = read_fresh_nav(env, &cfg)?;
        let policy = load_enabled_rescue(env, &loan.account, &cfg)?;
        let bal = token::TokenClient::new(env, &loan.asset).balance(&loan.account);
        let effective = loan.pledged.min(bal);
        let val = collateral_value(env, effective, nav.price)?;
        let threshold_bps = policy.warning_bps.max(cfg.warning_bps);
        if !check_ltv_ge(env, debt, val, threshold_bps) {
            return Err(MarketError::RescueNotAllowed);
        }
        let self_addr = env.current_contract_address();
        let rem = AccountClient::new(env, &loan.account).consume_rescue(&self_addr, &paid);
        Some(rem)
    } else {
        None
    };

    let (rep, _) = if paid == debt {
        let ctx = FullRepayCtx {
            init: &init,
            params: &params,
            loan_id,
            payer: &payer,
            debt,
        };
        execute_full_repay(env, &ctx, &mut pool, &mut loan, false)?
    } else {
        let ctx = PartialRepayCtx {
            init: &init,
            params: &params,
            loan_id,
            payer: &payer,
            paid,
        };
        (settle_partial_repay(env, &ctx, &mut pool, &mut loan)?, 0)
    };

    if let Some(buffer_remaining) = rescue_remaining {
        RescueRepaid {
            loan_id,
            account: loan.account,
            paid: rep.paid,
            buffer_remaining,
        }
        .publish(env);
    }

    Ok(rep)
}

pub fn repay_by_account(
    env: &Env,
    loan_id: u64,
    payer: Address,
    amount: i128,
) -> Result<AccountRepayment, MarketError> {
    let init = load_init(env)?;
    if !FactoryClient::new(env, &init.factory).is_oriel_account(&payer) {
        return Err(MarketError::NotOrielAccount);
    }
    let mut loan = load_live_loan(env, loan_id)?;
    payer.require_auth();

    if !(1..=MAX_AMOUNT).contains(&amount) {
        return Err(MarketError::InvalidAmount);
    }

    let params = load_params(env)?;
    let mut pool = accrue_virtual(env, &load_pool(env)?, &params, env.ledger().timestamp())?;
    let debt = debt_due(env, loan.debt_units, pool.index)?;
    let paid = amount.min(debt);

    let loan_account = loan.account.clone();
    let asset = loan.asset.clone();
    let skip_cb = payer == loan_account;

    let (rep, released) = if paid == debt {
        let ctx = FullRepayCtx {
            init: &init,
            params: &params,
            loan_id,
            payer: &payer,
            debt,
        };
        execute_full_repay(env, &ctx, &mut pool, &mut loan, skip_cb)?
    } else {
        let ctx = PartialRepayCtx {
            init: &init,
            params: &params,
            loan_id,
            payer: &payer,
            paid,
        };
        (settle_partial_repay(env, &ctx, &mut pool, &mut loan)?, 0)
    };

    Ok(AccountRepayment {
        paid: rep.paid,
        debt_remaining: rep.debt_remaining,
        closed: rep.closed,
        loan_account,
        asset,
        released_pledge: if skip_cb { released } else { 0 },
    })
}

pub fn rescue_repay(env: &Env, loan_id: u64, max_amount: i128) -> Result<Repayment, MarketError> {
    let init = load_init(env)?;
    let mut loan = load_live_loan(env, loan_id)?;
    loan.account.require_auth();

    if !(1..=MAX_AMOUNT).contains(&max_amount) {
        return Err(MarketError::InvalidAmount);
    }

    let cfg = load_asset_config(env, &loan.asset)?;
    let nav = read_fresh_nav(env, &cfg)?;
    let policy = load_enabled_rescue(env, &loan.account, &cfg)?;

    let params = load_params(env)?;
    let mut pool = accrue_virtual(env, &load_pool(env)?, &params, env.ledger().timestamp())?;
    let debt = debt_due(env, loan.debt_units, pool.index)?;
    let bal = token::TokenClient::new(env, &loan.asset).balance(&loan.account);
    let effective = loan.pledged.min(bal);
    let val = collateral_value(env, effective, nav.price)?;
    let threshold_bps = policy.warning_bps.max(cfg.warning_bps);
    if !check_ltv_ge(env, debt, val, threshold_bps) {
        return Err(MarketError::RescueNotAllowed);
    }

    let today = env.ledger().timestamp() / DAY_SECS;
    let spent_today = if today > policy.day_index {
        0
    } else {
        policy.day_spent
    };
    let remaining_daily = policy.daily_cap.saturating_sub(spent_today);
    let bounded = max_amount
        .min(policy.buffer)
        .min(policy.per_call)
        .min(remaining_daily)
        .min(debt);
    if bounded <= 0 {
        return Err(MarketError::RescueNotAllowed);
    }

    let self_addr = env.current_contract_address();
    let buffer_remaining =
        AccountClient::new(env, &loan.account).consume_rescue(&self_addr, &bounded);

    let payer = loan.account.clone();
    let (rep, _) = if bounded == debt {
        let ctx = FullRepayCtx {
            init: &init,
            params: &params,
            loan_id,
            payer: &payer,
            debt,
        };
        execute_full_repay(env, &ctx, &mut pool, &mut loan, false)?
    } else {
        let ctx = PartialRepayCtx {
            init: &init,
            params: &params,
            loan_id,
            payer: &payer,
            paid: bounded,
        };
        (settle_partial_repay(env, &ctx, &mut pool, &mut loan)?, 0)
    };

    RescueRepaid {
        loan_id,
        account: payer,
        paid: rep.paid,
        buffer_remaining,
    }
    .publish(env);

    Ok(rep)
}

pub fn repay_and_close(
    env: &Env,
    loan_id: u64,
    payer: Address,
    max_amount: i128,
) -> Result<Repayment, MarketError> {
    let init = load_init(env)?;
    let mut loan = load_live_loan(env, loan_id)?;
    payer.require_auth();

    if !(1..=MAX_AMOUNT).contains(&max_amount) {
        return Err(MarketError::InvalidAmount);
    }

    let params = load_params(env)?;
    let mut pool = accrue_virtual(env, &load_pool(env)?, &params, env.ledger().timestamp())?;
    let debt = debt_due(env, loan.debt_units, pool.index)?;
    if debt > max_amount {
        return Err(MarketError::PayoffChanged);
    }

    let ctx = FullRepayCtx {
        init: &init,
        params: &params,
        loan_id,
        payer: &payer,
        debt,
    };
    let (rep, _) = execute_full_repay(env, &ctx, &mut pool, &mut loan, false)?;
    Ok(rep)
}

pub fn repay_and_close_by_account(
    env: &Env,
    loan_id: u64,
    payer: Address,
    max_amount: i128,
) -> Result<AccountRepayment, MarketError> {
    let init = load_init(env)?;
    if !FactoryClient::new(env, &init.factory).is_oriel_account(&payer) {
        return Err(MarketError::NotOrielAccount);
    }
    let mut loan = load_live_loan(env, loan_id)?;
    payer.require_auth();

    if !(1..=MAX_AMOUNT).contains(&max_amount) {
        return Err(MarketError::InvalidAmount);
    }

    let params = load_params(env)?;
    let mut pool = accrue_virtual(env, &load_pool(env)?, &params, env.ledger().timestamp())?;
    let debt = debt_due(env, loan.debt_units, pool.index)?;
    if debt > max_amount {
        return Err(MarketError::PayoffChanged);
    }

    let loan_account = loan.account.clone();
    let asset = loan.asset.clone();
    let skip_cb = payer == loan_account;

    let ctx = FullRepayCtx {
        init: &init,
        params: &params,
        loan_id,
        payer: &payer,
        debt,
    };
    let (rep, released) = execute_full_repay(env, &ctx, &mut pool, &mut loan, skip_cb)?;
    Ok(AccountRepayment {
        paid: rep.paid,
        debt_remaining: rep.debt_remaining,
        closed: rep.closed,
        loan_account,
        asset,
        released_pledge: if skip_cb { released } else { 0 },
    })
}

pub fn quote_loan(env: &Env, asset: Address, shares: i128, draw: i128) -> LoanQuote {
    let Ok(init) = load_init(env) else {
        return quote_refusal(MarketError::InvalidConfig);
    };
    if asset != init.collateral {
        return quote_refusal(MarketError::UnknownIssuer);
    }
    let Some(cfg): Option<AssetConfig> = env.storage().persistent().get(&MarketKey::Asset(asset))
    else {
        return quote_refusal(MarketError::UnknownIssuer);
    };
    if !cfg.enabled {
        return quote_refusal(MarketError::AssetDisabled);
    }
    let nav = match read_fresh_nav(env, &cfg) {
        Ok(n) => n,
        Err(e) => return quote_refusal(e),
    };
    if !(1..=MAX_AMOUNT).contains(&shares) || !(1..=MAX_AMOUNT).contains(&draw) {
        return quote_refusal(MarketError::InvalidAmount);
    }

    let params = match load_params(env) {
        Ok(p) => p,
        Err(e) => return quote_refusal(e),
    };
    let pool = match load_pool(env)
        .and_then(|p| accrue_virtual(env, &p, &params, env.ledger().timestamp()))
    {
        Ok(p) => p,
        Err(e) => return quote_refusal(e),
    };

    let val = match collateral_value(env, shares, nav.price) {
        Ok(v) => v,
        Err(e) => return quote_refusal(e),
    };
    let avail = match available_cash(env, &pool) {
        Ok(a) => a,
        Err(e) => return quote_refusal(e),
    };
    let max_draw = match compute_max_draw(
        env,
        val,
        avail,
        cfg.max_ltv_bps,
        params.origination_bps,
        pool.index,
    ) {
        Ok(m) => m,
        Err(e) => return quote_refusal(e),
    };
    let fee = match origination_fee(env, draw, params.origination_bps) {
        Ok(f) => f,
        Err(e) => return quote_refusal(e),
    };
    let Some(gross) = draw.checked_add(fee).filter(|&g| g <= MAX_AMOUNT) else {
        return quote_refusal(MarketError::ArithmeticLimit);
    };
    let minted_units = match mint_debt_units(env, gross, pool.index) {
        Ok(u) => u,
        Err(e) => return quote_refusal(e),
    };
    let resulting_debt = match debt_due(env, minted_units, pool.index) {
        Ok(d) => d,
        Err(e) => return quote_refusal(e),
    };
    let ltv_bps = ltv_bps_display(env, resulting_debt, val);
    let liq_nav = match liquidation_nav(env, resulting_debt, shares, cfg.liquidation_bps) {
        Ok(n) => n,
        Err(e) => return quote_refusal(e),
    };

    let refusal = if draw > avail {
        Some(MarketError::PoolCashLow as u32)
    } else if !check_ltv_le(env, resulting_debt, val, cfg.max_ltv_bps) {
        Some(MarketError::OverMaxLtv as u32)
    } else {
        None
    };

    let projected_rate_bps = if refusal.is_none() {
        let Some(new_cash) = pool.cash.checked_sub(draw) else {
            return quote_refusal(MarketError::ArithmeticLimit);
        };
        let Some(new_units) = pool.debt_units.checked_add(minted_units) else {
            return quote_refusal(MarketError::ArithmeticLimit);
        };
        match compute_rate_bps(env, new_cash, new_units, pool.index, &params) {
            Ok((_, r)) => r,
            Err(e) => return quote_refusal(e),
        }
    } else {
        pool.rate_bps
    };

    LoanQuote {
        projected_rate_bps,
        ltv_bps,
        liquidation_nav: liq_nav,
        origination_fee: fee,
        max_draw,
        refusal,
    }
}

pub fn loan_debt(env: &Env, loan_id: u64) -> Result<i128, MarketError> {
    let loan: Loan = env
        .storage()
        .persistent()
        .get(&MarketKey::Loan(loan_id))
        .ok_or(MarketError::LoanNotFound)?;
    if loan.closed_at.is_some() {
        return Ok(0);
    }
    let params = load_params(env)?;
    let pool = accrue_virtual(env, &load_pool(env)?, &params, env.ledger().timestamp())?;
    debt_due(env, loan.debt_units, pool.index)
}

pub fn health(env: &Env, loan_id: u64) -> Result<Health, MarketError> {
    let loan: Loan = env
        .storage()
        .persistent()
        .get(&MarketKey::Loan(loan_id))
        .ok_or(MarketError::LoanNotFound)?;

    if loan.closed_at.is_some() {
        return Ok(Health {
            state: LoanState::Closed,
            debt: 0,
            pledged: 0,
            effective: 0,
            liquidation_nav: 0,
            ltv_bps: 0,
            nav: MaybeNavReading::None,
            pause_reason: None,
        });
    }

    let cfg = load_asset_config(env, &loan.asset)?;
    let params = load_params(env)?;
    let pool = accrue_virtual(env, &load_pool(env)?, &params, env.ledger().timestamp())?;
    let debt = debt_due(env, loan.debt_units, pool.index)?;

    let bal = token::TokenClient::new(env, &loan.asset).balance(&loan.account);
    let effective = loan.pledged.min(bal);
    let holder_ok = is_sac_authorized(env, &loan.asset, &loan.account);
    let liq_nav = liquidation_nav(env, debt, effective, cfg.liquidation_bps)?;

    let feed = NavFeedClient::new(env, &cfg.nav_feed);
    let raw_nav: Option<NavReading> = match feed.try_get_nav(&cfg.token) {
        Ok(Ok(r)) => Some(r),
        _ => None,
    };

    let (nav_fresh, nav_price_opt, maybe_nav) = match raw_nav {
        Some(r) => {
            let fresh = (1..=MAX_AMOUNT).contains(&r.price) && r.age <= cfg.max_age_secs;
            let price = r.price;
            (fresh, Some(price), MaybeNavReading::Some(r))
        }
        None => (false, None, MaybeNavReading::None),
    };

    let (ltv_bps, val_opt) = match nav_price_opt {
        Some(p) if (1..=MAX_AMOUNT).contains(&p) => {
            let v = collateral_value(env, effective, p)?;
            (ltv_bps_display(env, debt, v), Some(v))
        }
        _ => (0u32, None),
    };

    let (state, pause_reason) = if !nav_fresh {
        (LoanState::Paused, Some(MarketError::NavStale as u32))
    } else if !holder_ok {
        (
            LoanState::Paused,
            Some(MarketError::CollateralFrozen as u32),
        )
    } else {
        let val = val_opt.unwrap_or(0);
        if check_ltv_ge(env, debt, val, cfg.liquidation_bps) {
            (LoanState::Foreclosable, None)
        } else if check_ltv_ge(env, debt, val, cfg.warning_bps) {
            (LoanState::AtRisk, None)
        } else {
            (LoanState::Open, None)
        }
    };

    Ok(Health {
        state,
        debt,
        pledged: loan.pledged,
        effective,
        liquidation_nav: liq_nav,
        ltv_bps,
        nav: maybe_nav,
        pause_reason,
    })
}
