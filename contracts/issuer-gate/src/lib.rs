#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contractmeta, contracttype,
    panic_with_error, token, xdr::ToXdr, Address, Bytes, BytesN, Env, String, Symbol, Vec,
};

contractmeta!(key = "ver", val = "0.1.0");

pub const MIN_DELAY_SECS: u64 = 86_400; // Mandatory 24-hour Clawback Clock
const MAX_AMOUNT: i128 = 1_000_000_000_000_000_000; // 10^18
const INSTANCE_LIFETIME_THRESHOLD: u32 = 17_280;
const INSTANCE_BUMP_AMOUNT: u32 = 120_960;
const PERSISTENT_LIFETIME_THRESHOLD: u32 = 17_280;
const PERSISTENT_BUMP_AMOUNT: u32 = 120_960;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum IssuerGateError {
    NotAdmin = 700,
    DelayNotElapsed = 701,
    ActionNotFound = 702,
    ActionNotPending = 703,
    InsufficientSigners = 704,
    DuplicateSigner = 705,
    UnknownSigner = 706,
    EmptyReason = 707,
    InvalidConfig = 708,
    EmergencyAuthFailed = 709,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum ActionKind {
    Freeze,
    Unfreeze,
    Clawback,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum ActionStatus {
    Pending,
    Executed,
    EmergencyExecuted,
    Cancelled,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GateInit {
    pub admin: Address,
    pub token: Address,
    pub delay_secs: u64,
    pub committee: Vec<Address>,
    pub pq_public_key: BytesN<1312>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GateAction {
    pub id: u64,
    pub kind: ActionKind,
    pub target: Address,
    pub amount: i128,
    pub reason: String,
    pub proposed_at: u64,
    pub execute_after: u64,
    pub status: ActionStatus,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum GateKey {
    Init,
    NextId,
    Action(u64),
}

#[contractevent(topics = ["ActionProposed"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ActionProposed {
    #[topic]
    pub id: u64,
    pub kind: ActionKind,
    pub target: Address,
    pub amount: i128,
    pub execute_after: u64,
    pub reason: String,
}

#[contractevent(topics = ["ActionExecuted"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ActionExecuted {
    #[topic]
    pub id: u64,
    pub kind: ActionKind,
    pub target: Address,
    pub amount: i128,
}

#[contractevent(topics = ["ActionCancelled"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ActionCancelled {
    #[topic]
    pub id: u64,
}

#[contractevent(topics = ["EmergencyExecuted"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EmergencyExecuted {
    #[topic]
    pub id: u64,
    pub kind: ActionKind,
    pub target: Address,
    pub amount: i128,
    pub reason: String,
    pub signer_count: u32,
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

fn bump_persistent(env: &Env, key: &GateKey) {
    let max_ttl = env.storage().max_ttl();
    let threshold = PERSISTENT_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = PERSISTENT_BUMP_AMOUNT.min(max_ttl);
    env.storage()
        .persistent()
        .extend_ttl(key, threshold, extend_to);
}

fn load_init(env: &Env) -> Result<GateInit, IssuerGateError> {
    env.storage()
        .instance()
        .get(&GateKey::Init)
        .ok_or(IssuerGateError::InvalidConfig)
}

fn load_action(env: &Env, id: u64) -> Result<GateAction, IssuerGateError> {
    env.storage()
        .persistent()
        .get(&GateKey::Action(id))
        .ok_or(IssuerGateError::ActionNotFound)
}

fn is_zero_pq_key(pk: &BytesN<1312>) -> bool {
    let arr = pk.to_array();
    let mut i = 0;
    while i < arr.len() {
        if arr[i] != 0 {
            return false;
        }
        i += 1;
    }
    true
}

fn apply_token_action(env: &Env, token_addr: &Address, action: &GateAction) {
    let sac = token::StellarAssetClient::new(env, token_addr);
    match action.kind {
        ActionKind::Freeze => sac.set_authorized(&action.target, &false),
        ActionKind::Unfreeze => sac.set_authorized(&action.target, &true),
        ActionKind::Clawback => sac.clawback(&action.target, &action.amount),
    }
}

#[contract]
pub struct IssuerGate;

#[contractimpl]
impl IssuerGate {
    pub fn __constructor(env: Env, init: GateInit) {
        if !is_contract_address(&env, &init.token)
            || init.delay_secs < MIN_DELAY_SECS
            || init.committee.len() != 3
            || is_zero_pq_key(&init.pq_public_key)
        {
            panic_with_error!(&env, IssuerGateError::InvalidConfig);
        }
        let s0 = init.committee.get(0).unwrap();
        let s1 = init.committee.get(1).unwrap();
        let s2 = init.committee.get(2).unwrap();
        if s0 == s1 || s0 == s2 || s1 == s2 {
            panic_with_error!(&env, IssuerGateError::InvalidConfig);
        }

        env.storage().instance().set(&GateKey::Init, &init);
        env.storage().instance().set(&GateKey::NextId, &1u64);
        bump_instance(&env);
    }

    /// Announce a Freeze, Unfreeze, or Clawback on-chain and start the mandatory 24h Clawback Clock.
    pub fn propose_action(
        env: Env,
        kind: ActionKind,
        target: Address,
        amount: i128,
        reason: String,
    ) -> Result<u64, IssuerGateError> {
        let init = load_init(&env)?;
        init.admin.require_auth();

        if reason.is_empty() {
            return Err(IssuerGateError::EmptyReason);
        }
        match kind {
            ActionKind::Clawback => {
                if !(1..=MAX_AMOUNT).contains(&amount) {
                    return Err(IssuerGateError::InvalidConfig);
                }
            }
            ActionKind::Freeze | ActionKind::Unfreeze => {
                if amount != 0 {
                    return Err(IssuerGateError::InvalidConfig);
                }
            }
        }

        let id: u64 = env.storage().instance().get(&GateKey::NextId).unwrap_or(1);
        let now = env.ledger().timestamp();
        let execute_after = now
            .checked_add(init.delay_secs)
            .ok_or(IssuerGateError::InvalidConfig)?;

        let action = GateAction {
            id,
            kind,
            target: target.clone(),
            amount,
            reason: reason.clone(),
            proposed_at: now,
            execute_after,
            status: ActionStatus::Pending,
        };

        let key = GateKey::Action(id);
        env.storage().persistent().set(&key, &action);
        bump_persistent(&env, &key);
        env.storage().instance().set(&GateKey::NextId, &(id + 1));
        bump_instance(&env);

        ActionProposed {
            id,
            kind,
            target,
            amount,
            execute_after,
            reason,
        }
        .publish(&env);

        Ok(id)
    }

    /// Execute an announced action once the 24-hour Clawback Clock has elapsed.
    pub fn execute_action(env: Env, id: u64) -> Result<(), IssuerGateError> {
        let init = load_init(&env)?;
        let key = GateKey::Action(id);
        let mut action = load_action(&env, id)?;
        if action.status != ActionStatus::Pending {
            return Err(IssuerGateError::ActionNotPending);
        }
        if env.ledger().timestamp() < action.execute_after {
            return Err(IssuerGateError::DelayNotElapsed);
        }

        apply_token_action(&env, &init.token, &action);

        action.status = ActionStatus::Executed;
        env.storage().persistent().set(&key, &action);
        bump_persistent(&env, &key);
        bump_instance(&env);

        ActionExecuted {
            id,
            kind: action.kind,
            target: action.target,
            amount: action.amount,
        }
        .publish(&env);

        Ok(())
    }

    /// Cancel a pending announced action before execution.
    pub fn cancel_action(env: Env, id: u64) -> Result<(), IssuerGateError> {
        let init = load_init(&env)?;
        init.admin.require_auth();

        let key = GateKey::Action(id);
        let mut action = load_action(&env, id)?;
        if action.status != ActionStatus::Pending {
            return Err(IssuerGateError::ActionNotPending);
        }

        action.status = ActionStatus::Cancelled;
        env.storage().persistent().set(&key, &action);
        bump_persistent(&env, &key);
        bump_instance(&env);

        ActionCancelled { id }.publish(&env);
        Ok(())
    }

    /// Canonical domain-separated message for FIPS 204 ML-DSA-44 emergency bypass verification.
    pub fn build_emergency_message(
        env: Env,
        id: u64,
        reason: String,
    ) -> Result<Bytes, IssuerGateError> {
        let action = load_action(&env, id)?;
        let domain = Symbol::new(&env, "ORIEL_ISSUER_EMERG_V0");
        let net_id: BytesN<32> = env.ledger().network_id();
        let self_addr = env.current_contract_address();
        let tuple = (
            domain,
            net_id,
            self_addr,
            id,
            action.kind,
            action.target,
            action.amount,
            reason,
        );
        Ok(tuple.to_xdr(&env))
    }

    /// Emergency bypass of the 24h Clawback Clock:
    /// requires 2-of-3 committee signatures + FIPS 204 ML-DSA-44 signature + non-empty on-chain reason.
    pub fn emergency_execute(
        env: Env,
        id: u64,
        signers: Vec<Address>,
        pq_signature: BytesN<2420>,
        reason: String,
    ) -> Result<(), IssuerGateError> {
        let init = load_init(&env)?;
        if reason.is_empty() {
            return Err(IssuerGateError::EmptyReason);
        }

        let key = GateKey::Action(id);
        let mut action = load_action(&env, id)?;
        if action.status != ActionStatus::Pending {
            return Err(IssuerGateError::ActionNotPending);
        }

        if signers.len() < 2 {
            return Err(IssuerGateError::InsufficientSigners);
        }

        // Validate committee membership, uniqueness, and Soroban auth for each committee signer.
        let mut seen: Vec<Address> = Vec::new(&env);
        for signer in signers.iter() {
            if !init.committee.contains(&signer) {
                return Err(IssuerGateError::UnknownSigner);
            }
            if seen.contains(&signer) {
                return Err(IssuerGateError::DuplicateSigner);
            }
            signer.require_auth();
            seen.push_back(signer);
        }

        // Verify post-quantum FIPS 204 ML-DSA-44 signature over the exact emergency payload.
        let msg = Self::build_emergency_message(env.clone(), id, reason.clone())?;
        let empty_ctx = Bytes::new(&env);
        env.crypto()
            .ml_dsa_44_verify(&init.pq_public_key, &msg, &pq_signature, &empty_ctx);

        apply_token_action(&env, &init.token, &action);

        action.status = ActionStatus::EmergencyExecuted;
        action.reason = reason.clone();
        env.storage().persistent().set(&key, &action);
        bump_persistent(&env, &key);
        bump_instance(&env);

        EmergencyExecuted {
            id,
            kind: action.kind,
            target: action.target,
            amount: action.amount,
            reason,
            signer_count: seen.len(),
        }
        .publish(&env);

        Ok(())
    }

    pub fn get_action(env: Env, id: u64) -> Option<GateAction> {
        env.storage().persistent().get(&GateKey::Action(id))
    }

    pub fn config(env: Env) -> Result<GateInit, IssuerGateError> {
        load_init(&env)
    }

    pub fn bump(env: Env, action_id: Option<u64>) {
        bump_instance(&env);
        if let Some(id) = action_id {
            let key = GateKey::Action(id);
            if env.storage().persistent().has(&key) {
                bump_persistent(&env, &key);
            }
        }
    }
}

#[cfg(test)]
mod tests;
