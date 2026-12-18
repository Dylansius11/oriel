use crate::types::{
    ForeclosureReceipt, MarketError, Params, Pool, PoolView, BPS_DENOM, MAX_AMOUNT, MAX_DEBT_UNITS,
    MAX_INDEX, R_SCALE, T_SCALE, YEAR_SECS,
};
use soroban_sdk::{Env, I256};

#[inline]
pub fn i256(env: &Env, v: i128) -> I256 {
    I256::from_i128(env, v)
}

#[inline]
pub fn u_scale(env: &Env) -> I256 {
    let r = i256(env, R_SCALE);
    r.mul(&r)
}

pub fn ceil_div(env: &Env, n: &I256, d: &I256) -> Result<I256, MarketError> {
    let zero = i256(env, 0);
    if *d <= zero || *n < zero {
        return Err(MarketError::ArithmeticLimit);
    }
    if *n == zero {
        return Ok(zero);
    }
    let q = n.div(d);
    let rem = n.rem_euclid(d);
    if rem > zero {
        Ok(q.add(&i256(env, 1)))
    } else {
        Ok(q)
    }
}

pub fn floor_div(env: &Env, n: &I256, d: &I256) -> Result<I256, MarketError> {
    let zero = i256(env, 0);
    if *d <= zero || *n < zero {
        return Err(MarketError::ArithmeticLimit);
    }
    Ok(n.div(d))
}

pub fn to_i128_bounded(v: &I256, max_bound: i128) -> Result<i128, MarketError> {
    let raw = v.to_i128().ok_or(MarketError::ArithmeticLimit)?;
    if raw < 0 || raw > max_bound {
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
    let d_num = i256(env, debt_units).mul(&i256(env, index));
    let denom = i256(env, cash).mul(&u_sc).add(&d_num);
    if denom == zero || d_num == zero {
        return Ok((0, params.base_bps));
    }

    let b = i256(env, BPS_DENOM);
    let util_i256 = floor_div(env, &d_num.mul(&b), &denom)?;
    let util_bps = util_i256
        .to_i128()
        .map(|v| v.clamp(0, BPS_DENOM) as u32)
        .unwrap_or(BPS_DENOM as u32);

    let kink = i256(env, params.kink_bps as i128);
    let slope1 = i256(env, params.slope1_bps as i128);
    let slope2 = i256(env, params.slope2_bps as i128);

    let lhs = d_num.mul(&b);
    let rhs = denom.mul(&kink);

    let variable_bps_i256 = if lhs <= rhs {
        // u <= k: ceil(slope1 * D / denom)
        ceil_div(env, &slope1.mul(&d_num), &denom)?
    } else {
        // u > k: ceil((slope1 * kink * denom + slope2 * (D * B - denom * kink)) / (B * denom))
        let excess = lhs.sub(&rhs);
        let num = slope1.mul(&kink).mul(&denom).add(&slope2.mul(&excess));
        let den = b.mul(&denom);
        ceil_div(env, &num, &den)?
    };

    let variable_bps = to_i128_bounded(&variable_bps_i256, u32::MAX as i128)? as u32;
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
    if now < pool.last_accrual {
        return Err(MarketError::ArithmeticLimit);
    }
    let dt = now - pool.last_accrual;
    if dt == 0 {
        return Ok(pool.clone());
    }

    let mut next = pool.clone();
    next.last_accrual = now;

    if pool.debt_units > 0 && pool.rate_bps > 0 {
        let num = i256(env, pool.index)
            .mul(&i256(env, pool.rate_bps as i128))
            .mul(&i256(env, dt as i128));
        let den = i256(env, BPS_DENOM).mul(&i256(env, YEAR_SECS));
        let delta_idx = ceil_div(env, &num, &den)?;
        let new_index = to_i128_bounded(&i256(env, pool.index).add(&delta_idx), MAX_INDEX)?;

        let delta_d = i256(env, pool.debt_units).mul(&i256(env, new_index - pool.index));
        let res_add = ceil_div(
            env,
            &delta_d.mul(&i256(env, params.reserve_bps as i128)),
            &i256(env, BPS_DENOM),
        )?;

        next.index = new_index;
        next.reserve_num = pool.reserve_num.add(&res_add);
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
    Ok((pool.cash - res_ceil_i128).max(0))
}

pub fn build_pool_view(
    env: &Env,
    pool: &Pool,
    params: &Params,
    as_of: u64,
) -> Result<PoolView, MarketError> {
    let u_sc = u_scale(env);
    let d_num = i256(env, pool.debt_units).mul(&i256(env, pool.index));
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
    let num = i256(env, loan_units).mul(&i256(env, index));
    to_i128_bounded(&ceil_div(env, &num, &u_sc)?, MAX_AMOUNT)
}

pub fn origination_fee(env: &Env, draw: i128, origination_bps: u32) -> Result<i128, MarketError> {
    if draw <= 0 || draw > MAX_AMOUNT {
        return Err(MarketError::InvalidAmount);
    }
    let num = i256(env, draw).mul(&i256(env, origination_bps as i128));
    to_i128_bounded(&ceil_div(env, &num, &i256(env, BPS_DENOM))?, MAX_AMOUNT)
}

pub fn mint_debt_units(env: &Env, gross_debt: i128, index: i128) -> Result<i128, MarketError> {
    if gross_debt <= 0 || gross_debt > MAX_AMOUNT {
        return Err(MarketError::ArithmeticLimit);
    }
    let u_sc = u_scale(env);
    let num = i256(env, gross_debt).mul(&u_sc);
    to_i128_bounded(&ceil_div(env, &num, &i256(env, index))?, MAX_DEBT_UNITS)
}

pub fn burn_debt_units_partial(env: &Env, paid: i128, index: i128) -> Result<i128, MarketError> {
    let u_sc = u_scale(env);
    let num = i256(env, paid).mul(&u_sc);
    to_i128_bounded(&floor_div(env, &num, &i256(env, index))?, MAX_DEBT_UNITS)
}

pub fn collateral_value(env: &Env, effective: i128, nav: i128) -> Result<i128, MarketError> {
    if effective < 0 || effective > MAX_AMOUNT || nav <= 0 || nav > MAX_AMOUNT {
        return Err(MarketError::ArithmeticLimit);
    }
    let num = i256(env, effective).mul(&i256(env, nav));
    to_i128_bounded(&floor_div(env, &num, &i256(env, T_SCALE))?, MAX_AMOUNT)
}

pub fn ltv_bps_display(env: &Env, debt: i128, value: i128) -> u32 {
    if debt <= 0 {
        return 0;
    }
    if value <= 0 {
        return u32::MAX;
    }
    let num = i256(env, debt).mul(&i256(env, BPS_DENOM));
    match floor_div(env, &num, &i256(env, value)) {
        Ok(q) => match q.to_i128() {
            Some(v) if v >= 0 && v <= u32::MAX as i128 => v as u32,
            _ => u32::MAX,
        },
        Err(_) => u32::MAX,
    }
}

pub fn check_ltv_le(env: &Env, debt: i128, value: i128, limit_bps: u32) -> bool {
    let lhs = i256(env, debt).mul(&i256(env, BPS_DENOM));
    let rhs = i256(env, value).mul(&i256(env, limit_bps as i128));
    lhs <= rhs
}

pub fn check_ltv_ge(env: &Env, debt: i128, value: i128, limit_bps: u32) -> bool {
    if debt <= 0 {
        return false;
    }
    let lhs = i256(env, debt).mul(&i256(env, BPS_DENOM));
    let rhs = i256(env, value).mul(&i256(env, limit_bps as i128));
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
        &i256(env, debt).mul(&i256(env, BPS_DENOM)),
        &i256(env, liquidation_bps as i128),
    )?;
    let num = q
        .add(&i256(env, 1))
        .mul(&i256(env, T_SCALE))
        .sub(&i256(env, 1));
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
        &i256(env, value).mul(&i256(env, max_ltv_bps as i128)),
        &i256(env, BPS_DENOM),
    )?;
    let max_draw_by_ltv = floor_div(
        env,
        &max_gross.mul(&i256(env, BPS_DENOM)),
        &i256(env, BPS_DENOM + origination_bps as i128),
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

#[allow(clippy::too_many_arguments)]
pub fn compute_foreclosure(
    env: &Env,
    loan_units: i128,
    index: i128,
    effective: i128,
    nav: i128,
    discount_bps: u32,
    fee_bps: u32,
    existing_reserve_num: &I256,
) -> Result<ForeclosureReceipt, MarketError> {
    let debt = debt_due(env, loan_units, index)?;
    let fee_due = to_i128_bounded(
        &ceil_div(
            env,
            &i256(env, debt).mul(&i256(env, fee_bps as i128)),
            &i256(env, BPS_DENOM),
        )?,
        MAX_AMOUNT,
    )?;
    let payoff = debt.checked_add(fee_due).ok_or(MarketError::ArithmeticLimit)?;
    if payoff > MAX_AMOUNT {
        return Err(MarketError::ArithmeticLimit);
    }

    let price_to_liq = to_i128_bounded(
        &floor_div(
            env,
            &i256(env, nav).mul(&i256(env, BPS_DENOM - discount_bps as i128)),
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
            &i256(env, payoff).mul(&i256(env, T_SCALE)),
            &i256(env, price_to_liq),
        )?,
        MAX_AMOUNT,
    )?;
    let shares_sold = effective.min(shares_needed);
    let shares_unsold = effective - shares_sold;

    let raw_proceeds = to_i128_bounded(
        &ceil_div(
            env,
            &i256(env, shares_sold).mul(&i256(env, price_to_liq)),
            &i256(env, T_SCALE),
        )?,
        MAX_AMOUNT,
    )?;
    let proceeds = payoff.min(raw_proceeds);

    let debt_paid = debt.min(proceeds);
    let fee_collected = proceeds - debt_paid;
    let bad_debt = debt - debt_paid;

    let u_sc = u_scale(env);
    let erased_debt_num = i256(env, loan_units).mul(&i256(env, index));
    let debt_paid_num = i256(env, debt_paid).mul(&u_sc);
    let zero = i256(env, 0);

    let (reserve_loss_num, lp_loss_num) = if erased_debt_num > debt_paid_num {
        let shortfall = erased_debt_num.sub(&debt_paid_num);
        let res_loss = if *existing_reserve_num < shortfall {
            existing_reserve_num.clone()
        } else {
            shortfall.clone()
        };
        let lp_loss = shortfall.sub(&res_loss);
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
