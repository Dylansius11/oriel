#![no_std]

pub mod auth;
pub mod events;
pub mod owner_call;
pub mod storage;
pub mod tier1;
pub mod types;

use crate::auth::{enforce_helper_contexts, enforce_owner_contexts, verify_passkey};
use crate::events::{LienForeclosed, LienRegistered, LienReleased};
use crate::storage::{
    bump_instance, bump_persistent, is_account_address, is_contract_address, load_init,
    load_lien_count, load_queue, load_rescue_policy, load_strategy,
};
use crate::types::{
    AccountAuth, AccountError, AccountInit, AccountKey, GuardianConfig, Lien, OwnerCall,
    PasskeyConfig, QueuedPayment, RescuePolicy, StrategyRecord,
};
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contractimpl, contractmeta,
    crypto::Hash,
    panic_with_error, token, Address, BytesN, Env, Val, Vec,
};

contractmeta!(key = "ver", val = "0.3.0");

pub(crate) fn register_lien_inner(
    env: &Env,
    init: &AccountInit,
    asset: Address,
    loan_id: u64,
    amount: i128,
) -> Result<Lien, AccountError> {
    if loan_id == 0 {
        return Err(AccountError::InvalidLien);
    }
    if amount <= 0 {
        return Err(AccountError::InvalidAmount);
    }
    if !is_contract_address(env, &asset) || asset == init.stablecoin {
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
    let bal = token::TokenClient::new(env, &asset).balance(&self_addr);
    if bal < new_pledged {
        return Err(AccountError::LienExceedsBalance);
    }

    let updated = Lien {
        loan_id,
        pledged: new_pledged,
    };
    env.storage().persistent().set(&key, &updated);
    bump_persistent(env, &key);

    if is_new {
        let count = load_lien_count(env)
            .checked_add(1)
            .ok_or(AccountError::InvalidLien)?;
        env.storage().instance().set(&AccountKey::LienCount, &count);
    }
    bump_instance(env);

    LienRegistered {
        asset,
        loan_id,
        amount,
        total_pledged: new_pledged,
    }
    .publish(env);

    Ok(updated)
}

pub(crate) fn release_lien_inner(
    env: &Env,
    asset: Address,
    loan_id: u64,
    amount: i128,
) -> Result<i128, AccountError> {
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
        let count = load_lien_count(env).saturating_sub(1);
        env.storage().instance().set(&AccountKey::LienCount, &count);
    } else {
        let updated = Lien {
            loan_id,
            pledged: residual,
        };
        env.storage().persistent().set(&key, &updated);
        bump_persistent(env, &key);
    }
    bump_instance(env);

    LienReleased {
        asset,
        loan_id,
        amount,
        residual,
    }
    .publish(env);

    Ok(residual)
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
        register_lien_inner(&env, &init, asset, loan_id, amount)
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
        release_lien_inner(&env, asset, loan_id, amount)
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

    // ---- Owner entry point (D-15 Plan B: ordinary signTransaction from any wallet) ----

    pub fn owner_call(env: Env, call: OwnerCall) -> Result<Val, AccountError> {
        owner_call::execute_owner_call(&env, call)
    }

    // ---- Tier 1 extensions (F11, F12, F13, F14, F16) ----

    pub fn set_autopilot_policy(env: Env, policy: RescuePolicy) -> Result<(), AccountError> {
        tier1::set_autopilot_policy(&env, policy)
    }

    pub fn autopilot_status(env: Env) -> Option<RescuePolicy> {
        load_rescue_policy(&env)
    }

    pub fn consume_rescue(env: Env, market: Address, amount: i128) -> Result<i128, AccountError> {
        tier1::consume_rescue(&env, market, amount)
    }

    pub fn set_strategy_cap(
        env: Env,
        strategy: Address,
        cap: i128,
        total_cap: i128,
    ) -> Result<(), AccountError> {
        tier1::set_strategy_cap(&env, strategy, cap, total_cap)
    }

    pub fn strategy_record(env: Env, strategy: Address) -> Option<StrategyRecord> {
        load_strategy(&env, &strategy)
    }

    pub fn reserve_strategy(env: Env, strategy: Address, amount: i128) -> Result<(), AccountError> {
        tier1::reserve_strategy(&env, strategy, amount)
    }

    pub fn clear_strategy(env: Env, strategy: Address) -> Result<(), AccountError> {
        tier1::clear_strategy(&env, strategy)
    }

    pub fn withdraw_free(env: Env, asset: Address, amount: i128) -> Result<i128, AccountError> {
        tier1::withdraw_free(&env, asset, amount)
    }

    pub fn set_passkey(env: Env, config: Option<PasskeyConfig>) -> Result<(), AccountError> {
        tier1::set_passkey(&env, config)
    }

    pub fn set_guardian(env: Env, config: Option<GuardianConfig>) -> Result<(), AccountError> {
        tier1::set_guardian(&env, config)
    }

    pub fn queue_payment(env: Env, recipient: Address, amount: i128) -> Result<u64, AccountError> {
        tier1::queue_payment(&env, recipient, amount)
    }

    pub fn queued_payment(env: Env, id: u64) -> Option<QueuedPayment> {
        load_queue(&env, id)
    }

    pub fn cancel_payment(env: Env, id: u64, signature: BytesN<2420>) -> Result<(), AccountError> {
        tier1::cancel_payment(&env, id, signature)
    }

    pub fn execute_payment(env: Env, id: u64) -> Result<i128, AccountError> {
        tier1::execute_payment(&env, id)
    }

    pub fn send_stable(env: Env, recipient: Address, amount: i128) -> Result<i128, AccountError> {
        tier1::send_stable(&env, recipient, amount)
    }

    // ---- Views & TTL ----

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

    pub fn bump(env: Env, asset: Address, strategy: Option<Address>, queue_id: Option<u64>) {
        bump_instance(&env);
        let lien_key = AccountKey::Lien(asset);
        if env.storage().persistent().has(&lien_key) {
            bump_persistent(&env, &lien_key);
        }
        if let Some(strat) = strategy {
            let sk = AccountKey::Strategy(strat);
            if env.storage().persistent().has(&sk) {
                bump_persistent(&env, &sk);
            }
        }
        if let Some(qid) = queue_id {
            let qk = AccountKey::Queue(qid);
            if env.storage().persistent().has(&qk) {
                bump_persistent(&env, &qk);
            }
        }
    }
}

#[contractimpl]
impl CustomAccountInterface for OrielAccount {
    type Signature = AccountAuth;
    type Error = AccountError;

    fn __check_auth(
        env: Env,
        signature_payload: Hash<32>,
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
                enforce_owner_contexts(&env, &init, &auth_contexts)?;
            }
            AccountAuth::Passkey(assertion) => {
                verify_passkey(&env, &signature_payload, &assertion)?;
                enforce_owner_contexts(&env, &init, &auth_contexts)?;
            }
            AccountAuth::Helper => {
                let policy = load_rescue_policy(&env).ok_or(AccountError::RescueNotAllowed)?;
                if !policy.enabled {
                    return Err(AccountError::RescueNotAllowed);
                }
                let delegates = env.custom_account().get_delegated_signers();
                if delegates.is_empty() {
                    return Err(AccountError::NoDelegates);
                }
                if delegates.len() != 1 {
                    return Err(AccountError::UnknownDelegate);
                }
                let delegate = delegates.get(0).ok_or(AccountError::NoDelegates)?;
                if delegate != policy.helper {
                    return Err(AccountError::UnknownDelegate);
                }
                env.custom_account().delegate_auth(&delegate);
                enforce_helper_contexts(&env, &init, &policy, &auth_contexts)?;
            }
        }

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
