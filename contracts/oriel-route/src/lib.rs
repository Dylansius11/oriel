#![no_std]

use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contractclient, contracterror, contractevent, contractimpl, contractmeta,
    contracttype, panic_with_error, symbol_short, token, vec,
    xdr::ToXdr,
    Address, BytesN, Env, IntoVal, I256,
};

contractmeta!(key = "ver", val = "0.1.0");

const BPS_DENOM: i128 = 10_000;
const MAX_AMOUNT: i128 = 1_000_000_000_000_000_000; // 10^18
const INSTANCE_LIFETIME_THRESHOLD: u32 = 17_280;
const INSTANCE_BUMP_AMOUNT: u32 = 120_960;
const PERSISTENT_LIFETIME_THRESHOLD: u32 = 17_280;
const PERSISTENT_BUMP_AMOUNT: u32 = 120_960;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum RouteError {
    NotOwner = 800,
    PayeeNotAllowed = 801,
    PayeeExpired = 802,
    CapExceeded = 803,
    InvalidAmount = 804,
    InvalidConfig = 805,
    NothingToSweep = 806,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum RepayMode {
    Ordinary,
    Rescue,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Repayment {
    pub paid: i128,
    pub debt_remaining: i128,
    pub closed: bool,
}

#[contractclient(name = "MarketClient")]
pub trait MarketInterface {
    fn loan_debt(env: Env, loan_id: u64) -> i128;
    fn repay(env: Env, loan_id: u64, payer: Address, amount: i128, mode: RepayMode) -> Repayment;
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RouteInit {
    pub owner: Address,
    pub market: Address,
    pub stablecoin: Address,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PayeeRule {
    pub cap: i128,
    pub spent: i128,
    pub expires_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AutoRepayConfig {
    pub loan_id: u64,
    pub sweep_bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum RouteKey {
    Init,
    AutoRepay,
    AccountedBalance,
    Payee(Address),
}

#[contractevent(topics = ["PayeeLimitSet"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PayeeLimitSet {
    #[topic]
    pub payee: Address,
    pub cap: i128,
    pub expires_at: u64,
}

#[contractevent(topics = ["RoutePaid"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RoutePaid {
    #[topic]
    pub payee: Address,
    pub amount: i128,
    pub total_spent: i128,
}

#[contractevent(topics = ["AutoRepaySwept"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AutoRepaySwept {
    #[topic]
    pub loan_id: u64,
    pub inflow: i128,
    pub swept: i128,
}

fn is_contract_address(env: &Env, addr: &Address) -> bool {
    let xdr = addr.to_xdr(env);
    if xdr.len() != 40 {
        return false;
    }
    let Ok(header): Result<BytesN<8>, _> = xdr.slice(0..8).try_into() else {
        return false;
    };
    header.to_array() == [0, 0, 0, 18, 0, 0, 0, 1]
}

fn bump_instance(env: &Env) {
    let max_ttl = env.storage().max_ttl();
    let threshold = INSTANCE_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = INSTANCE_BUMP_AMOUNT.min(max_ttl);
    env.storage().instance().extend_ttl(threshold, extend_to);
}

fn bump_persistent(env: &Env, key: &RouteKey) {
    let max_ttl = env.storage().max_ttl();
    let threshold = PERSISTENT_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = PERSISTENT_BUMP_AMOUNT.min(max_ttl);
    env.storage()
        .persistent()
        .extend_ttl(key, threshold, extend_to);
}

fn load_init(env: &Env) -> Result<RouteInit, RouteError> {
    env.storage()
        .instance()
        .get(&RouteKey::Init)
        .ok_or(RouteError::InvalidConfig)
}

fn load_accounted(env: &Env) -> i128 {
    env.storage()
        .instance()
        .get(&RouteKey::AccountedBalance)
        .unwrap_or(0)
}

fn mul_div_floor(env: &Env, a: i128, b: i128, denom: i128) -> Result<i128, RouteError> {
    if denom <= 0 || a < 0 || b < 0 {
        return Err(RouteError::InvalidAmount);
    }
    let prod = I256::from_i128(env, a)
        .checked_mul(&I256::from_i128(env, b))
        .ok_or(RouteError::InvalidAmount)?;
    let q = prod
        .checked_div(&I256::from_i128(env, denom))
        .ok_or(RouteError::InvalidAmount)?;
    q.to_i128().ok_or(RouteError::InvalidAmount)
}

#[contract]
pub struct OrielRoute;

#[contractimpl]
impl OrielRoute {
    pub fn __constructor(env: Env, init: RouteInit) {
        if !is_contract_address(&env, &init.market)
            || !is_contract_address(&env, &init.stablecoin)
            || init.market == init.stablecoin
        {
            panic_with_error!(&env, RouteError::InvalidConfig);
        }
        env.storage().instance().set(&RouteKey::Init, &init);
        env.storage()
            .instance()
            .set(&RouteKey::AccountedBalance, &0i128);
        bump_instance(&env);
    }

    /// Owner sets (or removes with cap == 0) an allowlisted payee with cumulative spend cap & expiry.
    pub fn set_payee_limit(
        env: Env,
        payee: Address,
        cap: i128,
        expires_at: u64,
    ) -> Result<(), RouteError> {
        let init = load_init(&env)?;
        init.owner.require_auth();

        let key = RouteKey::Payee(payee.clone());
        if cap == 0 {
            env.storage().persistent().remove(&key);
            bump_instance(&env);
            PayeeLimitSet {
                payee,
                cap: 0,
                expires_at,
            }
            .publish(&env);
            return Ok(());
        }
        if !(1..=MAX_AMOUNT).contains(&cap) || expires_at <= env.ledger().timestamp() {
            return Err(RouteError::InvalidConfig);
        }
        let existing_spent: i128 = env
            .storage()
            .persistent()
            .get::<RouteKey, PayeeRule>(&key)
            .map(|r| r.spent)
            .unwrap_or(0);
        let rule = PayeeRule {
            cap,
            spent: existing_spent,
            expires_at,
        };
        env.storage().persistent().set(&key, &rule);
        bump_persistent(&env, &key);
        bump_instance(&env);

        PayeeLimitSet {
            payee,
            cap,
            expires_at,
        }
        .publish(&env);
        Ok(())
    }

    /// Pay an allowlisted payee within cap and expiry.
    pub fn pay(env: Env, payee: Address, amount: i128) -> Result<i128, RouteError> {
        let init = load_init(&env)?;
        init.owner.require_auth();
        if !(1..=MAX_AMOUNT).contains(&amount) {
            return Err(RouteError::InvalidAmount);
        }

        let key = RouteKey::Payee(payee.clone());
        let mut rule: PayeeRule = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(RouteError::PayeeNotAllowed)?;

        if env.ledger().timestamp() > rule.expires_at {
            return Err(RouteError::PayeeExpired);
        }
        let next_spent = rule
            .spent
            .checked_add(amount)
            .ok_or(RouteError::CapExceeded)?;
        if next_spent > rule.cap {
            return Err(RouteError::CapExceeded);
        }

        let self_addr = env.current_contract_address();
        let stable = token::TokenClient::new(&env, &init.stablecoin);
        let bal = stable.balance(&self_addr);
        if bal < amount {
            return Err(RouteError::InvalidAmount);
        }

        rule.spent = next_spent;
        env.storage().persistent().set(&key, &rule);
        bump_persistent(&env, &key);

        let new_accounted = load_accounted(&env)
            .saturating_sub(amount)
            .min(bal - amount);
        env.storage()
            .instance()
            .set(&RouteKey::AccountedBalance, &new_accounted);
        bump_instance(&env);

        stable.transfer(&self_addr, &payee, &amount);

        RoutePaid {
            payee,
            amount,
            total_spent: next_spent,
        }
        .publish(&env);

        Ok(amount)
    }

    /// Configure permissionless auto-repay sweep: sweep_bps of each new USDC inflow goes to loan_id.
    pub fn set_auto_repay(env: Env, loan_id: u64, sweep_bps: u32) -> Result<(), RouteError> {
        let init = load_init(&env)?;
        init.owner.require_auth();
        if sweep_bps > BPS_DENOM as u32 {
            return Err(RouteError::InvalidConfig);
        }
        let cfg = AutoRepayConfig { loan_id, sweep_bps };
        env.storage().instance().set(&RouteKey::AutoRepay, &cfg);
        bump_instance(&env);
        Ok(())
    }

    /// Permissionless sweep: anyone may trigger routing the configured share of newly arrived USDC
    /// directly into `oriel-market::repay` for the configured loan.
    pub fn sweep_repay(env: Env) -> Result<i128, RouteError> {
        let init = load_init(&env)?;
        let cfg: AutoRepayConfig = env
            .storage()
            .instance()
            .get(&RouteKey::AutoRepay)
            .ok_or(RouteError::NothingToSweep)?;
        if cfg.sweep_bps == 0 {
            return Err(RouteError::NothingToSweep);
        }

        let self_addr = env.current_contract_address();
        let stable = token::TokenClient::new(&env, &init.stablecoin);
        let bal = stable.balance(&self_addr);
        let accounted = load_accounted(&env);
        let inflow = bal.saturating_sub(accounted);
        if inflow <= 0 {
            return Err(RouteError::NothingToSweep);
        }

        let raw_sweep = mul_div_floor(&env, inflow, cfg.sweep_bps as i128, BPS_DENOM)?;
        if raw_sweep <= 0 {
            return Err(RouteError::NothingToSweep);
        }

        let market = MarketClient::new(&env, &init.market);
        let debt = market
            .try_loan_debt(&cfg.loan_id)
            .map_err(|_| RouteError::NothingToSweep)?
            .map_err(|_| RouteError::NothingToSweep)?;
        if debt <= 0 {
            return Err(RouteError::NothingToSweep);
        }

        let sweep_amt = raw_sweep.min(debt).min(bal);
        if sweep_amt <= 0 {
            return Err(RouteError::NothingToSweep);
        }

        // Pre-authorize the exact nested token.transfer(self_addr -> market, sweep_amt) inside repay.
        let sub_auth = InvokerContractAuthEntry::Contract(SubContractInvocation {
            context: ContractContext {
                contract: init.stablecoin.clone(),
                fn_name: symbol_short!("transfer"),
                args: (self_addr.clone(), init.market.clone(), sweep_amt).into_val(&env),
            },
            sub_invocations: vec![&env],
        });
        env.authorize_as_current_contract(vec![&env, sub_auth]);

        let rep = market.repay(&cfg.loan_id, &self_addr, &sweep_amt, &RepayMode::Ordinary);

        let new_bal = stable.balance(&self_addr);
        env.storage()
            .instance()
            .set(&RouteKey::AccountedBalance, &new_bal);
        bump_instance(&env);

        AutoRepaySwept {
            loan_id: cfg.loan_id,
            inflow,
            swept: rep.paid,
        }
        .publish(&env);

        Ok(rep.paid)
    }

    pub fn payee_rule(env: Env, payee: Address) -> Option<PayeeRule> {
        env.storage().persistent().get(&RouteKey::Payee(payee))
    }

    pub fn auto_repay_config(env: Env) -> Option<AutoRepayConfig> {
        env.storage().instance().get(&RouteKey::AutoRepay)
    }

    pub fn bump(env: Env, payee: Option<Address>) {
        bump_instance(&env);
        if let Some(p) = payee {
            let key = RouteKey::Payee(p);
            if env.storage().persistent().has(&key) {
                bump_persistent(&env, &key);
            }
        }
    }
}

#[cfg(test)]
mod tests;
