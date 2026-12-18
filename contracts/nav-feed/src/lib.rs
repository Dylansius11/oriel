#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contractmeta, contracttype, xdr::ToXdr,
    Address, BytesN, Env, I256,
};

contractmeta!(key = "ver", val = "0.1.0");

const INSTANCE_LIFETIME_THRESHOLD: u32 = 17_280;
const INSTANCE_BUMP_AMOUNT: u32 = 120_960;
const PERSISTENT_LIFETIME_THRESHOLD: u32 = 17_280;
const PERSISTENT_BUMP_AMOUNT: u32 = 120_960;

const BPS_DENOM: i128 = 10_000;
const MAX_NAV_AMOUNT: i128 = 1_000_000_000_000_000_000; // 10^18

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum NavError {
    NotPublisher = 400,
    StepTooLarge = 401,
    NavMissing = 402,
    InvalidNav = 403,
    NotAdmin = 404,
    InvalidConfig = 405,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavConfig {
    pub publisher: Address,
    pub step_bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavMark {
    pub price: i128,
    pub observed_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavReading {
    pub price: i128,
    pub timestamp: u64,
    pub age: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum NavKey {
    Admin,
    Config(Address),
    Mark(Address),
}

#[contractevent(topics = ["PublisherSet"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PublisherSet {
    #[topic]
    pub asset: Address,
    #[topic]
    pub publisher: Address,
    pub step_bps: u32,
}

#[contractevent(topics = ["NavSet"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavSet {
    #[topic]
    pub asset: Address,
    #[topic]
    pub publisher: Address,
    pub old_price: Option<i128>,
    pub price: i128,
    pub timestamp: u64,
    pub override_step: bool,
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

fn bump_persistent(env: &Env, key: &NavKey) {
    let max_ttl = env.storage().max_ttl();
    let threshold = PERSISTENT_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = PERSISTENT_BUMP_AMOUNT.min(max_ttl);
    env.storage()
        .persistent()
        .extend_ttl(key, threshold, extend_to);
}

#[contract]
pub struct NavFeed;

#[contractimpl]
impl NavFeed {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&NavKey::Admin, &admin);
        bump_instance(&env);
    }

    pub fn set_publisher(
        env: Env,
        admin: Address,
        asset: Address,
        publisher: Address,
        step_bps: u32,
    ) -> Result<(), NavError> {
        let expected: Address = env
            .storage()
            .instance()
            .get(&NavKey::Admin)
            .ok_or(NavError::InvalidConfig)?;
        if admin != expected {
            return Err(NavError::NotAdmin);
        }
        admin.require_auth();

        if step_bps == 0 || step_bps > BPS_DENOM as u32 || !is_contract_address(&env, &asset) {
            return Err(NavError::InvalidConfig);
        }

        let cfg = NavConfig {
            publisher: publisher.clone(),
            step_bps,
        };
        let key = NavKey::Config(asset.clone());
        env.storage().persistent().set(&key, &cfg);
        bump_persistent(&env, &key);
        bump_instance(&env);

        PublisherSet {
            asset,
            publisher,
            step_bps,
        }
        .publish(&env);

        Ok(())
    }

    pub fn set_nav(
        env: Env,
        publisher: Address,
        asset: Address,
        price: i128,
        override_step: bool,
    ) -> Result<NavReading, NavError> {
        let cfg_key = NavKey::Config(asset.clone());
        let cfg: NavConfig = env
            .storage()
            .persistent()
            .get(&cfg_key)
            .ok_or(NavError::NotPublisher)?;

        if publisher != cfg.publisher {
            return Err(NavError::NotPublisher);
        }
        publisher.require_auth();

        if price <= 0 || price > MAX_NAV_AMOUNT {
            return Err(NavError::InvalidNav);
        }

        let now = env.ledger().timestamp();
        let mark_key = NavKey::Mark(asset.clone());
        let prev: Option<NavMark> = env.storage().persistent().get(&mark_key);

        let old_price = match prev {
            Some(ref m) => {
                if now < m.observed_at {
                    return Err(NavError::InvalidNav);
                }
                if !override_step {
                    let diff = price.abs_diff(m.price);
                    let diff_i128 = i128::try_from(diff).map_err(|_| NavError::InvalidNav)?;
                    let lhs = I256::from_i128(&env, diff_i128)
                        .checked_mul(&I256::from_i128(&env, BPS_DENOM))
                        .ok_or(NavError::InvalidNav)?;
                    let rhs = I256::from_i128(&env, m.price)
                        .checked_mul(&I256::from_i128(&env, i128::from(cfg.step_bps)))
                        .ok_or(NavError::InvalidNav)?;
                    if lhs > rhs {
                        return Err(NavError::StepTooLarge);
                    }
                }
                Some(m.price)
            }
            None => None,
        };

        let mark = NavMark {
            price,
            observed_at: now,
        };
        env.storage().persistent().set(&mark_key, &mark);
        bump_persistent(&env, &cfg_key);
        bump_persistent(&env, &mark_key);
        bump_instance(&env);

        NavSet {
            asset,
            publisher,
            old_price,
            price,
            timestamp: now,
            override_step,
        }
        .publish(&env);

        Ok(NavReading {
            price,
            timestamp: now,
            age: 0,
        })
    }

    pub fn get_nav(env: Env, asset: Address) -> Result<NavReading, NavError> {
        let mark: NavMark = env
            .storage()
            .persistent()
            .get(&NavKey::Mark(asset))
            .ok_or(NavError::NavMissing)?;
        let now = env.ledger().timestamp();
        let age = now
            .checked_sub(mark.observed_at)
            .ok_or(NavError::InvalidNav)?;
        Ok(NavReading {
            price: mark.price,
            timestamp: mark.observed_at,
            age,
        })
    }

    pub fn bump(env: Env, asset: Address) {
        bump_instance(&env);
        let cfg_key = NavKey::Config(asset.clone());
        if env.storage().persistent().has(&cfg_key) {
            bump_persistent(&env, &cfg_key);
        }
        let mark_key = NavKey::Mark(asset);
        if env.storage().persistent().has(&mark_key) {
            bump_persistent(&env, &mark_key);
        }
    }
}

#[cfg(test)]
mod tests;
