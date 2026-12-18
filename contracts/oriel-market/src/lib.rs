#![no_std]

pub mod math;
pub mod types;

use crate::math::{
    accrue_virtual, available_cash, build_pool_view, check_ltv_le, collateral_value,
    compute_max_draw, compute_rate_bps, debt_due, floor_div, i256, liquidation_nav, lp_nav_num,
    ltv_bps_display, mint_debt_units, origination_fee, to_i128_bounded, u_scale, validate_params,
};
use crate::types::{
    AssetConfig, LoanQuote, MarketError, MarketInit, MarketKey, NavFeedClient, NavReading, Params,
    Pool, PoolView, BPS_DENOM, MAX_AMOUNT, R_SCALE,
};
use soroban_sdk::{
    contract, contractimpl, panic_with_error, token, xdr::ToXdr, Address, BytesN, Env, Symbol,
};

const INSTANCE_LIFETIME_THRESHOLD: u32 = 17_280;
const INSTANCE_BUMP_AMOUNT: u32 = 120_960;
const PERSISTENT_LIFETIME_THRESHOLD: u32 = 17_280;
const PERSISTENT_BUMP_AMOUNT: u32 = 120_960;

fn is_contract_address(env: &Env, addr: &Address) -> bool {
    let xdr = addr.to_xdr(env);
    if xdr.len() != 40 {
        return false;
    }
    let header: BytesN<8> = match xdr.slice(0..8).try_into() {
        Ok(h) => h,
        Err(_) => return false,
    };
    header.to_array() == [0, 0, 0, 18, 0, 0, 0, 1]
}

fn is_valid_address(env: &Env, addr: &Address) -> bool {
    let xdr = addr.to_xdr(env);
    if xdr.len() == 44 {
        let header: BytesN<12> = match xdr.slice(0..12).try_into() {
            Ok(h) => h,
            Err(_) => return false,
        };
        return header.to_array() == [0, 0, 0, 18, 0, 0, 0, 0, 0, 0, 0, 0];
    }
    is_contract_address(env, addr)
}

fn bump_instance(env: &Env) {
    let max_ttl = env.storage().max_ttl();
    let threshold = INSTANCE_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = INSTANCE_BUMP_AMOUNT.min(max_ttl);
    env.storage().instance().extend_ttl(threshold, extend_to);
}

fn bump_persistent(env: &Env, key: &MarketKey) {
    let max_ttl = env.storage().max_ttl();
    let threshold = PERSISTENT_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = PERSISTENT_BUMP_AMOUNT.min(max_ttl);
    env.storage()
        .persistent()
        .extend_ttl(key, threshold, extend_to);
}

fn load_init(env: &Env) -> Result<MarketInit, MarketError> {
    env.storage()
        .instance()
        .get(&MarketKey::Init)
        .ok_or(MarketError::InvalidConfig)
}

fn load_params(env: &Env) -> Result<Params, MarketError> {
    env.storage()
        .instance()
        .get(&MarketKey::Params)
        .ok_or(MarketError::InvalidConfig)
}

fn load_pool(env: &Env) -> Result<Pool, MarketError> {
    env.storage()
        .instance()
        .get(&MarketKey::Pool)
        .ok_or(MarketError::InvalidConfig)
}

fn load_open_count(env: &Env) -> u32 {
    env.storage()
        .instance()
        .get(&MarketKey::OpenCount)
        .unwrap_or(0)
}

fn save_pool(env: &Env, pool: &Pool) {
    env.storage().instance().set(&MarketKey::Pool, pool);
    bump_instance(env);
}

fn read_fresh_nav(env: &Env, cfg: &AssetConfig) -> Result<NavReading, MarketError> {
    let feed = NavFeedClient::new(env, &cfg.nav_feed);
    let reading = match feed.try_get_nav(&cfg.token) {
        Ok(Ok(r)) => r,
        _ => return Err(MarketError::NavStale),
    };
    if reading.price <= 0 || reading.price > MAX_AMOUNT || reading.age > cfg.max_age_secs {
        return Err(MarketError::NavStale);
    }
    Ok(reading)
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

#[contract]
pub struct OrielMarket;

#[contractimpl]
impl OrielMarket {
    pub fn __constructor(env: Env, init: MarketInit, params: Params) {
        if !is_contract_address(&env, &init.factory)
            || !is_contract_address(&env, &init.stablecoin)
            || !is_contract_address(&env, &init.collateral)
            || !is_valid_address(&env, &init.admin)
            || !is_valid_address(&env, &init.issuer)
            || init.stablecoin == init.collateral
            || init.factory == init.stablecoin
            || init.factory == init.collateral
            || init.asset_code.is_empty()
            || validate_params(&params).is_err()
        {
            panic_with_error!(&env, MarketError::InvalidConfig);
        }

        let now = env.ledger().timestamp();
        let pool = Pool {
            cash: 0,
            debt_units: 0,
            index: R_SCALE,
            reserve_num: i256(&env, 0),
            lp_supply: 0,
            last_accrual: now,
            rate_bps: params.base_bps,
        };

        env.storage().instance().set(&MarketKey::Init, &init);
        env.storage().instance().set(&MarketKey::Params, &params);
        env.storage().instance().set(&MarketKey::Pool, &pool);
        env.storage().instance().set(&MarketKey::NextLoan, &1u64);
        env.storage().instance().set(&MarketKey::OpenCount, &0u32);
        bump_instance(&env);
    }

    pub fn factory(env: Env) -> Address {
        load_init(&env)
            .unwrap_or_else(|e| panic_with_error!(&env, e))
            .factory
    }

    pub fn stablecoin(env: Env) -> Address {
        load_init(&env)
            .unwrap_or_else(|e| panic_with_error!(&env, e))
            .stablecoin
    }

    pub fn set_asset(env: Env, admin: Address, config: AssetConfig) -> Result<(), MarketError> {
        let init = load_init(&env)?;
        if admin != init.admin {
            return Err(MarketError::NotAdmin);
        }
        admin.require_auth();

        // Pin exact canonical collateral identity (token, code, issuer)
        if config.token != init.collateral
            || config.issuer != init.issuer
            || config.code != init.asset_code
        {
            return Err(MarketError::UnknownIssuer);
        }

        let b = BPS_DENOM as u32;
        if config.decimals != 7
            || !is_contract_address(&env, &config.nav_feed)
            || config.max_ltv_bps == 0
            || config.max_ltv_bps > config.warning_bps
            || config.warning_bps >= config.liquidation_bps
            || config.liquidation_bps > b
            || config.discount_bps >= b
            || config.foreclosure_fee_bps > b
            || config.max_age_secs == 0
        {
            return Err(MarketError::InvalidConfig);
        }

        let key = MarketKey::Asset(config.token.clone());
        if let Some(prev) = env.storage().persistent().get::<MarketKey, AssetConfig>(&key) {
            if prev.nav_feed != config.nav_feed {
                return Err(MarketError::InvalidConfig);
            }
            let risk_changed = prev.max_ltv_bps != config.max_ltv_bps
                || prev.warning_bps != config.warning_bps
                || prev.liquidation_bps != config.liquidation_bps
                || prev.discount_bps != config.discount_bps
                || prev.foreclosure_fee_bps != config.foreclosure_fee_bps
                || prev.max_age_secs != config.max_age_secs;
            if risk_changed && load_open_count(&env) > 0 {
                return Err(MarketError::InvalidConfig);
            }
        }

        env.storage().persistent().set(&key, &config);
        bump_persistent(&env, &key);
        bump_instance(&env);

        #[allow(deprecated)]
        env.events().publish(
            (Symbol::new(&env, "AssetSet"), config.token),
            (config.issuer, config.code, config.enabled),
        );

        Ok(())
    }

    pub fn set_liquidator(
        env: Env,
        admin: Address,
        liquidator: Address,
        allowed: bool,
    ) -> Result<(), MarketError> {
        let init = load_init(&env)?;
        if admin != init.admin {
            return Err(MarketError::NotAdmin);
        }
        admin.require_auth();

        if allowed && !is_valid_address(&env, &liquidator) {
            return Err(MarketError::InvalidConfig);
        }

        let key = MarketKey::Liquidator(liquidator.clone());
        if allowed {
            env.storage().persistent().set(&key, &true);
            bump_persistent(&env, &key);
        } else {
            env.storage().persistent().remove(&key);
        }
        bump_instance(&env);

        #[allow(deprecated)]
        env.events().publish(
            (Symbol::new(&env, "LiquidatorSet"), liquidator),
            (allowed,),
        );

        Ok(())
    }

    pub fn set_params(env: Env, admin: Address, params: Params) -> Result<(), MarketError> {
        let init = load_init(&env)?;
        if admin != init.admin {
            return Err(MarketError::NotAdmin);
        }
        admin.require_auth();
        validate_params(&params)?;

        let old_params = load_params(&env)?;
        let pool = load_pool(&env)?;
        let mut next = accrue_virtual(&env, &pool, &old_params, env.ledger().timestamp())?;
        let (_, new_rate) =
            compute_rate_bps(&env, next.cash, next.debt_units, next.index, &params)?;
        next.rate_bps = new_rate;

        env.storage().instance().set(&MarketKey::Params, &params);
        save_pool(&env, &next);

        #[allow(deprecated)]
        env.events()
            .publish((Symbol::new(&env, "ParamsSet"),), (params,));

        Ok(())
    }

    pub fn set_strategy(
        env: Env,
        admin: Address,
        strategy: Address,
        allowed: bool,
    ) -> Result<(), MarketError> {
        let init = load_init(&env)?;
        if admin != init.admin {
            return Err(MarketError::NotAdmin);
        }
        admin.require_auth();

        if allowed && !is_contract_address(&env, &strategy) {
            return Err(MarketError::InvalidConfig);
        }

        let key = MarketKey::Strategy(strategy.clone());
        if allowed {
            env.storage().persistent().set(&key, &true);
            bump_persistent(&env, &key);
        } else {
            env.storage().persistent().remove(&key);
        }
        bump_instance(&env);

        #[allow(deprecated)]
        env.events()
            .publish((Symbol::new(&env, "StrategySet"), strategy), (allowed,));

        Ok(())
    }

    pub fn strategy_allowed(env: Env, strategy: Address) -> bool {
        env.storage()
            .persistent()
            .get(&MarketKey::Strategy(strategy))
            .unwrap_or(false)
    }

    pub fn deposit(
        env: Env,
        lp: Address,
        amount: i128,
        min_shares: i128,
    ) -> Result<i128, MarketError> {
        lp.require_auth();
        if amount <= 0 || amount > MAX_AMOUNT || min_shares < 0 {
            return Err(MarketError::InvalidAmount);
        }

        let init = load_init(&env)?;
        let params = load_params(&env)?;
        let mut pool = accrue_virtual(&env, &load_pool(&env)?, &params, env.ledger().timestamp())?;

        let u_sc = u_scale(&env);
        let nav_num = lp_nav_num(&env, &pool);

        let minted = if pool.lp_supply == 0 {
            amount
        } else {
            if nav_num <= i256(&env, 0) {
                return Err(MarketError::PoolInsolvent);
            }
            let num = i256(&env, amount)
                .mul(&i256(&env, pool.lp_supply))
                .mul(&u_sc);
            to_i128_bounded(&floor_div(&env, &num, &nav_num)?, MAX_AMOUNT)?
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
        token::TokenClient::new(&env, &init.stablecoin).transfer(&lp, &self_addr, &amount);

        pool.cash = new_cash;
        pool.lp_supply = new_supply;
        let (_, new_rate) =
            compute_rate_bps(&env, pool.cash, pool.debt_units, pool.index, &params)?;
        pool.rate_bps = new_rate;
        save_pool(&env, &pool);

        let lp_key = MarketKey::Lp(lp.clone());
        let old_bal: i128 = env.storage().persistent().get(&lp_key).unwrap_or(0);
        let new_bal = old_bal
            .checked_add(minted)
            .ok_or(MarketError::ArithmeticLimit)?;
        env.storage().persistent().set(&lp_key, &new_bal);
        bump_persistent(&env, &lp_key);

        #[allow(deprecated)]
        env.events()
            .publish((Symbol::new(&env, "LpDeposit"), lp), (amount, minted));

        Ok(minted)
    }

    pub fn withdraw(
        env: Env,
        lp: Address,
        shares: i128,
        min_amount: i128,
    ) -> Result<i128, MarketError> {
        lp.require_auth();
        if shares <= 0 || shares > MAX_AMOUNT || min_amount < 0 {
            return Err(MarketError::InvalidAmount);
        }

        let lp_key = MarketKey::Lp(lp.clone());
        let old_bal: i128 = env.storage().persistent().get(&lp_key).unwrap_or(0);
        if shares > old_bal {
            return Err(MarketError::LpSharesLow);
        }

        let init = load_init(&env)?;
        let params = load_params(&env)?;
        let mut pool = accrue_virtual(&env, &load_pool(&env)?, &params, env.ledger().timestamp())?;

        if shares == pool.lp_supply && pool.debt_units > 0 {
            return Err(MarketError::PoolCashLow);
        }

        let u_sc = u_scale(&env);
        let nav_num = lp_nav_num(&env, &pool);
        let zero = i256(&env, 0);

        let amount = if nav_num == zero {
            // Fully wiped pool with no live debt allows burning worthless shares with min_amount == 0
            if min_amount > 0 {
                return Err(MarketError::TooFewShares);
            }
            0i128
        } else {
            let num = i256(&env, shares).mul(&nav_num);
            let den = i256(&env, pool.lp_supply).mul(&u_sc);
            let out = to_i128_bounded(&floor_div(&env, &num, &den)?, MAX_AMOUNT)?;
            if out <= 0 || out < min_amount {
                return Err(MarketError::TooFewShares);
            }
            let avail = available_cash(&env, &pool)?;
            if out > avail {
                return Err(MarketError::PoolCashLow);
            }
            out
        };

        let new_cash = pool.cash - amount;
        let new_supply = pool.lp_supply - shares;
        pool.cash = new_cash;
        pool.lp_supply = new_supply;

        // Assign fractional residual book value on final zero-debt redemption to reserves
        if new_supply == 0 && pool.debt_units == 0 {
            let remaining_cash_num = i256(&env, new_cash).mul(&u_sc);
            if remaining_cash_num > pool.reserve_num {
                pool.reserve_num = remaining_cash_num;
            }
        }

        let (_, new_rate) =
            compute_rate_bps(&env, pool.cash, pool.debt_units, pool.index, &params)?;
        pool.rate_bps = new_rate;
        save_pool(&env, &pool);

        let new_bal = old_bal - shares;
        if new_bal == 0 {
            env.storage().persistent().remove(&lp_key);
        } else {
            env.storage().persistent().set(&lp_key, &new_bal);
            bump_persistent(&env, &lp_key);
        }

        if amount > 0 {
            let self_addr = env.current_contract_address();
            token::TokenClient::new(&env, &init.stablecoin).transfer(&self_addr, &lp, &amount);
        }

        #[allow(deprecated)]
        env.events()
            .publish((Symbol::new(&env, "LpWithdraw"), lp), (shares, amount));

        Ok(amount)
    }

    pub fn quote_loan(env: Env, asset: Address, shares: i128, draw: i128) -> LoanQuote {
        let init = match load_init(&env) {
            Ok(i) => i,
            Err(e) => return quote_refusal(e),
        };
        if asset != init.collateral {
            return quote_refusal(MarketError::UnknownIssuer);
        }
        let cfg: AssetConfig = match env.storage().persistent().get(&MarketKey::Asset(asset)) {
            Some(c) => c,
            None => return quote_refusal(MarketError::UnknownIssuer),
        };
        if !cfg.enabled {
            return quote_refusal(MarketError::AssetDisabled);
        }
        let nav = match read_fresh_nav(&env, &cfg) {
            Ok(n) => n,
            Err(e) => return quote_refusal(e),
        };
        if shares <= 0 || shares > MAX_AMOUNT || draw <= 0 || draw > MAX_AMOUNT {
            return quote_refusal(MarketError::InvalidAmount);
        }

        let params = match load_params(&env) {
            Ok(p) => p,
            Err(e) => return quote_refusal(e),
        };
        let pool = match load_pool(&env)
            .and_then(|p| accrue_virtual(&env, &p, &params, env.ledger().timestamp()))
        {
            Ok(p) => p,
            Err(e) => return quote_refusal(e),
        };

        let val = match collateral_value(&env, shares, nav.price) {
            Ok(v) => v,
            Err(e) => return quote_refusal(e),
        };
        let avail = match available_cash(&env, &pool) {
            Ok(a) => a,
            Err(e) => return quote_refusal(e),
        };
        let max_draw = match compute_max_draw(
            &env,
            val,
            avail,
            cfg.max_ltv_bps,
            params.origination_bps,
            pool.index,
        ) {
            Ok(m) => m,
            Err(e) => return quote_refusal(e),
        };
        let fee = match origination_fee(&env, draw, params.origination_bps) {
            Ok(f) => f,
            Err(e) => return quote_refusal(e),
        };
        let gross = match draw.checked_add(fee) {
            Some(g) if g <= MAX_AMOUNT => g,
            _ => return quote_refusal(MarketError::ArithmeticLimit),
        };
        let minted_units = match mint_debt_units(&env, gross, pool.index) {
            Ok(u) => u,
            Err(e) => return quote_refusal(e),
        };
        let resulting_debt = match debt_due(&env, minted_units, pool.index) {
            Ok(d) => d,
            Err(e) => return quote_refusal(e),
        };
        let ltv_bps = ltv_bps_display(&env, resulting_debt, val);
        let liq_nav = match liquidation_nav(&env, resulting_debt, shares, cfg.liquidation_bps) {
            Ok(n) => n,
            Err(e) => return quote_refusal(e),
        };

        let refusal = if draw > avail {
            Some(MarketError::PoolCashLow as u32)
        } else if !check_ltv_le(&env, resulting_debt, val, cfg.max_ltv_bps) {
            Some(MarketError::OverMaxLtv as u32)
        } else {
            None
        };

        let projected_rate_bps = if refusal.is_none() {
            let new_cash = pool.cash - draw;
            let new_units = match pool.debt_units.checked_add(minted_units) {
                Some(u) => u,
                None => return quote_refusal(MarketError::ArithmeticLimit),
            };
            match compute_rate_bps(&env, new_cash, new_units, pool.index, &params) {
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

    pub fn pool_state(env: Env) -> Result<PoolView, MarketError> {
        let params = load_params(&env)?;
        let now = env.ledger().timestamp();
        let pool = accrue_virtual(&env, &load_pool(&env)?, &params, now)?;
        build_pool_view(&env, &pool, &params, now)
    }

    pub fn asset_config(env: Env, asset: Address) -> Option<AssetConfig> {
        env.storage().persistent().get(&MarketKey::Asset(asset))
    }

    pub fn lp_balance(env: Env, lp: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&MarketKey::Lp(lp))
            .unwrap_or(0)
    }

    pub fn bump(
        env: Env,
        loan_id: Option<u64>,
        lp: Option<Address>,
        liquidator: Option<Address>,
        strategy: Option<Address>,
    ) {
        bump_instance(&env);
        if let Ok(init) = load_init(&env) {
            let ak = MarketKey::Asset(init.collateral);
            if env.storage().persistent().has(&ak) {
                bump_persistent(&env, &ak);
            }
        }
        if let Some(id) = loan_id {
            let lk = MarketKey::Loan(id);
            if env.storage().persistent().has(&lk) {
                bump_persistent(&env, &lk);
            }
        }
        if let Some(l) = lp {
            let k = MarketKey::Lp(l);
            if env.storage().persistent().has(&k) {
                bump_persistent(&env, &k);
            }
        }
        if let Some(q) = liquidator {
            let k = MarketKey::Liquidator(q);
            if env.storage().persistent().has(&k) {
                bump_persistent(&env, &k);
            }
        }
        if let Some(s) = strategy {
            let k = MarketKey::Strategy(s);
            if env.storage().persistent().has(&k) {
                bump_persistent(&env, &k);
            }
        }
    }
}

#[cfg(test)]
mod tests;
