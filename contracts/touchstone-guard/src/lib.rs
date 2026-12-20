#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contractmeta,
    contracttype, panic_with_error, xdr::ToXdr, Address, Bytes, BytesN, Env, Symbol, I256,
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
pub enum GuardError {
    DepthTooThin = 600,
    OutsideNavBand = 601,
    NavStale = 602,
    SignatureInvalid = 603,
    NotAdmin = 604,
    InvalidConfig = 605,
    PoolNotRegistered = 606,
    InvalidAmount = 607,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavReading {
    pub price: i128,
    pub timestamp: u64,
    pub age: u64,
}

#[contractclient(name = "NavClient")]
pub trait NavInterface {
    fn latest_nav(env: Env, asset: Address) -> NavReading;
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GuardInit {
    pub admin: Address,
    pub nav_feed: Address,
    pub quote_signer: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PoolProfile {
    pub asset: Address,
    pub min_depth_usdc: i128,
    pub max_band_bps: u32,
    pub max_nav_age: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PoolSnapshot {
    pub spot_price: i128,
    pub pool_depth_usdc: i128,
    pub observed_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GuardedPrice {
    pub nav_price: i128,
    pub spot_price: i128,
    pub deviation_bps: u32,
    pub pool_depth_usdc: i128,
    pub verified_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum GuardKey {
    Init,
    Pool(Symbol),
    Snapshot(Symbol),
}

#[contractevent(topics = ["PoolRegistered"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PoolRegistered {
    #[topic]
    pub pool_id: Symbol,
    pub asset: Address,
    pub min_depth_usdc: i128,
    pub max_band_bps: u32,
}

#[contractevent(topics = ["PriceAccepted"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceAccepted {
    #[topic]
    pub pool_id: Symbol,
    pub nav_price: i128,
    pub spot_price: i128,
    pub deviation_bps: u32,
    pub pool_depth_usdc: i128,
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

fn bump_persistent(env: &Env, key: &GuardKey) {
    let max_ttl = env.storage().max_ttl();
    let threshold = PERSISTENT_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = PERSISTENT_BUMP_AMOUNT.min(max_ttl);
    env.storage()
        .persistent()
        .extend_ttl(key, threshold, extend_to);
}

fn load_init(env: &Env) -> Result<GuardInit, GuardError> {
    env.storage()
        .instance()
        .get(&GuardKey::Init)
        .ok_or(GuardError::InvalidConfig)
}

fn load_pool(env: &Env, pool_id: &Symbol) -> Result<PoolProfile, GuardError> {
    env.storage()
        .persistent()
        .get(&GuardKey::Pool(pool_id.clone()))
        .ok_or(GuardError::PoolNotRegistered)
}

fn compute_deviation_bps(env: &Env, nav_price: i128, spot_price: i128) -> Result<u32, GuardError> {
    if nav_price <= 0 || spot_price <= 0 {
        return Err(GuardError::InvalidAmount);
    }
    let diff = if spot_price >= nav_price {
        spot_price - nav_price
    } else {
        nav_price - spot_price
    };
    let prod = I256::from_i128(env, diff)
        .checked_mul(&I256::from_i128(env, BPS_DENOM))
        .ok_or(GuardError::InvalidAmount)?;
    let d = I256::from_i128(env, nav_price);
    let q = prod.checked_div(&d).ok_or(GuardError::InvalidAmount)?;
    let r = prod
        .checked_rem_euclid(&d)
        .ok_or(GuardError::InvalidAmount)?;
    let bps_i256 = if r > I256::from_i128(env, 0) {
        q.checked_add(&I256::from_i128(env, 1))
            .ok_or(GuardError::InvalidAmount)?
    } else {
        q
    };
    let bps = bps_i256.to_i128().ok_or(GuardError::InvalidAmount)?;
    if bps > u32::MAX as i128 {
        return Ok(u32::MAX);
    }
    Ok(bps as u32)
}

fn check_nav_and_band(
    env: &Env,
    init: &GuardInit,
    pool_id: &Symbol,
    profile: &PoolProfile,
    spot_price: i128,
    pool_depth_usdc: i128,
) -> Result<GuardedPrice, GuardError> {
    if !(1..=MAX_AMOUNT).contains(&spot_price) || !(0..=MAX_AMOUNT).contains(&pool_depth_usdc) {
        return Err(GuardError::InvalidAmount);
    }

    let reading = NavClient::new(env, &init.nav_feed)
        .try_latest_nav(&profile.asset)
        .map_err(|_| GuardError::NavStale)?
        .map_err(|_| GuardError::NavStale)?;

    if reading.price <= 0 || reading.age > profile.max_nav_age {
        return Err(GuardError::NavStale);
    }

    if pool_depth_usdc < profile.min_depth_usdc {
        return Err(GuardError::DepthTooThin);
    }

    let deviation_bps = compute_deviation_bps(env, reading.price, spot_price)?;
    if deviation_bps > profile.max_band_bps {
        return Err(GuardError::OutsideNavBand);
    }

    let guarded = GuardedPrice {
        nav_price: reading.price,
        spot_price,
        deviation_bps,
        pool_depth_usdc,
        verified_at: env.ledger().timestamp(),
    };

    PriceAccepted {
        pool_id: pool_id.clone(),
        nav_price: guarded.nav_price,
        spot_price: guarded.spot_price,
        deviation_bps: guarded.deviation_bps,
        pool_depth_usdc: guarded.pool_depth_usdc,
    }
    .publish(env);

    Ok(guarded)
}

#[contract]
pub struct TouchstoneGuard;

#[contractimpl]
impl TouchstoneGuard {
    pub fn __constructor(env: Env, init: GuardInit) {
        if !is_contract_address(&env, &init.nav_feed) || init.quote_signer.to_array() == [0u8; 32] {
            panic_with_error!(&env, GuardError::InvalidConfig);
        }
        env.storage().instance().set(&GuardKey::Init, &init);
        bump_instance(&env);
    }

    pub fn set_quote_signer(env: Env, new_signer: BytesN<32>) -> Result<(), GuardError> {
        let mut init = load_init(&env)?;
        init.admin.require_auth();
        if new_signer.to_array() == [0u8; 32] {
            return Err(GuardError::InvalidConfig);
        }
        init.quote_signer = new_signer;
        env.storage().instance().set(&GuardKey::Init, &init);
        bump_instance(&env);
        Ok(())
    }

    pub fn register_pool(
        env: Env,
        pool_id: Symbol,
        profile: PoolProfile,
    ) -> Result<(), GuardError> {
        let init = load_init(&env)?;
        init.admin.require_auth();
        if !is_contract_address(&env, &profile.asset)
            || profile.min_depth_usdc <= 0
            || profile.min_depth_usdc > MAX_AMOUNT
            || profile.max_band_bps == 0
            || profile.max_band_bps > BPS_DENOM as u32
            || profile.max_nav_age == 0
        {
            return Err(GuardError::InvalidConfig);
        }
        let key = GuardKey::Pool(pool_id.clone());
        env.storage().persistent().set(&key, &profile);
        bump_persistent(&env, &key);
        bump_instance(&env);

        PoolRegistered {
            pool_id,
            asset: profile.asset,
            min_depth_usdc: profile.min_depth_usdc,
            max_band_bps: profile.max_band_bps,
        }
        .publish(&env);
        Ok(())
    }

    /// Record an on-chain pool snapshot (depth + spot) for the two-pool thin-market pattern replay.
    pub fn record_pool_snapshot(
        env: Env,
        pool_id: Symbol,
        spot_price: i128,
        pool_depth_usdc: i128,
    ) -> Result<(), GuardError> {
        let init = load_init(&env)?;
        init.admin.require_auth();
        let _ = load_pool(&env, &pool_id)?;
        if !(1..=MAX_AMOUNT).contains(&spot_price) || !(0..=MAX_AMOUNT).contains(&pool_depth_usdc) {
            return Err(GuardError::InvalidAmount);
        }
        let key = GuardKey::Snapshot(pool_id);
        let snap = PoolSnapshot {
            spot_price,
            pool_depth_usdc,
            observed_at: env.ledger().timestamp(),
        };
        env.storage().persistent().set(&key, &snap);
        bump_persistent(&env, &key);
        bump_instance(&env);
        Ok(())
    }

    /// Verify a recorded pool snapshot against the issuer NAV feed, depth floor, and sanity band.
    pub fn verify_pool_snapshot(env: Env, pool_id: Symbol) -> Result<GuardedPrice, GuardError> {
        let init = load_init(&env)?;
        let profile = load_pool(&env, &pool_id)?;
        let snap: PoolSnapshot = env
            .storage()
            .persistent()
            .get(&GuardKey::Snapshot(pool_id.clone()))
            .ok_or(GuardError::PoolNotRegistered)?;
        check_nav_and_band(
            &env,
            &init,
            &pool_id,
            &profile,
            snap.spot_price,
            snap.pool_depth_usdc,
        )
    }

    /// Canonical domain-separated message bytes for Ed25519 off-chain quote attestations.
    pub fn build_quote_message(
        env: Env,
        pool_id: Symbol,
        asset: Address,
        spot_price: i128,
        pool_depth_usdc: i128,
        quote_ts: u64,
    ) -> Bytes {
        let domain = Symbol::new(&env, "ORIEL_TOUCHSTONE_V0");
        let net_id: BytesN<32> = env.ledger().network_id();
        let self_addr = env.current_contract_address();
        let tuple = (
            domain,
            net_id,
            self_addr,
            pool_id,
            asset,
            spot_price,
            pool_depth_usdc,
            quote_ts,
        );
        tuple.to_xdr(&env)
    }

    /// Verify an Ed25519-signed market quote against NAV freshness, depth floor, and sanity band.
    pub fn check_signed_quote(
        env: Env,
        pool_id: Symbol,
        spot_price: i128,
        pool_depth_usdc: i128,
        quote_ts: u64,
        signer: BytesN<32>,
        signature: BytesN<64>,
    ) -> Result<GuardedPrice, GuardError> {
        let init = load_init(&env)?;
        let profile = load_pool(&env, &pool_id)?;

        if signer != init.quote_signer {
            return Err(GuardError::SignatureInvalid);
        }
        let now = env.ledger().timestamp();
        if quote_ts > now || now.saturating_sub(quote_ts) > profile.max_nav_age {
            return Err(GuardError::NavStale);
        }

        let msg = Self::build_quote_message(
            env.clone(),
            pool_id.clone(),
            profile.asset.clone(),
            spot_price,
            pool_depth_usdc,
            quote_ts,
        );
        env.crypto().ed25519_verify(&signer, &msg, &signature);

        check_nav_and_band(&env, &init, &pool_id, &profile, spot_price, pool_depth_usdc)
    }

    pub fn pool_profile(env: Env, pool_id: Symbol) -> Option<PoolProfile> {
        env.storage().persistent().get(&GuardKey::Pool(pool_id))
    }

    pub fn bump(env: Env, pool_id: Option<Symbol>) {
        bump_instance(&env);
        if let Some(pid) = pool_id {
            let pkey = GuardKey::Pool(pid.clone());
            if env.storage().persistent().has(&pkey) {
                bump_persistent(&env, &pkey);
            }
            let skey = GuardKey::Snapshot(pid);
            if env.storage().persistent().has(&skey) {
                bump_persistent(&env, &skey);
            }
        }
    }
}

#[cfg(test)]
mod tests;
