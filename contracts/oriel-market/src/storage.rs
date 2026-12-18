use crate::types::{
    AssetConfig, Loan, MarketError, MarketInit, MarketKey, NavFeedClient, NavReading, Params, Pool,
    MAX_AMOUNT,
};
use soroban_sdk::{token, xdr::ToXdr, Address, BytesN, Env};

const INSTANCE_LIFETIME_THRESHOLD: u32 = 17_280;
const INSTANCE_BUMP_AMOUNT: u32 = 120_960;
const PERSISTENT_LIFETIME_THRESHOLD: u32 = 17_280;
const PERSISTENT_BUMP_AMOUNT: u32 = 120_960;

pub fn is_contract_address(env: &Env, addr: &Address) -> bool {
    let xdr = addr.to_xdr(env);
    if xdr.len() != 40 {
        return false;
    }
    let Ok(header): Result<BytesN<8>, _> = xdr.slice(0..8).try_into() else {
        return false;
    };
    header.to_array() == [0, 0, 0, 18, 0, 0, 0, 1]
}

pub fn is_valid_address(env: &Env, addr: &Address) -> bool {
    let xdr = addr.to_xdr(env);
    if xdr.len() == 44 {
        let Ok(header): Result<BytesN<12>, _> = xdr.slice(0..12).try_into() else {
            return false;
        };
        return header.to_array() == [0, 0, 0, 18, 0, 0, 0, 0, 0, 0, 0, 0];
    }
    is_contract_address(env, addr)
}

pub fn bump_instance(env: &Env) {
    let max_ttl = env.storage().max_ttl();
    let threshold = INSTANCE_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = INSTANCE_BUMP_AMOUNT.min(max_ttl);
    env.storage().instance().extend_ttl(threshold, extend_to);
}

pub fn bump_persistent(env: &Env, key: &MarketKey) {
    let max_ttl = env.storage().max_ttl();
    let threshold = PERSISTENT_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = PERSISTENT_BUMP_AMOUNT.min(max_ttl);
    env.storage()
        .persistent()
        .extend_ttl(key, threshold, extend_to);
}

pub fn load_init(env: &Env) -> Result<MarketInit, MarketError> {
    env.storage()
        .instance()
        .get(&MarketKey::Init)
        .ok_or(MarketError::InvalidConfig)
}

pub fn load_params(env: &Env) -> Result<Params, MarketError> {
    env.storage()
        .instance()
        .get(&MarketKey::Params)
        .ok_or(MarketError::InvalidConfig)
}

pub fn load_pool(env: &Env) -> Result<Pool, MarketError> {
    env.storage()
        .instance()
        .get(&MarketKey::Pool)
        .ok_or(MarketError::InvalidConfig)
}

pub fn load_open_count(env: &Env) -> u32 {
    env.storage()
        .instance()
        .get(&MarketKey::OpenCount)
        .unwrap_or(0)
}

pub fn save_pool(env: &Env, pool: &Pool) {
    env.storage().instance().set(&MarketKey::Pool, pool);
    bump_instance(env);
}

pub fn load_live_loan(env: &Env, loan_id: u64) -> Result<Loan, MarketError> {
    let loan: Loan = env
        .storage()
        .persistent()
        .get(&MarketKey::Loan(loan_id))
        .ok_or(MarketError::LoanNotFound)?;
    if loan.closed_at.is_some() {
        return Err(MarketError::LoanClosed);
    }
    Ok(loan)
}

pub fn load_asset_config(env: &Env, asset: &Address) -> Result<AssetConfig, MarketError> {
    env.storage()
        .persistent()
        .get(&MarketKey::Asset(asset.clone()))
        .ok_or(MarketError::UnknownIssuer)
}

pub fn read_fresh_nav(env: &Env, cfg: &AssetConfig) -> Result<NavReading, MarketError> {
    let feed = NavFeedClient::new(env, &cfg.nav_feed);
    let Ok(Ok(reading)) = feed.try_get_nav(&cfg.token) else {
        return Err(MarketError::NavStale);
    };
    if !(1..=MAX_AMOUNT).contains(&reading.price) || reading.age > cfg.max_age_secs {
        return Err(MarketError::NavStale);
    }
    Ok(reading)
}

pub fn is_sac_authorized(env: &Env, asset: &Address, holder: &Address) -> bool {
    let sac = token::StellarAssetClient::new(env, asset);
    matches!(sac.try_authorized(holder), Ok(Ok(true)))
}
