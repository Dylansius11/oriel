use crate::types::{
    AccountError, AccountInit, AccountKey, GuardianConfig, PasskeyConfig, QueuedPayment,
    RescuePolicy, StrategyRecord,
};
use soroban_sdk::{xdr::ToXdr, Address, BytesN, Env};

const INSTANCE_LIFETIME_THRESHOLD: u32 = 17_280;
const INSTANCE_BUMP_AMOUNT: u32 = 120_960;
const PERSISTENT_LIFETIME_THRESHOLD: u32 = 17_280;
const PERSISTENT_BUMP_AMOUNT: u32 = 120_960;

pub fn is_account_address(env: &Env, addr: &Address) -> bool {
    let xdr = addr.to_xdr(env);
    if xdr.len() != 44 {
        return false;
    }
    let header: BytesN<12> = match xdr.slice(0..12).try_into() {
        Ok(h) => h,
        Err(_) => return false,
    };
    header.to_array() == [0, 0, 0, 18, 0, 0, 0, 0, 0, 0, 0, 0]
}

pub fn is_contract_address(env: &Env, addr: &Address) -> bool {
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

pub fn bump_instance(env: &Env) {
    let max_ttl = env.storage().max_ttl();
    let threshold = INSTANCE_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = INSTANCE_BUMP_AMOUNT.min(max_ttl);
    env.storage().instance().extend_ttl(threshold, extend_to);
}

pub fn bump_persistent(env: &Env, key: &AccountKey) {
    let max_ttl = env.storage().max_ttl();
    let threshold = PERSISTENT_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = PERSISTENT_BUMP_AMOUNT.min(max_ttl);
    env.storage()
        .persistent()
        .extend_ttl(key, threshold, extend_to);
}

pub fn load_init(env: &Env) -> Result<AccountInit, AccountError> {
    env.storage()
        .instance()
        .get(&AccountKey::Init)
        .ok_or(AccountError::InvalidAccountConfig)
}

pub fn load_lien_count(env: &Env) -> u32 {
    env.storage()
        .instance()
        .get(&AccountKey::LienCount)
        .unwrap_or(0)
}

pub fn load_rescue_policy(env: &Env) -> Option<RescuePolicy> {
    env.storage().instance().get(&AccountKey::RescuePolicy)
}

pub fn load_passkey(env: &Env) -> Option<PasskeyConfig> {
    env.storage().instance().get(&AccountKey::Passkey)
}

pub fn load_guardian(env: &Env) -> Option<GuardianConfig> {
    env.storage().instance().get(&AccountKey::Guardian)
}

pub fn load_strategy(env: &Env, strategy: &Address) -> Option<StrategyRecord> {
    env.storage()
        .persistent()
        .get(&AccountKey::Strategy(strategy.clone()))
}

pub fn load_total_strategy_cap(env: &Env) -> i128 {
    env.storage()
        .instance()
        .get(&AccountKey::TotalStrategyCap)
        .unwrap_or(0)
}

pub fn load_total_strategy_alloc(env: &Env) -> i128 {
    env.storage()
        .instance()
        .get(&AccountKey::TotalStrategyAlloc)
        .unwrap_or(0)
}

pub fn load_queued_total(env: &Env) -> i128 {
    env.storage()
        .instance()
        .get(&AccountKey::QueuedTotal)
        .unwrap_or(0)
}

pub fn load_queue(env: &Env, id: u64) -> Option<QueuedPayment> {
    env.storage().persistent().get(&AccountKey::Queue(id))
}

pub fn protected_floor(env: &Env) -> Result<i128, AccountError> {
    let buffer = load_rescue_policy(env)
        .filter(|p| p.enabled)
        .map(|p| p.buffer)
        .unwrap_or(0);
    let queued = load_queued_total(env);
    buffer
        .checked_add(queued)
        .ok_or(AccountError::InvalidAmount)
}
