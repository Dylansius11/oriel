#![cfg(test)]

use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, Ledger as _},
    token, vec, Address, Env, Error, Symbol,
};

use crate::{StrategyError, YieldHint, ZenexInit, ZenexStrategy, ZenexStrategyClient};

const ONE: i128 = 10_000_000;

#[contract]
pub struct MockFactory;

#[contractimpl]
impl MockFactory {
    pub fn is_oriel_account(env: Env, account: Address) -> bool {
        env.storage()
            .instance()
            .get::<Address, bool>(&account)
            .unwrap_or(false)
    }

    pub fn register(env: Env, account: Address) {
        env.storage().instance().set(&account, &true);
    }
}

#[contract]
pub struct MockMarket;

#[contractimpl]
impl MockMarket {
    pub fn set_factory(env: Env, factory: Address) {
        env.storage()
            .instance()
            .set(&symbol_short!("FAC"), &factory);
    }

    pub fn factory(env: Env) -> Address {
        env.storage().instance().get(&symbol_short!("FAC")).unwrap()
    }

    pub fn set_allowed(env: Env, strategy: Address, allowed: bool) {
        env.storage().instance().set(&strategy, &allowed);
    }

    pub fn strategy_allowed(env: Env, strategy: Address) -> bool {
        env.storage()
            .instance()
            .get::<Address, bool>(&strategy)
            .unwrap_or(false)
    }
}

#[contract]
pub struct MockAccount;

#[contractimpl]
impl MockAccount {
    pub fn set_cap(env: Env, cap: i128) {
        env.storage().instance().set(&symbol_short!("CAP"), &cap);
    }

    pub fn reserve_strategy(env: Env, _strategy: Address, amount: i128) {
        let cap: i128 = env
            .storage()
            .instance()
            .get(&symbol_short!("CAP"))
            .unwrap_or(0);
        let cur: i128 = env
            .storage()
            .instance()
            .get(&symbol_short!("ALLOC"))
            .unwrap_or(0);
        if cur + amount > cap {
            env.panic_with_error(Error::from_contract_error(112));
        }
        env.storage()
            .instance()
            .set(&symbol_short!("ALLOC"), &(cur + amount));
    }

    pub fn clear_strategy(env: Env, _strategy: Address) {
        env.storage()
            .instance()
            .set(&symbol_short!("ALLOC"), &0i128);
    }
}

#[contract]
pub struct MockPeerStrategy;

#[contractimpl]
impl MockPeerStrategy {
    pub fn configure(env: Env, label: Symbol, annual_bps: u32) {
        env.storage().instance().set(&symbol_short!("LBL"), &label);
        env.storage()
            .instance()
            .set(&symbol_short!("BPS"), &annual_bps);
    }

    pub fn risk_label(env: Env) -> Symbol {
        env.storage()
            .instance()
            .get(&symbol_short!("LBL"))
            .unwrap_or(symbol_short!("Safe"))
    }

    pub fn yield_hint(env: Env) -> YieldHint {
        let annual_bps: u32 = env
            .storage()
            .instance()
            .get(&symbol_short!("BPS"))
            .unwrap_or(0);
        YieldHint {
            annual_bps,
            as_of: env.ledger().timestamp(),
            simulated: true,
        }
    }
}

#[test]
fn zenex_funding_capture_and_best_earn_ranking() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.timestamp = 1_750_000_000;
    });

    let admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(admin.clone());
    let usdc_id = sac.address();
    let usdc_admin = token::StellarAssetClient::new(&env, &usdc_id);
    let usdc = token::TokenClient::new(&env, &usdc_id);

    let fac_id = env.register(MockFactory, ());
    let fac = MockFactoryClient::new(&env, &fac_id);
    let mkt_id = env.register(MockMarket, ());
    let mkt = MockMarketClient::new(&env, &mkt_id);
    mkt.set_factory(&fac_id);

    let acct_id = env.register(MockAccount, ());
    MockAccountClient::new(&env, &acct_id).set_cap(&(100_000 * ONE));
    fac.register(&acct_id);
    usdc_admin.mint(&acct_id, &(200_000 * ONE));

    let zenex_id = env.register(
        ZenexStrategy,
        (ZenexInit {
            admin,
            market: mkt_id.clone(),
            stablecoin: usdc_id,
            funding_bps: 850, // 8.50% simulated funding capture
            simulated: true,
        },),
    );
    let zenex = ZenexStrategyClient::new(&env, &zenex_id);

    let safe_id = env.register(MockPeerStrategy, ());
    MockPeerStrategyClient::new(&env, &safe_id).configure(&symbol_short!("Safe"), &500u32);

    let unapproved_id = env.register(MockPeerStrategy, ());
    MockPeerStrategyClient::new(&env, &unapproved_id).configure(&symbol_short!("Rogue"), &2000u32);

    mkt.set_allowed(&zenex_id, &true);
    mkt.set_allowed(&safe_id, &true);

    // Fund simulated funding-capture subsidy headroom.
    usdc_admin.mint(&zenex_id, &(20_000 * ONE));

    // Deposit 50,000 USDC and advance half a year at 8.50% APR.
    zenex.deposit(&acct_id, &(50_000 * ONE));
    assert_eq!(zenex.risk_label(), symbol_short!("Hedge"));
    assert_eq!(zenex.yield_hint().annual_bps, 850);

    // Over-cap deposit (> 100,000 total) returns CapExceeded (#501).
    let cap_res = zenex.try_deposit(&acct_id, &(60_000 * ONE));
    assert_eq!(cap_res, Err(Ok(StrategyError::CapExceeded)));

    env.ledger().with_mut(|li| {
        li.timestamp += 31_536_000 / 2;
    });
    // Half year of 8.50% on 50,000 = 2,125 USDC accrued.
    let val_half = zenex.value(&acct_id);
    assert_eq!(val_half, 52_125 * ONE);

    // Admin updates funding rate to 12.00% APR; past accrual is checkpointed cleanly.
    zenex.set_funding_rate(&1200u32);
    assert_eq!(zenex.yield_hint().annual_bps, 1200);

    // Best-earn agent ranking: returns Zenex (1200 bps Hedge) before Safe (500 bps Safe) and ignores unapproved 2000 bps venue!
    let ranked = zenex.rank_best_earn(&vec![
        &env,
        safe_id.clone(),
        unapproved_id,
        zenex_id.clone(),
    ]);
    assert_eq!(ranked.len(), 2);
    assert_eq!(ranked.get(0).unwrap().strategy, zenex_id);
    assert_eq!(ranked.get(0).unwrap().annual_bps, 1200);
    assert_eq!(ranked.get(0).unwrap().risk_label, symbol_short!("Hedge"));
    assert_eq!(ranked.get(1).unwrap().strategy, safe_id);
    assert_eq!(ranked.get(1).unwrap().annual_bps, 500);
    assert_eq!(ranked.get(1).unwrap().risk_label, symbol_short!("Safe"));

    // Delisting Zenex NEVER blocks withdrawal of existing funds.
    mkt.set_allowed(&zenex_id, &false);
    let before = usdc.balance(&acct_id);
    zenex.withdraw(&acct_id, &val_half);
    assert_eq!(usdc.balance(&acct_id) - before, val_half);
    assert_eq!(zenex.value(&acct_id), 0);
}
