#![no_std]

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractevent, contractimpl, contractmeta, contracttype,
    crypto::Hash,
    panic_with_error, symbol_short, token,
    xdr::ToXdr,
    Address, Bytes, BytesN, Env, Vec,
};

contractmeta!(key = "ver", val = "0.1.0");

const INSTANCE_LIFETIME_THRESHOLD: u32 = 17_280;
const INSTANCE_BUMP_AMOUNT: u32 = 120_960;
const PERSISTENT_LIFETIME_THRESHOLD: u32 = 17_280;
const PERSISTENT_BUMP_AMOUNT: u32 = 120_960;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum AccountError {
    LienActive = 100,
    AccountLocked = 101,
    ApprovalDisabled = 102,
    NotMarket = 103,
    LienExceedsBalance = 104,
    UnknownDelegate = 105,
    NoDelegates = 106,
    InvalidLien = 107,
    InvalidAmount = 108,
    RescueNotAllowed = 109,
    HelperScopeViolation = 110,
    StrategyNotAllowed = 111,
    CapExceeded = 112,
    GuardianRefused = 113,
    QueueNotReady = 114,
    ProtectedBalance = 115,
    UnsupportedContext = 116,
    CollateralFrozen = 117,
    InvalidAccountConfig = 118,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AccountInit {
    pub owner: Address,
    pub market: Address,
    pub stablecoin: Address,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Lien {
    pub loan_id: u64,
    pub pledged: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PasskeyAssertion {
    pub authenticator_data: Bytes,
    pub client_data_json: Bytes,
    pub signature: BytesN<64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum AccountAuth {
    Delegated,
    Passkey(PasskeyAssertion),
    Helper,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum AccountKey {
    Init,
    LienCount,
    Lien(Address),
}

#[contractevent(topics = ["LienRegistered"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LienRegistered {
    #[topic]
    pub asset: Address,
    #[topic]
    pub loan_id: u64,
    pub amount: i128,
    pub total_pledged: i128,
}

#[contractevent(topics = ["LienReleased"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LienReleased {
    #[topic]
    pub asset: Address,
    #[topic]
    pub loan_id: u64,
    pub amount: i128,
    pub residual: i128,
}

#[contractevent(topics = ["LienForeclosed"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LienForeclosed {
    #[topic]
    pub asset: Address,
    #[topic]
    pub loan_id: u64,
    pub liquidator: Address,
    pub sold: i128,
    pub cleared_pledge: i128,
}

fn is_account_address(env: &Env, addr: &Address) -> bool {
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

fn bump_persistent(env: &Env, key: &AccountKey) {
    let max_ttl = env.storage().max_ttl();
    let threshold = PERSISTENT_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = PERSISTENT_BUMP_AMOUNT.min(max_ttl);
    env.storage()
        .persistent()
        .extend_ttl(key, threshold, extend_to);
}

fn load_init(env: &Env) -> Result<AccountInit, AccountError> {
    env.storage()
        .instance()
        .get(&AccountKey::Init)
        .ok_or(AccountError::InvalidAccountConfig)
}

fn load_lien_count(env: &Env) -> u32 {
    env.storage()
        .instance()
        .get(&AccountKey::LienCount)
        .unwrap_or(0)
}

#[contract]
pub struct OrielAccount;

#[contractimpl]
impl OrielAccount {
    pub fn __constructor(env: Env, owner: Address, market: Address, stablecoin: Address) {
        if !is_account_address(&env, &owner)
            || !is_contract_address(&env, &market)
            || !is_contract_address(&env, &stablecoin)
            || market == stablecoin
        {
            panic_with_error!(&env, AccountError::InvalidAccountConfig);
        }
        let init = AccountInit {
            owner,
            market,
            stablecoin,
        };
        env.storage().instance().set(&AccountKey::Init, &init);
        env.storage().instance().set(&AccountKey::LienCount, &0u32);
        bump_instance(&env);
    }

    pub fn register_lien(
        env: Env,
        market: Address,
        asset: Address,
        loan_id: u64,
        amount: i128,
    ) -> Result<Lien, AccountError> {
        let init = load_init(&env)?;
        if market != init.market {
            return Err(AccountError::NotMarket);
        }
        market.require_auth();

        if loan_id == 0 {
            return Err(AccountError::InvalidLien);
        }
        if amount <= 0 {
            return Err(AccountError::InvalidAmount);
        }
        if !is_contract_address(&env, &asset) || asset == init.stablecoin {
            return Err(AccountError::InvalidAccountConfig);
        }

        let key = AccountKey::Lien(asset.clone());
        let existing: Option<Lien> = env.storage().persistent().get(&key);
        let (old_pledged, is_new) = match existing {
            Some(l) => {
                if l.loan_id != loan_id {
                    return Err(AccountError::InvalidLien);
                }
                (l.pledged, false)
            }
            None => (0i128, true),
        };

        let new_pledged = old_pledged
            .checked_add(amount)
            .ok_or(AccountError::InvalidAmount)?;

        let self_addr = env.current_contract_address();
        let bal = token::TokenClient::new(&env, &asset).balance(&self_addr);
        if bal < new_pledged {
            return Err(AccountError::LienExceedsBalance);
        }

        let updated = Lien {
            loan_id,
            pledged: new_pledged,
        };
        env.storage().persistent().set(&key, &updated);
        bump_persistent(&env, &key);

        if is_new {
            let count = load_lien_count(&env)
                .checked_add(1)
                .ok_or(AccountError::InvalidLien)?;
            env.storage().instance().set(&AccountKey::LienCount, &count);
        }
        bump_instance(&env);

        LienRegistered {
            asset,
            loan_id,
            amount,
            total_pledged: new_pledged,
        }
        .publish(&env);

        Ok(updated)
    }

    pub fn release_lien(
        env: Env,
        market: Address,
        asset: Address,
        loan_id: u64,
        amount: i128,
    ) -> Result<i128, AccountError> {
        let init = load_init(&env)?;
        if market != init.market {
            return Err(AccountError::NotMarket);
        }
        market.require_auth();

        if amount <= 0 {
            return Err(AccountError::InvalidAmount);
        }

        let key = AccountKey::Lien(asset.clone());
        let existing: Lien = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(AccountError::InvalidLien)?;

        if existing.loan_id != loan_id || amount > existing.pledged {
            return Err(AccountError::InvalidLien);
        }

        let residual = existing
            .pledged
            .checked_sub(amount)
            .ok_or(AccountError::InvalidLien)?;
        if residual == 0 {
            env.storage().persistent().remove(&key);
            let count = load_lien_count(&env).saturating_sub(1);
            env.storage().instance().set(&AccountKey::LienCount, &count);
        } else {
            let updated = Lien {
                loan_id,
                pledged: residual,
            };
            env.storage().persistent().set(&key, &updated);
            bump_persistent(&env, &key);
        }
        bump_instance(&env);

        LienReleased {
            asset,
            loan_id,
            amount,
            residual,
        }
        .publish(&env);

        Ok(residual)
    }

    pub fn release_to_liquidator(
        env: Env,
        market: Address,
        asset: Address,
        loan_id: u64,
        amount: i128,
        liquidator: Address,
    ) -> Result<i128, AccountError> {
        let init = load_init(&env)?;
        if market != init.market {
            return Err(AccountError::NotMarket);
        }
        market.require_auth();

        if amount < 0 {
            return Err(AccountError::InvalidAmount);
        }

        let key = AccountKey::Lien(asset.clone());
        let existing: Lien = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(AccountError::InvalidLien)?;

        if existing.loan_id != loan_id {
            return Err(AccountError::InvalidLien);
        }

        let self_addr = env.current_contract_address();
        let sac = token::StellarAssetClient::new(&env, &asset);
        let bal = sac.balance(&self_addr);
        let effective = if existing.pledged < bal {
            existing.pledged
        } else {
            bal
        };

        if amount > effective {
            return Err(AccountError::LienExceedsBalance);
        }

        if amount > 0 {
            let acct_auth = matches!(sac.try_authorized(&self_addr), Ok(Ok(true)));
            let liq_auth = matches!(sac.try_authorized(&liquidator), Ok(Ok(true)));
            if !acct_auth || !liq_auth {
                return Err(AccountError::CollateralFrozen);
            }
            sac.transfer(&self_addr, &liquidator, &amount);
        }

        let cleared_pledge = existing.pledged;
        env.storage().persistent().remove(&key);
        let count = load_lien_count(&env).saturating_sub(1);
        env.storage().instance().set(&AccountKey::LienCount, &count);
        bump_instance(&env);

        LienForeclosed {
            asset,
            loan_id,
            liquidator,
            sold: amount,
            cleared_pledge,
        }
        .publish(&env);

        Ok(amount)
    }

    pub fn liens(env: Env, asset: Address) -> Option<Lien> {
        env.storage().persistent().get(&AccountKey::Lien(asset))
    }

    pub fn owner(env: Env) -> Address {
        load_init(&env)
            .unwrap_or_else(|e| panic_with_error!(&env, e))
            .owner
    }

    pub fn market(env: Env) -> Address {
        load_init(&env)
            .unwrap_or_else(|e| panic_with_error!(&env, e))
            .market
    }

    pub fn bump(env: Env, asset: Address, _strategy: Option<Address>, _queue_id: Option<u64>) {
        bump_instance(&env);
        let key = AccountKey::Lien(asset);
        if env.storage().persistent().has(&key) {
            bump_persistent(&env, &key);
        }
    }
}

pub(crate) fn enforce_auth_contexts(
    env: &Env,
    init: &AccountInit,
    auth_contexts: &Vec<Context>,
) -> Result<(), AccountError> {
    let lien_count = load_lien_count(env);
    let self_addr = env.current_contract_address();

    for ctx in auth_contexts.iter() {
        match ctx {
            Context::Contract(c) => {
                if env
                    .storage()
                    .persistent()
                    .has(&AccountKey::Lien(c.contract.clone()))
                {
                    return Err(AccountError::LienActive);
                }
                if c.contract == self_addr && lien_count > 0 {
                    return Err(AccountError::AccountLocked);
                }
                if c.fn_name == symbol_short!("approve") && c.contract != init.stablecoin {
                    return Err(AccountError::ApprovalDisabled);
                }
            }
            Context::CreateContractHostFn(_) | Context::CreateContractWithCtorHostFn(_) => {
                return Err(AccountError::UnsupportedContext);
            }
        }
    }
    Ok(())
}

#[contractimpl]
impl CustomAccountInterface for OrielAccount {
    type Signature = AccountAuth;
    type Error = AccountError;

    fn __check_auth(
        env: Env,
        _signature_payload: Hash<32>,
        signatures: AccountAuth,
        auth_contexts: Vec<Context>,
    ) -> Result<(), AccountError> {
        let init = load_init(&env)?;

        match signatures {
            AccountAuth::Delegated => {
                let delegates = env.custom_account().get_delegated_signers();
                if delegates.is_empty() {
                    return Err(AccountError::NoDelegates);
                }
                if delegates.len() != 1 {
                    return Err(AccountError::UnknownDelegate);
                }
                let delegate = delegates.get(0).ok_or(AccountError::NoDelegates)?;
                if delegate != init.owner {
                    return Err(AccountError::UnknownDelegate);
                }
                env.custom_account().delegate_auth(&delegate);
            }
            AccountAuth::Helper => {
                return Err(AccountError::UnknownDelegate);
            }
            AccountAuth::Passkey(_) => {
                return Err(AccountError::UnsupportedContext);
            }
        }

        enforce_auth_contexts(&env, &init, &auth_contexts)?;

        // Optional compile-time spike probe (S2): verify whether a cross-contract read
        // inside __check_auth succeeds under Soroban Protocol 30 without conflating it
        // with the static lien guard above.
        #[cfg(feature = "spike-read-probe")]
        {
            let self_addr = env.current_contract_address();
            let _bal = token::TokenClient::new(&env, &init.stablecoin).balance(&self_addr);
        }

        Ok(())
    }
}

#[cfg(test)]
mod tests;
