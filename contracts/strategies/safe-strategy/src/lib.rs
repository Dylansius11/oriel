#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contractmeta,
    contracttype, panic_with_error, symbol_short, token, xdr::ToXdr, Address, BytesN, Env, Error,
    Symbol, I256,
};

contractmeta!(key = "ver", val = "0.1.0");

const BPS_DENOM: i128 = 10_000;
const YEAR_SECS: i128 = 31_536_000;
const MAX_AMOUNT: i128 = 1_000_000_000_000_000_000; // 10^18
const INSTANCE_LIFETIME_THRESHOLD: u32 = 17_280;
const INSTANCE_BUMP_AMOUNT: u32 = 120_960;
const PERSISTENT_LIFETIME_THRESHOLD: u32 = 17_280;
const PERSISTENT_BUMP_AMOUNT: u32 = 120_960;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum StrategyError {
    StrategyNotAllowed = 500,
    CapExceeded = 501,
    InvalidAmount = 502,
    StrategyLiquidityLow = 503,
    InvalidConfig = 504,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StrategyInit {
    pub market: Address,
    pub stablecoin: Address,
    pub fixed_bps: u32,
    pub simulated: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct YieldHint {
    pub annual_bps: u32,
    pub as_of: u64,
    pub simulated: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum StrategyKey {
    Init,
    MarkedAssets,
    TotalUnits,
    LastMark,
    Position(Address),
}

#[contractevent(topics = ["StrategyDeposit"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StrategyDeposit {
    #[topic]
    pub account: Address,
    pub amount: i128,
    pub minted: i128,
}

#[contractevent(topics = ["StrategyWithdraw"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StrategyWithdraw {
    #[topic]
    pub account: Address,
    pub amount: i128,
    pub burned: i128,
}

#[contractclient(name = "MarketClient")]
pub trait MarketInterface {
    fn factory(env: Env) -> Address;
    fn strategy_allowed(env: Env, strategy: Address) -> bool;
}

#[contractclient(name = "FactoryClient")]
pub trait FactoryInterface {
    fn is_oriel_account(env: Env, account: Address) -> bool;
}

#[contractclient(name = "AccountClient")]
pub trait AccountInterface {
    fn reserve_strategy(env: Env, strategy: Address, amount: i128);
    fn clear_strategy(env: Env, strategy: Address);
}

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

fn bump_instance(env: &Env) {
    let max_ttl = env.storage().max_ttl();
    let threshold = INSTANCE_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = INSTANCE_BUMP_AMOUNT.min(max_ttl);
    env.storage().instance().extend_ttl(threshold, extend_to);
}

fn bump_persistent(env: &Env, key: &StrategyKey) {
    let max_ttl = env.storage().max_ttl();
    let threshold = PERSISTENT_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = PERSISTENT_BUMP_AMOUNT.min(max_ttl);
    env.storage()
        .persistent()
        .extend_ttl(key, threshold, extend_to);
}

fn load_init(env: &Env) -> Result<StrategyInit, StrategyError> {
    env.storage()
        .instance()
        .get(&StrategyKey::Init)
        .ok_or(StrategyError::InvalidConfig)
}

fn load_marked_assets(env: &Env) -> i128 {
    env.storage()
        .instance()
        .get(&StrategyKey::MarkedAssets)
        .unwrap_or(0)
}

fn load_total_units(env: &Env) -> i128 {
    env.storage()
        .instance()
        .get(&StrategyKey::TotalUnits)
        .unwrap_or(0)
}

fn load_last_mark(env: &Env) -> u64 {
    env.storage()
        .instance()
        .get(&StrategyKey::LastMark)
        .unwrap_or(0)
}

fn i256(env: &Env, v: i128) -> I256 {
    I256::from_i128(env, v)
}

fn mul_div_floor(env: &Env, a: i128, b: i128, denom: i128) -> Result<i128, StrategyError> {
    if denom <= 0 || a < 0 || b < 0 {
        return Err(StrategyError::InvalidAmount);
    }
    let prod = i256(env, a)
        .checked_mul(&i256(env, b))
        .ok_or(StrategyError::InvalidAmount)?;
    let q = prod
        .checked_div(&i256(env, denom))
        .ok_or(StrategyError::InvalidAmount)?;
    q.to_i128().ok_or(StrategyError::InvalidAmount)
}

fn mul_div_ceil(env: &Env, a: i128, b: i128, denom: i128) -> Result<i128, StrategyError> {
    if denom <= 0 || a < 0 || b < 0 {
        return Err(StrategyError::InvalidAmount);
    }
    let prod = i256(env, a)
        .checked_mul(&i256(env, b))
        .ok_or(StrategyError::InvalidAmount)?;
    let d = i256(env, denom);
    let q = prod.checked_div(&d).ok_or(StrategyError::InvalidAmount)?;
    let r = prod
        .checked_rem_euclid(&d)
        .ok_or(StrategyError::InvalidAmount)?;
    let res = if r > i256(env, 0) {
        q.checked_add(&i256(env, 1))
            .ok_or(StrategyError::InvalidAmount)?
    } else {
        q
    };
    res.to_i128().ok_or(StrategyError::InvalidAmount)
}

/// Preview current marked assets including accrued subsidy yield (S8 stand-in).
fn preview_marked_assets(env: &Env, init: &StrategyInit) -> Result<i128, StrategyError> {
    let marked = load_marked_assets(env);
    let total_units = load_total_units(env);
    if total_units == 0 || marked == 0 {
        return Ok(marked);
    }
    let now = env.ledger().timestamp();
    let last = load_last_mark(env);
    let elapsed = now.saturating_sub(last);
    if elapsed == 0 || init.fixed_bps == 0 {
        return Ok(marked);
    }

    let self_addr = env.current_contract_address();
    let vault_bal = token::TokenClient::new(env, &init.stablecoin).balance(&self_addr);
    let subsidy_headroom = vault_bal.saturating_sub(marked);
    if subsidy_headroom <= 0 {
        return Ok(marked);
    }

    let denom = BPS_DENOM
        .checked_mul(YEAR_SECS)
        .ok_or(StrategyError::InvalidConfig)?;
    let rate_dt = (init.fixed_bps as i128)
        .checked_mul(elapsed as i128)
        .ok_or(StrategyError::InvalidAmount)?;
    let yield_credit = mul_div_floor(env, marked, rate_dt, denom)?;
    let applied = yield_credit.min(subsidy_headroom);
    marked
        .checked_add(applied)
        .ok_or(StrategyError::InvalidAmount)
}

fn checkpoint_yield(env: &Env, init: &StrategyInit) -> Result<i128, StrategyError> {
    let next_marked = preview_marked_assets(env, init)?;
    env.storage()
        .instance()
        .set(&StrategyKey::MarkedAssets, &next_marked);
    env.storage()
        .instance()
        .set(&StrategyKey::LastMark, &env.ledger().timestamp());
    bump_instance(env);
    Ok(next_marked)
}

#[contract]
pub struct SafeStrategy;

#[contractimpl]
impl SafeStrategy {
    pub fn __constructor(env: Env, init: StrategyInit) {
        if !is_contract_address(&env, &init.market)
            || !is_contract_address(&env, &init.stablecoin)
            || init.market == init.stablecoin
            || init.fixed_bps > BPS_DENOM as u32
        {
            panic_with_error!(&env, StrategyError::InvalidConfig);
        }
        env.storage().instance().set(&StrategyKey::Init, &init);
        env.storage()
            .instance()
            .set(&StrategyKey::MarkedAssets, &0i128);
        env.storage()
            .instance()
            .set(&StrategyKey::TotalUnits, &0i128);
        env.storage()
            .instance()
            .set(&StrategyKey::LastMark, &env.ledger().timestamp());
        bump_instance(&env);
    }

    pub fn deposit(env: Env, account: Address, amount: i128) -> Result<i128, StrategyError> {
        Self::deposit_impl(&env, account, amount, false)
    }

    pub fn deposit_by_account(
        env: Env,
        account: Address,
        amount: i128,
    ) -> Result<i128, StrategyError> {
        Self::deposit_impl(&env, account, amount, true)
    }

    fn deposit_impl(
        env: &Env,
        account: Address,
        amount: i128,
        skip_account_callback: bool,
    ) -> Result<i128, StrategyError> {
        let init = load_init(env)?;
        let self_addr = env.current_contract_address();

        let market = MarketClient::new(env, &init.market);
        if !market.strategy_allowed(&self_addr) {
            return Err(StrategyError::StrategyNotAllowed);
        }
        let factory_addr = market.factory();
        if !FactoryClient::new(env, &factory_addr).is_oriel_account(&account) {
            return Err(StrategyError::StrategyNotAllowed);
        }

        account.require_auth();
        if !(1..=MAX_AMOUNT).contains(&amount) {
            return Err(StrategyError::InvalidAmount);
        }

        let marked = checkpoint_yield(env, &init)?;
        let total_units = load_total_units(env);
        let minted = if total_units == 0 || marked == 0 {
            amount
        } else {
            mul_div_floor(env, amount, total_units, marked)?
        };
        if minted <= 0 {
            return Err(StrategyError::InvalidAmount);
        }

        if !skip_account_callback {
            // Reserve principal under account caps; map account #112 -> StrategyError::CapExceeded (501)
            let res = AccountClient::new(env, &account).try_reserve_strategy(&self_addr, &amount);
            match res {
                Ok(Ok(())) => {}
                Err(Ok(err)) if err == Error::from_contract_error(112) => {
                    return Err(StrategyError::CapExceeded);
                }
                Err(Ok(err)) if err == Error::from_contract_error(111) => {
                    return Err(StrategyError::StrategyNotAllowed);
                }
                _ => return Err(StrategyError::StrategyNotAllowed),
            }
        }

        token::TokenClient::new(env, &init.stablecoin).transfer(&account, &self_addr, &amount);

        let new_marked = marked
            .checked_add(amount)
            .ok_or(StrategyError::InvalidAmount)?;
        let new_total = total_units
            .checked_add(minted)
            .ok_or(StrategyError::InvalidAmount)?;
        let pos_key = StrategyKey::Position(account.clone());
        let old_pos: i128 = env.storage().persistent().get(&pos_key).unwrap_or(0);
        let new_pos = old_pos
            .checked_add(minted)
            .ok_or(StrategyError::InvalidAmount)?;

        env.storage().persistent().set(&pos_key, &new_pos);
        bump_persistent(env, &pos_key);
        env.storage()
            .instance()
            .set(&StrategyKey::MarkedAssets, &new_marked);
        env.storage()
            .instance()
            .set(&StrategyKey::TotalUnits, &new_total);
        bump_instance(env);

        StrategyDeposit {
            account,
            amount,
            minted,
        }
        .publish(env);

        Ok(minted)
    }

    pub fn withdraw(env: Env, account: Address, amount: i128) -> Result<i128, StrategyError> {
        let (out, _) = Self::withdraw_impl(&env, account, amount, false)?;
        Ok(out)
    }

    pub fn withdraw_by_account(
        env: Env,
        account: Address,
        amount: i128,
    ) -> Result<(i128, bool), StrategyError> {
        Self::withdraw_impl(&env, account, amount, true)
    }

    fn withdraw_impl(
        env: &Env,
        account: Address,
        amount: i128,
        skip_account_callback: bool,
    ) -> Result<(i128, bool), StrategyError> {
        let init = load_init(env)?;
        let self_addr = env.current_contract_address();

        // Registry removal MUST NOT block withdrawals of an existing position.
        account.require_auth();
        if !(1..=MAX_AMOUNT).contains(&amount) {
            return Err(StrategyError::InvalidAmount);
        }

        let pos_key = StrategyKey::Position(account.clone());
        let acct_units: i128 = env.storage().persistent().get(&pos_key).unwrap_or(0);
        if acct_units <= 0 {
            return Err(StrategyError::InvalidAmount);
        }

        let marked = checkpoint_yield(env, &init)?;
        let total_units = load_total_units(env);
        if total_units <= 0 || marked <= 0 {
            return Err(StrategyError::StrategyLiquidityLow);
        }

        let acct_val = mul_div_floor(env, acct_units, marked, total_units)?;
        if amount > acct_val {
            return Err(StrategyError::InvalidAmount);
        }

        let stable = token::TokenClient::new(env, &init.stablecoin);
        if stable.balance(&self_addr) < amount {
            return Err(StrategyError::StrategyLiquidityLow);
        }

        let burned = mul_div_ceil(env, amount, total_units, marked)?.min(acct_units);
        let new_acct_units = acct_units
            .checked_sub(burned)
            .ok_or(StrategyError::InvalidAmount)?;
        let new_total = total_units
            .checked_sub(burned)
            .ok_or(StrategyError::InvalidAmount)?;
        let new_marked = if new_total == 0 {
            0
        } else {
            marked.saturating_sub(amount)
        };

        if new_acct_units == 0 {
            env.storage().persistent().remove(&pos_key);
        } else {
            env.storage().persistent().set(&pos_key, &new_acct_units);
            bump_persistent(env, &pos_key);
        }
        env.storage()
            .instance()
            .set(&StrategyKey::MarkedAssets, &new_marked);
        env.storage()
            .instance()
            .set(&StrategyKey::TotalUnits, &new_total);
        bump_instance(env);

        // Pay ONLY to the owning account
        stable.transfer(&self_addr, &account, &amount);

        if new_acct_units == 0 && !skip_account_callback {
            AccountClient::new(env, &account).clear_strategy(&self_addr);
        }

        StrategyWithdraw {
            account,
            amount,
            burned,
        }
        .publish(env);

        Ok((amount, new_acct_units == 0))
    }

    pub fn value(env: Env, account: Address) -> Result<i128, StrategyError> {
        let init = load_init(&env)?;
        let acct_units: i128 = env
            .storage()
            .persistent()
            .get(&StrategyKey::Position(account))
            .unwrap_or(0);
        if acct_units <= 0 {
            return Ok(0);
        }
        let total_units = load_total_units(&env);
        let marked = preview_marked_assets(&env, &init)?;
        if total_units <= 0 || marked <= 0 {
            return Ok(0);
        }
        mul_div_floor(&env, acct_units, marked, total_units)
    }

    pub fn risk_label(_env: Env) -> Symbol {
        symbol_short!("Safe")
    }

    pub fn yield_hint(env: Env) -> Result<YieldHint, StrategyError> {
        let init = load_init(&env)?;
        Ok(YieldHint {
            annual_bps: init.fixed_bps,
            as_of: env.ledger().timestamp(),
            simulated: init.simulated,
        })
    }

    pub fn bump(env: Env, account: Option<Address>) {
        bump_instance(&env);
        if let Some(acct) = account {
            let key = StrategyKey::Position(acct);
            if env.storage().persistent().has(&key) {
                bump_persistent(&env, &key);
            }
        }
    }
}

#[cfg(test)]
mod tests;
