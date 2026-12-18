use crate::events::{LpDeposit, LpWithdraw};
use crate::math::{
    accrue_virtual, available_cash, build_pool_view, compute_rate_bps, floor_div, i256, lp_nav_num,
    to_i128_bounded, u_scale,
};
use crate::storage::{bump_persistent, load_init, load_params, load_pool, save_pool};
use crate::types::{MarketError, MarketKey, PoolView, MAX_AMOUNT};
use soroban_sdk::{token, Address, Env};

pub fn deposit(
    env: &Env,
    lp: Address,
    amount: i128,
    min_shares: i128,
) -> Result<i128, MarketError> {
    lp.require_auth();
    if !(1..=MAX_AMOUNT).contains(&amount) || min_shares < 0 {
        return Err(MarketError::InvalidAmount);
    }

    let init = load_init(env)?;
    let params = load_params(env)?;
    let mut pool = accrue_virtual(env, &load_pool(env)?, &params, env.ledger().timestamp())?;

    let u_sc = u_scale(env);
    let nav_num = lp_nav_num(env, &pool);

    let minted = if pool.lp_supply == 0 {
        amount
    } else {
        if nav_num <= i256(env, 0) {
            return Err(MarketError::PoolInsolvent);
        }
        let num = i256(env, amount)
            .checked_mul(&i256(env, pool.lp_supply))
            .and_then(|v| v.checked_mul(&u_sc))
            .ok_or(MarketError::ArithmeticLimit)?;
        to_i128_bounded(&floor_div(env, &num, &nav_num)?, MAX_AMOUNT)?
    };

    if minted <= 0 || minted < min_shares {
        return Err(MarketError::TooFewShares);
    }

    let new_cash = pool
        .cash
        .checked_add(amount)
        .ok_or(MarketError::ArithmeticLimit)?;
    let new_supply = pool
        .lp_supply
        .checked_add(minted)
        .ok_or(MarketError::ArithmeticLimit)?;
    if new_cash > MAX_AMOUNT || new_supply > MAX_AMOUNT {
        return Err(MarketError::ArithmeticLimit);
    }

    let self_addr = env.current_contract_address();
    token::TokenClient::new(env, &init.stablecoin).transfer(&lp, &self_addr, &amount);

    pool.cash = new_cash;
    pool.lp_supply = new_supply;
    let (_, new_rate) = compute_rate_bps(env, pool.cash, pool.debt_units, pool.index, &params)?;
    pool.rate_bps = new_rate;
    save_pool(env, &pool);

    let lp_key = MarketKey::Lp(lp.clone());
    let old_bal: i128 = env.storage().persistent().get(&lp_key).unwrap_or(0);
    let new_bal = old_bal
        .checked_add(minted)
        .ok_or(MarketError::ArithmeticLimit)?;
    env.storage().persistent().set(&lp_key, &new_bal);
    bump_persistent(env, &lp_key);

    LpDeposit { lp, amount, minted }.publish(env);
    Ok(minted)
}

pub fn withdraw(
    env: &Env,
    lp: Address,
    shares: i128,
    min_amount: i128,
) -> Result<i128, MarketError> {
    lp.require_auth();
    if !(1..=MAX_AMOUNT).contains(&shares) || min_amount < 0 {
        return Err(MarketError::InvalidAmount);
    }

    let lp_key = MarketKey::Lp(lp.clone());
    let old_bal: i128 = env.storage().persistent().get(&lp_key).unwrap_or(0);
    if shares > old_bal {
        return Err(MarketError::LpSharesLow);
    }

    let init = load_init(env)?;
    let params = load_params(env)?;
    let mut pool = accrue_virtual(env, &load_pool(env)?, &params, env.ledger().timestamp())?;

    if shares == pool.lp_supply && pool.debt_units > 0 {
        return Err(MarketError::PoolCashLow);
    }

    let u_sc = u_scale(env);
    let nav_num = lp_nav_num(env, &pool);
    let zero = i256(env, 0);

    let amount = if nav_num == zero {
        if min_amount > 0 {
            return Err(MarketError::TooFewShares);
        }
        0i128
    } else {
        let num = i256(env, shares)
            .checked_mul(&nav_num)
            .ok_or(MarketError::ArithmeticLimit)?;
        let den = i256(env, pool.lp_supply)
            .checked_mul(&u_sc)
            .ok_or(MarketError::ArithmeticLimit)?;
        let out = to_i128_bounded(&floor_div(env, &num, &den)?, MAX_AMOUNT)?;
        if out <= 0 || out < min_amount {
            return Err(MarketError::TooFewShares);
        }
        let avail = available_cash(env, &pool)?;
        if out > avail {
            return Err(MarketError::PoolCashLow);
        }
        out
    };

    let new_cash = pool
        .cash
        .checked_sub(amount)
        .ok_or(MarketError::ArithmeticLimit)?;
    let new_supply = pool
        .lp_supply
        .checked_sub(shares)
        .ok_or(MarketError::ArithmeticLimit)?;
    pool.cash = new_cash;
    pool.lp_supply = new_supply;

    // Assign fractional residual book value on final zero-debt redemption to reserves
    if new_supply == 0 && pool.debt_units == 0 {
        let remaining_cash_num = i256(env, new_cash)
            .checked_mul(&u_sc)
            .ok_or(MarketError::ArithmeticLimit)?;
        if remaining_cash_num > pool.reserve_num {
            pool.reserve_num = remaining_cash_num;
        }
    }

    let (_, new_rate) = compute_rate_bps(env, pool.cash, pool.debt_units, pool.index, &params)?;
    pool.rate_bps = new_rate;
    save_pool(env, &pool);

    let new_bal = old_bal
        .checked_sub(shares)
        .ok_or(MarketError::ArithmeticLimit)?;
    if new_bal == 0 {
        env.storage().persistent().remove(&lp_key);
    } else {
        env.storage().persistent().set(&lp_key, &new_bal);
        bump_persistent(env, &lp_key);
    }

    if amount > 0 {
        let self_addr = env.current_contract_address();
        token::TokenClient::new(env, &init.stablecoin).transfer(&self_addr, &lp, &amount);
    }

    LpWithdraw {
        lp,
        burned: shares,
        amount,
    }
    .publish(env);
    Ok(amount)
}

pub fn pool_state(env: &Env) -> Result<PoolView, MarketError> {
    let params = load_params(env)?;
    let now = env.ledger().timestamp();
    let pool = accrue_virtual(env, &load_pool(env)?, &params, now)?;
    build_pool_view(env, &pool, &params, now)
}
