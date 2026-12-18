use super::*;
use soroban_sdk::{contract, contractimpl, testutils::Address as _, Address, BytesN, Env};

const ALICE_G: &str = "GBUI2ZYTIKYFFGA4QAJ7VHLAK2AZIA6FUVB3YXKGHCKOPJEQOLBKUWBI";
const BOB_G: &str = "GCUTWVWX4QOHXKMVA36CQLEZOOW55YECGT32TF5B5JWCMQG6PYMFZVI5";
const ADMIN_G: &str = "GBYLPYBNWUZAGVX5BJUI6M3SKNJSBWPP7MMJXPTKCWVKLA77WO2WGH6W";

#[contract]
pub struct MockMarket;

#[contractimpl]
impl MockMarket {
    pub fn __constructor(env: Env, factory: Address, stablecoin: Address) {
        env.storage().instance().set(&0u32, &factory);
        env.storage().instance().set(&1u32, &stablecoin);
    }

    pub fn factory(env: Env) -> Address {
        env.storage().instance().get(&0u32).unwrap()
    }

    pub fn stablecoin(env: Env) -> Address {
        env.storage().instance().get(&1u32).unwrap()
    }
}

#[test]
fn deterministic_address_and_market_binding() {
    let env = Env::default();
    env.mock_all_auths();

    let admin = Address::from_str(&env, ADMIN_G);
    let alice = Address::from_str(&env, ALICE_G);
    let bob = Address::from_str(&env, BOB_G);
    let stable = Address::generate(&env);
    let dummy_wasm = BytesN::from_array(&env, &[1u8; 32]);

    let factory_id = env.register(OrielFactory, (admin.clone(), dummy_wasm, stable.clone()));
    let client = OrielFactoryClient::new(&env, &factory_id);

    // Contract address rejected as owner
    let contract_owner = Address::generate(&env);
    assert_eq!(
        client.try_address_of(&contract_owner).unwrap_err().unwrap(),
        FactoryError::InvalidOwner
    );

    // Deterministic address for G-addresses differs across owners
    let alice_pred = client.address_of(&alice);
    let bob_pred = client.address_of(&bob);
    assert_ne!(alice_pred, bob_pred);
    assert!(!client.is_oriel_account(&alice_pred));

    // get_or_deploy before bind_market fails with MarketNotBound (#201)
    assert_eq!(
        client.try_get_or_deploy(&alice).unwrap_err().unwrap(),
        FactoryError::MarketNotBound
    );

    // bind_market checks NotAdmin (#203)
    let wrong_market = env.register(MockMarket, (factory_id.clone(), Address::generate(&env)));
    assert_eq!(
        client
            .try_bind_market(&alice, &wrong_market)
            .unwrap_err()
            .unwrap(),
        FactoryError::NotAdmin
    );

    // bind_market checks InvalidMarket (#204) on mismatched stablecoin
    assert_eq!(
        client
            .try_bind_market(&admin, &wrong_market)
            .unwrap_err()
            .unwrap(),
        FactoryError::InvalidMarket
    );

    // Valid market binds once and requires admin auth; repeat returns AlreadyBound (#202)
    let valid_market = env.register(MockMarket, (factory_id.clone(), stable.clone()));
    client.bind_market(&admin, &valid_market);
    let auths = env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, admin);
    assert_eq!(
        client
            .try_bind_market(&admin, &valid_market)
            .unwrap_err()
            .unwrap(),
        FactoryError::AlreadyBound
    );

    // Verify off-chain salt formula: SHA-256(owner ScVal XDR) matches factory address_of
    let expected_salt: BytesN<32> = env.crypto().sha256(&alice.to_xdr(&env)).into();
    let manual_pred = env
        .deployer()
        .with_address(factory_id.clone(), expected_salt)
        .deployed_address();
    assert_eq!(alice_pred, manual_pred);

    // Bump works both with and without account arg
    client.bump(&None);
    client.bump(&Some(alice_pred));
}
