use super::*;
use soroban_sdk::{
    contract, contracterror, contractimpl,
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    Address, Env,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum MockAcctErr {
    StrategyNotAllowed = 111,
    CapExceeded = 112,
}

#[contract]
pub struct MockFactory;

#[contractimpl]
impl MockFactory {
    pub fn set_member(env: Env, account: Address, member: bool) {
        env.storage().persistent().set(&account, &member);
    }

    pub fn is_oriel_account(env: Env, account: Address) -> bool {
        env.storage().persistent().get(&account).unwrap_or(false)
    }
}

#[contract]
pub struct MockMarket;

#[contractimpl]
impl MockMarket {
    pub fn __constructor(env: Env, factory: Address) {
        env.storage().instance().set(&0u32, &factory);
    }

    pub fn factory(env: Env) -> Address {
        env.storage().instance().get(&0u32).unwrap()
    }

    pub fn set_strategy(env: Env, strategy: Address, allowed: bool) {
        env.storage().persistent().set(&strategy, &allowed);
    }

    pub fn strategy_allowed(env: Env, strategy: Address) -> bool {
        env.storage().persistent().get(&strategy).unwrap_or(false)
    }
}

#[contract]
pub struct MockAccount;

#[contractimpl]
impl MockAccount {
    pub fn set_cap(env: Env, strategy: Address, cap: i128) {
        env.storage().persistent().set(&strategy, &(cap, 0i128));
    }

    pub fn allocated(env: Env, strategy: Address) -> i128 {
        env.storage()
            .persistent()
            .get::<Address, (i128, i128)>(&strategy)
            .map(|(_, a)| a)
            .unwrap_or(0)
    }

    pub fn reserve_strategy(env: Env, strategy: Address, amount: i128) -> Result<(), MockAcctErr> {
        strategy.require_auth();
        let (cap, alloc): (i128, i128) = env
            .storage()
            .persistent()
            .get(&strategy)
            .ok_or(MockAcctErr::StrategyNotAllowed)?;
        if alloc + amount > cap {
            return Err(MockAcctErr::CapExceeded);
        }
        env.storage()
            .persistent()
            .set(&strategy, &(cap, alloc + amount));
        Ok(())
    }

    pub fn clear_strategy(env: Env, strategy: Address) -> Result<(), MockAcctErr> {
        strategy.require_auth();
        let (cap, _): (i128, i128) = env
            .storage()
            .persistent()
            .get(&strategy)
            .ok_or(MockAcctErr::StrategyNotAllowed)?;
        env.storage().persistent().set(&strategy, &(cap, 0i128));
        Ok(())
    }
}

#[test]
fn safe_strategy_deposit_yield_cap_and_delisted_exit() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000_000);

    let issuer = Address::generate(&env);
    let stable_reg = env.register_stellar_asset_contract_v2(issuer);
    let stable = stable_reg.address();
    let stable_sac = StellarAssetClient::new(&env, &stable);
    let stable_tok = TokenClient::new(&env, &stable);

    let factory_id = env.register(MockFactory, ());
    let market_id = env.register(MockMarket, (factory_id.clone(),));
    let account_id = env.register(MockAccount, ());
    let outsider = Address::generate(&env);

    MockFactoryClient::new(&env, &factory_id).set_member(&account_id, &true);

    // 500 bps (5% APR) simulated yield stand-in
    let strat_id = env.register(
        SafeStrategy,
        (StrategyInit {
            market: market_id.clone(),
            stablecoin: stable.clone(),
            fixed_bps: 500,
            simulated: true,
        },),
    );
    let strat = SafeStrategyClient::new(&env, &strat_id);
    let acct = MockAccountClient::new(&env, &account_id);
    let mkt = MockMarketClient::new(&env, &market_id);

    assert_eq!(strat.risk_label(), symbol_short!("Safe"));
    let hint = strat.yield_hint();
    assert_eq!(hint.annual_bps, 500);
    assert!(hint.simulated);

    stable_sac.mint(&account_id, &200_000_0000000);
    // Prefund 10,000 USDC subsidy into strategy vault
    stable_sac.mint(&strat_id, &10_000_0000000);

    // Unlisted strategy rejected (#500)
    assert_eq!(
        strat
            .try_deposit(&account_id, &50_000_0000000)
            .unwrap_err()
            .unwrap(),
        StrategyError::StrategyNotAllowed
    );

    mkt.set_strategy(&strat_id, &true);
    acct.set_cap(&strat_id, &100_000_0000000);

    // Non-Oriel account rejected (#500)
    assert_eq!(
        strat
            .try_deposit(&outsider, &10_000_0000000)
            .unwrap_err()
            .unwrap(),
        StrategyError::StrategyNotAllowed
    );

    // Over-cap deposit maps account #112 -> StrategyError::CapExceeded (#501)
    assert_eq!(
        strat
            .try_deposit(&account_id, &120_000_0000000)
            .unwrap_err()
            .unwrap(),
        StrategyError::CapExceeded
    );

    // Valid deposit within cap + verify account auth
    let minted = strat.deposit(&account_id, &100_000_0000000);
    assert_eq!(minted, 100_000_0000000);
    assert_eq!(env.auths()[0].0, account_id);
    assert_eq!(acct.allocated(&strat_id), 100_000_0000000);
    assert_eq!(strat.value(&account_id), 100_000_0000000);

    // Advance 1 full year -> 5% yield = 5,000 USDC credited from subsidy
    env.ledger().set_timestamp(1_000_000 + 31_536_000);
    assert_eq!(strat.value(&account_id), 105_000_0000000);

    // Delist strategy from market registry: new deposits blocked, existing exit STILL works!
    mkt.set_strategy(&strat_id, &false);
    assert_eq!(
        strat
            .try_deposit(&account_id, &1_0000000)
            .unwrap_err()
            .unwrap(),
        StrategyError::StrategyNotAllowed
    );

    let bal_before = stable_tok.balance(&account_id);
    let out = strat.withdraw(&account_id, &105_000_0000000);
    assert_eq!(out, 105_000_0000000);
    assert_eq!(
        stable_tok.balance(&account_id),
        bal_before + 105_000_0000000
    );
    assert_eq!(strat.value(&account_id), 0);
    // clear_strategy reset allocation to 0 after last unit burned
    assert_eq!(acct.allocated(&strat_id), 0);
}
