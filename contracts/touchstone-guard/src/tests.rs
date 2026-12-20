#![cfg(test)]

use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, Ledger as _},
    Address, BytesN, Env,
};

use crate::{
    GuardError, GuardInit, NavReading, PoolProfile, TouchstoneGuard, TouchstoneGuardClient,
};

const ONE: i128 = 10_000_000; // 7 decimals
const USDC_MILLION: i128 = 1_000_000 * ONE;

#[contract]
pub struct MockNavFeed;

#[contractimpl]
impl MockNavFeed {
    pub fn set_nav(env: Env, asset: Address, price: i128, observed_at: u64) {
        env.storage().instance().set(&asset, &(price, observed_at));
    }

    pub fn latest_nav(env: Env, asset: Address) -> NavReading {
        let (price, observed_at): (i128, u64) = env.storage().instance().get(&asset).unwrap();
        let now = env.ledger().timestamp();
        NavReading {
            price,
            timestamp: observed_at,
            age: now.saturating_sub(observed_at),
        }
    }
}

fn setup() -> (
    Env,
    TouchstoneGuardClient<'static>,
    MockNavFeedClient<'static>,
    Address,
    Address,
    BytesN<32>,
) {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.timestamp = 1_750_000_000;
    });

    let admin = Address::generate(&env);
    let asset = env
        .register_stellar_asset_contract_v2(admin.clone())
        .address();

    let nav_id = env.register(MockNavFeed, ());
    let nav = MockNavFeedClient::new(&env, &nav_id);
    nav.set_nav(&asset, &ONE, &1_750_000_000u64);

    let signer = BytesN::from_array(&env, &[0x42u8; 32]);
    let guard_id = env.register(
        TouchstoneGuard,
        (GuardInit {
            admin: admin.clone(),
            nav_feed: nav_id,
            quote_signer: signer.clone(),
        },),
    );
    let guard = TouchstoneGuardClient::new(&env, &guard_id);

    (env, guard, nav, admin, asset, signer)
}

#[test]
fn thin_pool_vs_deep_pool_replay() {
    let (env, guard, _nav, _admin, asset, _signer) = setup();

    // Register two pools: both require >= 100,000 USDC depth and <= 5% (500 bps) deviation from NAV.
    let profile = PoolProfile {
        asset,
        min_depth_usdc: 100_000 * ONE,
        max_band_bps: 500,
        max_nav_age: 72 * 3600,
    };
    let thin = symbol_short!("THIN");
    let deep = symbol_short!("DEEP");

    guard.register_pool(&thin, &profile);
    guard.register_pool(&deep, &profile);

    // Thin-market pattern replay: thin pool has only 5,000 USDC depth and is pushed to 1.50 vs NAV 1.00.
    guard.record_pool_snapshot(&thin, &15_000_000, &(5_000 * ONE));
    let thin_res = guard.try_verify_pool_snapshot(&thin);
    assert_eq!(thin_res, Err(Ok(GuardError::DepthTooThin)));

    // Deep pool manipulated outside the 5% NAV band (1.12 vs NAV 1.00 = 1200 bps) is refused.
    guard.record_pool_snapshot(&deep, &11_200_000, &(5 * USDC_MILLION));
    let band_res = guard.try_verify_pool_snapshot(&deep);
    assert_eq!(band_res, Err(Ok(GuardError::OutsideNavBand)));

    // Deep pool within band (1.0050 vs NAV 1.00 = 50 bps) with 5M USDC depth passes cleanly.
    guard.record_pool_snapshot(&deep, &10_050_000, &(5 * USDC_MILLION));
    let ok = guard.verify_pool_snapshot(&deep);
    assert_eq!(ok.nav_price, ONE);
    assert_eq!(ok.spot_price, 10_050_000);
    assert_eq!(ok.deviation_bps, 50);
    assert_eq!(ok.pool_depth_usdc, 5 * USDC_MILLION);

    // Stale NAV (> 72h) pauses pricing with NavStale (#602).
    env.ledger().with_mut(|li| {
        li.timestamp += 72 * 3600 + 1;
    });
    let stale_res = guard.try_verify_pool_snapshot(&deep);
    assert_eq!(stale_res, Err(Ok(GuardError::NavStale)));
}

#[test]
fn signed_quote_rejects_untrusted_signer() {
    let (env, guard, _nav, _admin, asset, _signer) = setup();
    let deep = symbol_short!("DEEP");
    guard.register_pool(
        &deep,
        &PoolProfile {
            asset,
            min_depth_usdc: 100_000 * ONE,
            max_band_bps: 500,
            max_nav_age: 72 * 3600,
        },
    );

    let wrong_signer = BytesN::from_array(&env, &[0x99u8; 32]);
    let dummy_sig = BytesN::from_array(&env, &[0x11u8; 64]);
    let res = guard.try_check_signed_quote(
        &deep,
        &ONE,
        &(5 * USDC_MILLION),
        &1_750_000_000u64,
        &wrong_signer,
        &dummy_sig,
    );
    assert_eq!(res, Err(Ok(GuardError::SignatureInvalid)));
}

#[test]
#[should_panic]
fn signed_quote_panics_on_forged_ed25519_signature() {
    let (env, guard, _nav, _admin, asset, signer) = setup();
    let deep = symbol_short!("DEEP");
    guard.register_pool(
        &deep,
        &PoolProfile {
            asset,
            min_depth_usdc: 100_000 * ONE,
            max_band_bps: 500,
            max_nav_age: 72 * 3600,
        },
    );

    let forged_sig = BytesN::from_array(&env, &[0x11u8; 64]);
    guard.check_signed_quote(
        &deep,
        &ONE,
        &(5 * USDC_MILLION),
        &1_750_000_000u64,
        &signer,
        &forged_sig,
    );
}
