#![no_std]

pub mod events;
pub mod foreclose;
pub mod loans;
pub mod math;
pub mod pool;
pub mod storage;
pub mod types;

use crate::events::{AssetSet, LiquidatorSet, ParamsSet, StrategySet};
use crate::math::{accrue_virtual, compute_rate_bps, i256, validate_params};
use crate::storage::{
    bump_instance, bump_persistent, is_contract_address, is_valid_address, load_init,
    load_open_count, load_params, load_pool, save_pool,
};
use crate::types::{
    AccountRepayment, AssetConfig, CollateralMode, ForeclosureReceipt, Health, Loan, LoanQuote,
    MarketError, MarketInit, MarketKey, Params, Pool, PoolView, RepayMode, Repayment, BPS_DENOM,
    R_SCALE,
};
use soroban_sdk::{contract, contractimpl, contractmeta, panic_with_error, Address, Env};

contractmeta!(key = "ver", val = "0.1.0");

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
        let initial_pool = Pool {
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
        env.storage()
            .instance()
            .set(&MarketKey::Pool, &initial_pool);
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
        if let Some(prev) = env
            .storage()
            .persistent()
            .get::<MarketKey, AssetConfig>(&key)
        {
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

        AssetSet {
            token: config.token,
            issuer: config.issuer,
            code: config.code,
            enabled: config.enabled,
        }
        .publish(&env);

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

        LiquidatorSet {
            liquidator,
            allowed,
        }
        .publish(&env);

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
        let current = load_pool(&env)?;
        let mut next = accrue_virtual(&env, &current, &old_params, env.ledger().timestamp())?;
        let (_, new_rate) =
            compute_rate_bps(&env, next.cash, next.debt_units, next.index, &params)?;
        next.rate_bps = new_rate;

        env.storage().instance().set(&MarketKey::Params, &params);
        save_pool(&env, &next);

        ParamsSet { params }.publish(&env);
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

        StrategySet { strategy, allowed }.publish(&env);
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
        pool::deposit(&env, lp, amount, min_shares)
    }

    pub fn withdraw(
        env: Env,
        lp: Address,
        shares: i128,
        min_amount: i128,
    ) -> Result<i128, MarketError> {
        pool::withdraw(&env, lp, shares, min_amount)
    }

    pub fn open_loan(
        env: Env,
        account: Address,
        asset: Address,
        pledge: i128,
        draw: i128,
    ) -> Result<u64, MarketError> {
        loans::open_loan(&env, account, asset, pledge, draw)
    }

    pub fn open_loan_by_account(
        env: Env,
        account: Address,
        asset: Address,
        pledge: i128,
        draw: i128,
    ) -> Result<u64, MarketError> {
        loans::open_loan_by_account(&env, account, asset, pledge, draw)
    }

    pub fn borrow_more(env: Env, loan_id: u64, draw: i128) -> Result<i128, MarketError> {
        loans::borrow_more(&env, loan_id, draw)
    }

    pub fn add_collateral(
        env: Env,
        loan_id: u64,
        amount: i128,
        mode: CollateralMode,
    ) -> Result<i128, MarketError> {
        loans::add_collateral(&env, loan_id, amount, mode)
    }

    pub fn add_collateral_by_account(
        env: Env,
        loan_id: u64,
        amount: i128,
    ) -> Result<(Address, i128), MarketError> {
        loans::add_collateral_by_account(&env, loan_id, amount)
    }

    pub fn release_collateral(env: Env, loan_id: u64, amount: i128) -> Result<i128, MarketError> {
        loans::release_collateral(&env, loan_id, amount)
    }

    pub fn release_collateral_by_account(
        env: Env,
        loan_id: u64,
        amount: i128,
    ) -> Result<(Address, i128), MarketError> {
        loans::release_collateral_by_account(&env, loan_id, amount)
    }

    pub fn repay(
        env: Env,
        loan_id: u64,
        payer: Address,
        amount: i128,
        mode: RepayMode,
    ) -> Result<Repayment, MarketError> {
        loans::repay(&env, loan_id, payer, amount, mode)
    }

    pub fn repay_by_account(
        env: Env,
        loan_id: u64,
        payer: Address,
        amount: i128,
    ) -> Result<AccountRepayment, MarketError> {
        loans::repay_by_account(&env, loan_id, payer, amount)
    }

    pub fn repay_and_close(
        env: Env,
        loan_id: u64,
        payer: Address,
        max_amount: i128,
    ) -> Result<Repayment, MarketError> {
        loans::repay_and_close(&env, loan_id, payer, max_amount)
    }

    pub fn repay_and_close_by_account(
        env: Env,
        loan_id: u64,
        payer: Address,
        max_amount: i128,
    ) -> Result<AccountRepayment, MarketError> {
        loans::repay_and_close_by_account(&env, loan_id, payer, max_amount)
    }

    pub fn rescue_repay(
        env: Env,
        loan_id: u64,
        max_amount: i128,
    ) -> Result<Repayment, MarketError> {
        loans::rescue_repay(&env, loan_id, max_amount)
    }

    pub fn foreclose(
        env: Env,
        loan_id: u64,
        liquidator: Address,
    ) -> Result<ForeclosureReceipt, MarketError> {
        foreclose::foreclose(&env, loan_id, liquidator)
    }

    pub fn quote_loan(env: Env, asset: Address, shares: i128, draw: i128) -> LoanQuote {
        loans::quote_loan(&env, asset, shares, draw)
    }

    pub fn get_loan(env: Env, loan_id: u64) -> Result<Loan, MarketError> {
        env.storage()
            .persistent()
            .get(&MarketKey::Loan(loan_id))
            .ok_or(MarketError::LoanNotFound)
    }

    pub fn active_loan(env: Env, account: Address) -> Option<u64> {
        env.storage().persistent().get(&MarketKey::Active(account))
    }

    pub fn loan_debt(env: Env, loan_id: u64) -> Result<i128, MarketError> {
        loans::loan_debt(&env, loan_id)
    }

    pub fn health(env: Env, loan_id: u64) -> Result<Health, MarketError> {
        loans::health(&env, loan_id)
    }

    pub fn pool_state(env: Env) -> Result<PoolView, MarketError> {
        pool::pool_state(&env)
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
mod accounting_fuzz;
#[cfg(test)]
mod tests;
