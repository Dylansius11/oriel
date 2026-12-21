#![cfg(test)]

use soroban_sdk::{
    testutils::{Address as _, IssuerFlags, Ledger as _},
    token, vec, Address, BytesN, Env, String,
};

use crate::{
    ActionKind, ActionStatus, GateInit, IssuerGate, IssuerGateClient, IssuerGateError,
    MIN_DELAY_SECS,
};

const ONE: i128 = 10_000_000;

fn setup() -> (
    Env,
    IssuerGateClient<'static>,
    Address,
    Address,
    Address,
    Address,
    Address,
    Address,
) {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.timestamp = 1_750_000_000;
    });

    let admin = Address::generate(&env);
    let c1 = Address::generate(&env);
    let c2 = Address::generate(&env);
    let c3 = Address::generate(&env);
    let holder = Address::generate(&env);

    let sac = env.register_stellar_asset_contract_v2(admin.clone());
    sac.issuer().set_flag(IssuerFlags::RevocableFlag);
    sac.issuer().set_flag(IssuerFlags::ClawbackEnabledFlag);
    let token_id = sac.address();
    let token_admin = token::StellarAssetClient::new(&env, &token_id);
    token_admin.mint(&holder, &(100_000 * ONE));

    let pq_pk = BytesN::from_array(&env, &[0x5Au8; 1312]);
    let gate_id = env.register(
        IssuerGate,
        (GateInit {
            admin: admin.clone(),
            token: token_id.clone(),
            delay_secs: MIN_DELAY_SECS,
            committee: vec![&env, c1.clone(), c2.clone(), c3.clone()],
            pq_public_key: pq_pk,
        },),
    );
    // Transfer SAC admin to the Clawback Clock contract so all freezes & clawbacks go through it.
    token_admin.set_admin(&gate_id);

    let gate = IssuerGateClient::new(&env, &gate_id);
    (env, gate, token_id, holder, c1, c2, c3, admin)
}

#[test]
fn timelock_blocks_early_and_executes_after_24h() {
    let (env, gate, token_id, holder, _c1, _c2, _c3, _admin) = setup();
    let token_client = token::TokenClient::new(&env, &token_id);
    let sac = token::StellarAssetClient::new(&env, &token_id);

    // Empty reason is refused.
    let empty_res = gate.try_propose_action(
        &ActionKind::Freeze,
        &holder,
        &0i128,
        &String::from_str(&env, ""),
    );
    assert_eq!(empty_res, Err(Ok(IssuerGateError::EmptyReason)));

    // Announce a Freeze + a Clawback under the 24h Clawback Clock.
    let freeze_id = gate.propose_action(
        &ActionKind::Freeze,
        &holder,
        &0i128,
        &String::from_str(&env, "Court freeze notice #2026-01"),
    );
    let claw_id = gate.propose_action(
        &ActionKind::Clawback,
        &holder,
        &(25_000 * ONE),
        &String::from_str(&env, "Settlement clawback #2026-02"),
    );

    // Executing before 24h is refused with DelayNotElapsed (#701).
    env.ledger().with_mut(|li| {
        li.timestamp += MIN_DELAY_SECS - 1;
    });
    assert_eq!(
        gate.try_execute_action(&freeze_id),
        Err(Ok(IssuerGateError::DelayNotElapsed))
    );
    assert!(sac.authorized(&holder));

    // At exactly +24h, both execute cleanly on the token SAC.
    env.ledger().with_mut(|li| {
        li.timestamp += 1;
    });
    gate.execute_action(&freeze_id);
    assert!(!sac.authorized(&holder));
    assert_eq!(
        gate.get_action(&freeze_id).unwrap().status,
        ActionStatus::Executed
    );

    gate.execute_action(&claw_id);
    assert_eq!(token_client.balance(&holder), 75_000 * ONE);
    assert_eq!(
        gate.get_action(&claw_id).unwrap().status,
        ActionStatus::Executed
    );
}

#[test]
fn cancel_blocks_execution_and_emergency_enforces_2_of_3_and_reason() {
    let (env, gate, _token_id, holder, c1, c2, _c3, _admin) = setup();
    let outsider = Address::generate(&env);
    let id = gate.propose_action(
        &ActionKind::Freeze,
        &holder,
        &0i128,
        &String::from_str(&env, "Pending compliance check"),
    );

    let dummy_sig = BytesN::from_array(&env, &[0x22u8; 2420]);

    // Empty reason refused (#707).
    assert_eq!(
        gate.try_emergency_execute(
            &id,
            &vec![&env, c1.clone(), c2.clone()],
            &dummy_sig,
            &String::from_str(&env, ""),
        ),
        Err(Ok(IssuerGateError::EmptyReason))
    );

    // Single signer refused (#704).
    assert_eq!(
        gate.try_emergency_execute(
            &id,
            &vec![&env, c1.clone()],
            &dummy_sig,
            &String::from_str(&env, "Sanctions urgent"),
        ),
        Err(Ok(IssuerGateError::InsufficientSigners))
    );

    // Duplicate signer refused (#705).
    assert_eq!(
        gate.try_emergency_execute(
            &id,
            &vec![&env, c1.clone(), c1.clone()],
            &dummy_sig,
            &String::from_str(&env, "Sanctions urgent"),
        ),
        Err(Ok(IssuerGateError::DuplicateSigner))
    );

    // Unknown signer refused (#706).
    assert_eq!(
        gate.try_emergency_execute(
            &id,
            &vec![&env, c1, outsider],
            &dummy_sig,
            &String::from_str(&env, "Sanctions urgent"),
        ),
        Err(Ok(IssuerGateError::UnknownSigner))
    );

    // Admin cancel prevents later execution.
    gate.cancel_action(&id);
    assert_eq!(
        gate.get_action(&id).unwrap().status,
        ActionStatus::Cancelled
    );
    env.ledger().with_mut(|li| {
        li.timestamp += MIN_DELAY_SECS + 10;
    });
    assert_eq!(
        gate.try_execute_action(&id),
        Err(Ok(IssuerGateError::ActionNotPending))
    );
}

#[test]
#[should_panic]
fn emergency_panics_on_invalid_ml_dsa_44_signature() {
    let (env, gate, _token_id, holder, c1, c2, _c3, _admin) = setup();
    let id = gate.propose_action(
        &ActionKind::Freeze,
        &holder,
        &0i128,
        &String::from_str(&env, "Urgent freeze"),
    );
    let bad_sig = BytesN::from_array(&env, &[0x33u8; 2420]);
    gate.emergency_execute(
        &id,
        &vec![&env, c1, c2],
        &bad_sig,
        &String::from_str(&env, "Emergency sanctions order"),
    );
}
