use crate::types::{
    ForeclosureReceipt, MarketError, Params, Pool, PoolView, BPS_DENOM, MAX_AMOUNT, MAX_DEBT_UNITS,
    MAX_INDEX, R_SCALE, T_SCALE, YEAR_SECS,
};
use soroban_sdk::{Env, I256};

/// Grouped inputs for foreclosure calculation (avoids long positional argument lists).
pub struct ForeclosureInput<'a> {
    pub loan_units: i128,
    pub index: i128,
    pub effective: i128,
    pub nav: i128,
    pub discount_bps: u32,
    pub fee_bps: u32,
    pub existing_reserve_num: &'a I256,
}

#[inline]
pub fn i256(env: &Env, v: i128) -> I256 {
    I256::from_i128(env, v)
}

#[inline]
pub fn u_scale(env: &Env) -> I256 {
    let r = i256(env, R_SCALE);
    r.mul(&r)
}

#[inline]
fn checked_add(a: &I256, b: &I256) -> Result<I256, MarketError> {
    a.checked_add(b).ok_or(MarketError::ArithmeticLimit)
}

#[inline]
fn checked_sub(a: &I256, b: &I256) -> Result<I256, MarketError> {
    a.checked_sub(b).ok_or(MarketError::ArithmeticLimit)
}

#[inline]
fn checked_mul(a: &I256, b: &I256) -> Result<I256, MarketError> {
    a.checked_mul(b).ok_or(MarketError::ArithmeticLimit)
}

pub fn ceil_div(env: &Env, n: &I256, d: &I256) -> Result<I256, MarketError> {
    let zero = i256(env, 0);
    if *d <= zero || *n < zero {
        return Err(MarketError::ArithmeticLimit);
    }
    if *n == zero {
        return Ok(zero);
    }
    let q = n.checked_div(d).ok_or(MarketError::ArithmeticLimit)?;
    let rem = n
        .checked_rem_euclid(d)
        .ok_or(MarketError::ArithmeticLimit)?;
    if rem > zero {
        checked_add(&q, &i256(env, 1))
    } else {
        Ok(q)
    }
}

pub fn floor_div(env: &Env, n: &I256, d: &I256) -> Result<I256, MarketError> {
    let zero = i256(env, 0);
    if *d <= zero || *n < zero {
        return Err(MarketError::ArithmeticLimit);
    }
    n.checked_div(d).ok_or(MarketError::ArithmeticLimit)
}

pub fn to_i128_bounded(v: &I256, max_bound: i128) -> Result<i128, MarketError> {
    let raw = v.to_i128().ok_or(MarketError::ArithmeticLimit)?;
    if !(0..=max_bound).contains(&raw) {
        return Err(MarketError::ArithmeticLimit);
    }
    Ok(raw)
}

pub fn validate_params(params: &Params) -> Result<(), MarketError> {
    let b = BPS_DENOM as u32;
    if params.origination_bps > b
        || params.reserve_bps > b
        || params.base_bps > b
        || params.slope1_bps > b
        || params.slope2_bps > b
        || params.kink_bps == 0
        || params.kink_bps >= b
    {
        return Err(MarketError::InvalidConfig);
    }
    Ok(())
}

/// Computes `(utilization_bps, rate_bps)` from current pool book state.
/// Utilization display is floored to bps; APR is `base + ceil(slope1*min(u,k) + slope2*max(u-k,0))`.
pub fn compute_rate_bps(
    env: &Env,
    cash: i128,
    debt_units: i128,
    index: i128,
    params: &Params,
) -> Result<(u32, u32), MarketError> {
    let zero = i256(env, 0);
    let u_sc = u_scale(env);
    let d_num = checked_mul(&i256(env, debt_units), &i256(env, index))?;
    let cash_num = checked_mul(&i256(env, cash), &u_sc)?;
    let denom = checked_add(&cash_num, &d_num)?;
    if denom == zero || d_num == zero {
        return Ok((0, params.base_bps));
    }

    let b = i256(env, BPS_DENOM);
    let util_i256 = floor_div(env, &checked_mul(&d_num, &b)?, &denom)?;
    let util_bps = util_i256
        .to_i128()
        .map(|v| v.clamp(0, BPS_DENOM) as u32)
        .unwrap_or(BPS_DENOM as u32);

    let kink = i256(env, i128::from(params.kink_bps));
    let slope1 = i256(env, i128::from(params.slope1_bps));
    let slope2 = i256(env, i128::from(params.slope2_bps));

    let lhs = checked_mul(&d_num, &b)?;
    let rhs = checked_mul(&denom, &kink)?;

    let variable_bps_i256 = if lhs <= rhs {
        ceil_div(env, &checked_mul(&slope1, &d_num)?, &denom)?
    } else {
        let excess = checked_sub(&lhs, &rhs)?;
        let term1 = checked_mul(&checked_mul(&slope1, &kink)?, &denom)?;
        let term2 = checked_mul(&slope2, &excess)?;
        let num = checked_add(&term1, &term2)?;
        let den = checked_mul(&b, &denom)?;
        ceil_div(env, &num, &den)?
    };

    let variable_bps = to_i128_bounded(&variable_bps_i256, i128::from(u32::MAX))? as u32;
    let total_rate = params
        .base_bps
        .checked_add(variable_bps)
        .ok_or(MarketError::ArithmeticLimit)?;
    Ok((util_bps, total_rate))
}

/// Virtually accrues interest up to `now` without mutating storage.
pub fn accrue_virtual(
    env: &Env,
    pool: &Pool,
    params: &Params,
    now: u64,
) -> Result<Pool, MarketError> {
    let dt = now
        .checked_sub(pool.last_accrual)
        .ok_or(MarketError::ArithmeticLimit)?;
    if dt == 0 {
        return Ok(pool.clone());
    }

    let mut next = pool.clone();
    next.last_accrual = now;

    if pool.debt_units > 0 && pool.rate_bps > 0 {
        let num = checked_mul(
            &checked_mul(
                &i256(env, pool.index),
                &i256(env, i128::from(pool.rate_bps)),
            )?,
            &i256(env, i128::from(dt)),
        )?;
        let den = checked_mul(&i256(env, BPS_DENOM), &i256(env, YEAR_SECS))?;
        let delta_idx = ceil_div(env, &num, &den)?;
        let new_index =
            to_i128_bounded(&checked_add(&i256(env, pool.index), &delta_idx)?, MAX_INDEX)?;

        let idx_diff = new_index
            .checked_sub(pool.index)
            .ok_or(MarketError::ArithmeticLimit)?;
        let delta_d = checked_mul(&i256(env, pool.debt_units), &i256(env, idx_diff))?;
        let res_add = ceil_div(
            env,
            &checked_mul(&delta_d, &i256(env, i128::from(params.reserve_bps)))?,
            &i256(env, BPS_DENOM),
        )?;

        next.index = new_index;
        next.reserve_num = checked_add(&pool.reserve_num, &res_add)?;
    }

    let (_, new_rate) = compute_rate_bps(env, next.cash, next.debt_units, next.index, params)?;
    next.rate_bps = new_rate;
    Ok(next)
}

pub fn lp_nav_num(env: &Env, pool: &Pool) -> I256 {
    let zero = i256(env, 0);
    let u_sc = u_scale(env);
    let d_num = i256(env, pool.debt_units).mul(&i256(env, pool.index));
    let total = i256(env, pool.cash).mul(&u_sc).add(&d_num);
    if total <= pool.reserve_num {
        zero
    } else {
        total.sub(&pool.reserve_num)
    }
}

pub fn available_cash(env: &Env, pool: &Pool) -> Result<i128, MarketError> {
    let u_sc = u_scale(env);
    let res_ceil = ceil_div(env, &pool.reserve_num, &u_sc)?;
    let res_ceil_i128 = to_i128_bounded(&res_ceil, MAX_AMOUNT)?;
    Ok(pool.cash.saturating_sub(res_ceil_i128).max(0))
}

pub fn build_pool_view(
    env: &Env,
    pool: &Pool,
    params: &Params,
    as_of: u64,
) -> Result<PoolView, MarketError> {
    let u_sc = u_scale(env);
    let d_num = checked_mul(&i256(env, pool.debt_units), &i256(env, pool.index))?;
    let borrows = to_i128_bounded(&ceil_div(env, &d_num, &u_sc)?, MAX_AMOUNT)?;
    let reserves = to_i128_bounded(&floor_div(env, &pool.reserve_num, &u_sc)?, MAX_AMOUNT)?;
    let nav_num = lp_nav_num(env, pool);
    let lp_assets = to_i128_bounded(&floor_div(env, &nav_num, &u_sc)?, MAX_AMOUNT)?;
    let avail = available_cash(env, pool)?;
    let (util_bps, rate_bps) =
        compute_rate_bps(env, pool.cash, pool.debt_units, pool.index, params)?;

    Ok(PoolView {
        cash: pool.cash,
        available_cash: avail,
        borrows,
        reserves,
        lp_assets,
        lp_supply: pool.lp_supply,
        index: pool.index,
        utilization_bps: util_bps,
        rate_bps,
        as_of,
    })
}

pub fn debt_due(env: &Env, loan_units: i128, index: i128) -> Result<i128, MarketError> {
    if loan_units == 0 {
        return Ok(0);
    }
    let u_sc = u_scale(env);
    let num = checked_mul(&i256(env, loan_units), &i256(env, index))?;
    to_i128_bounded(&ceil_div(env, &num, &u_sc)?, MAX_AMOUNT)
}

pub fn origination_fee(env: &Env, draw: i128, origination_bps: u32) -> Result<i128, MarketError> {
    if !(1..=MAX_AMOUNT).contains(&draw) {
        return Err(MarketError::InvalidAmount);
    }
    let num = checked_mul(&i256(env, draw), &i256(env, i128::from(origination_bps)))?;
    to_i128_bounded(&ceil_div(env, &num, &i256(env, BPS_DENOM))?, MAX_AMOUNT)
}

pub fn mint_debt_units(env: &Env, gross_debt: i128, index: i128) -> Result<i128, MarketError> {
    if !(1..=MAX_AMOUNT).contains(&gross_debt) {
        return Err(MarketError::ArithmeticLimit);
    }
    let u_sc = u_scale(env);
    let num = checked_mul(&i256(env, gross_debt), &u_sc)?;
    to_i128_bounded(&ceil_div(env, &num, &i256(env, index))?, MAX_DEBT_UNITS)
}

pub fn burn_debt_units_partial(env: &Env, paid: i128, index: i128) -> Result<i128, MarketError> {
    let u_sc = u_scale(env);
    let num = checked_mul(&i256(env, paid), &u_sc)?;
    to_i128_bounded(&floor_div(env, &num, &i256(env, index))?, MAX_DEBT_UNITS)
}

pub fn collateral_value(env: &Env, effective: i128, nav: i128) -> Result<i128, MarketError> {
    if !(0..=MAX_AMOUNT).contains(&effective) || !(1..=MAX_AMOUNT).contains(&nav) {
        return Err(MarketError::ArithmeticLimit);
    }
    let num = checked_mul(&i256(env, effective), &i256(env, nav))?;
    to_i128_bounded(&floor_div(env, &num, &i256(env, T_SCALE))?, MAX_AMOUNT)
}

pub fn ltv_bps_display(env: &Env, debt: i128, value: i128) -> u32 {
    if debt <= 0 {
        return 0;
    }
    if value <= 0 {
        return u32::MAX;
    }
    let Ok(num) = checked_mul(&i256(env, debt), &i256(env, BPS_DENOM)) else {
        return u32::MAX;
    };
    match floor_div(env, &num, &i256(env, value)) {
        Ok(q) => match q.to_i128() {
            Some(v) if (0..=i128::from(u32::MAX)).contains(&v) => v as u32,
            _ => u32::MAX,
        },
        Err(_) => u32::MAX,
    }
}

pub fn check_ltv_le(env: &Env, debt: i128, value: i128, limit_bps: u32) -> bool {
    let lhs = i256(env, debt).mul(&i256(env, BPS_DENOM));
    let rhs = i256(env, value).mul(&i256(env, i128::from(limit_bps)));
    lhs <= rhs
}

pub fn check_ltv_ge(env: &Env, debt: i128, value: i128, limit_bps: u32) -> bool {
    if debt <= 0 {
        return false;
    }
    let lhs = i256(env, debt).mul(&i256(env, BPS_DENOM));
    let rhs = i256(env, value).mul(&i256(env, i128::from(limit_bps)));
    lhs >= rhs
}

/// Largest NAV base unit that satisfies the liquidation inequality:
/// `floor(((floor(debt * B / liquidation_bps) + 1) * T - 1) / effective)`
pub fn liquidation_nav(
    env: &Env,
    debt: i128,
    effective: i128,
    liquidation_bps: u32,
) -> Result<i128, MarketError> {
    if debt <= 0 || effective <= 0 {
        return Ok(0);
    }
    let q = floor_div(
        env,
        &checked_mul(&i256(env, debt), &i256(env, BPS_DENOM))?,
        &i256(env, i128::from(liquidation_bps)),
    )?;
    let num = checked_sub(
        &checked_mul(&checked_add(&q, &i256(env, 1))?, &i256(env, T_SCALE))?,
        &i256(env, 1),
    )?;
    let nav = floor_div(env, &num, &i256(env, effective))?;
    to_i128_bounded(&nav, MAX_AMOUNT)
}

pub fn compute_max_draw(
    env: &Env,
    value: i128,
    avail_cash: i128,
    max_ltv_bps: u32,
    origination_bps: u32,
    index: i128,
) -> Result<i128, MarketError> {
    if value <= 0 || avail_cash <= 0 {
        return Ok(0);
    }
    let max_gross = floor_div(
        env,
        &checked_mul(&i256(env, value), &i256(env, i128::from(max_ltv_bps)))?,
        &i256(env, BPS_DENOM),
    )?;
    let max_draw_by_ltv = floor_div(
        env,
        &checked_mul(&max_gross, &i256(env, BPS_DENOM))?,
        &i256(env, BPS_DENOM + i128::from(origination_bps)),
    )?;
    let mut candidate = to_i128_bounded(&max_draw_by_ltv, MAX_AMOUNT)?.min(avail_cash);
    while candidate > 0 {
        let fee = origination_fee(env, candidate, origination_bps)?;
        let gross = candidate
            .checked_add(fee)
            .ok_or(MarketError::ArithmeticLimit)?;
        if gross <= MAX_AMOUNT {
            let units = mint_debt_units(env, gross, index)?;
            let resulting_debt = debt_due(env, units, index)?;
            if check_ltv_le(env, resulting_debt, value, max_ltv_bps) {
                return Ok(candidate);
            }
        }
        candidate -= 1;
    }
    Ok(0)
}

pub fn compute_foreclosure(
    env: &Env,
    input: &ForeclosureInput<'_>,
) -> Result<ForeclosureReceipt, MarketError> {
    let debt = debt_due(env, input.loan_units, input.index)?;
    let fee_due = to_i128_bounded(
        &ceil_div(
            env,
            &checked_mul(&i256(env, debt), &i256(env, i128::from(input.fee_bps)))?,
            &i256(env, BPS_DENOM),
        )?,
        MAX_AMOUNT,
    )?;
    let payoff = debt
        .checked_add(fee_due)
        .ok_or(MarketError::ArithmeticLimit)?;
    if payoff > MAX_AMOUNT {
        return Err(MarketError::ArithmeticLimit);
    }

    let price_to_liq = to_i128_bounded(
        &floor_div(
            env,
            &checked_mul(
                &i256(env, input.nav),
                &i256(env, BPS_DENOM - i128::from(input.discount_bps)),
            )?,
            &i256(env, BPS_DENOM),
        )?,
        MAX_AMOUNT,
    )?;
    if price_to_liq <= 0 {
        return Err(MarketError::InvalidConfig);
    }

    let shares_needed = to_i128_bounded(
        &ceil_div(
            env,
            &checked_mul(&i256(env, payoff), &i256(env, T_SCALE))?,
            &i256(env, price_to_liq),
        )?,
        MAX_AMOUNT,
    )?;
    let shares_sold = input.effective.min(shares_needed);
    let shares_unsold = input
        .effective
        .checked_sub(shares_sold)
        .ok_or(MarketError::ArithmeticLimit)?;

    let raw_proceeds = to_i128_bounded(
        &ceil_div(
            env,
            &checked_mul(&i256(env, shares_sold), &i256(env, price_to_liq))?,
            &i256(env, T_SCALE),
        )?,
        MAX_AMOUNT,
    )?;
    let proceeds = payoff.min(raw_proceeds);

    let debt_paid = debt.min(proceeds);
    let fee_collected = proceeds
        .checked_sub(debt_paid)
        .ok_or(MarketError::ArithmeticLimit)?;
    let bad_debt = debt
        .checked_sub(debt_paid)
        .ok_or(MarketError::ArithmeticLimit)?;

    let u_sc = u_scale(env);
    let erased_debt_num = checked_mul(&i256(env, input.loan_units), &i256(env, input.index))?;
    let debt_paid_num = checked_mul(&i256(env, debt_paid), &u_sc)?;
    let zero = i256(env, 0);

    let (reserve_loss_num, lp_loss_num) = if erased_debt_num > debt_paid_num {
        let shortfall = checked_sub(&erased_debt_num, &debt_paid_num)?;
        let res_loss = if *input.existing_reserve_num < shortfall {
            input.existing_reserve_num.clone()
        } else {
            shortfall.clone()
        };
        let lp_loss = checked_sub(&shortfall, &res_loss)?;
        (res_loss, lp_loss)
    } else {
        (zero.clone(), zero)
    };

    Ok(ForeclosureReceipt {
        debt,
        fee_due,
        fee_collected,
        price_to_liquidator: price_to_liq,
        shares_sold,
        shares_unsold,
        proceeds,
        bad_debt,
        reserve_loss_num,
        lp_loss_num,
    })
}
