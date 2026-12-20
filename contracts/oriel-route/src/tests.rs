#![cfg(test)]

use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, Ledger as _},
    token, Address, Env,
};

use crate::{OrielRoute, OrielRouteClient, RepayMode, Repayment, RouteError, RouteInit};

const ONE: i128 = 10_000_000;

#[contract]
pub struct MockMarket;

#[contractimpl]
impl MockMarket {
    pub fn setup(env: Env, stablecoin: Address, debt: i128) {
        env.storage()
            .instance()
            .set(&symbol_short!("USD"), &stablecoin);
        env.storage().instance().set(&symbol_short!("DEBT"), &debt);
    }

    pub fn loan_debt(env: Env, _loan_id: u64) -> i128 {
        env.storage()
            .instance()
            .get(&symbol_short!("DEBT"))
            .unwrap_or(0)
    }

    pub fn repay(
        env: Env,
        _loan_id: u64,
        payer: Address,
        amount: i128,
        _mode: RepayMode,
    ) -> Repayment {
        payer.require_auth();
        let usd: Address = env.storage().instance().get(&symbol_short!("USD")).unwrap();
        let debt: i128 = env
            .storage()
            .instance()
            .get(&symbol_short!("DEBT"))
            .unwrap_or(0);
        let paid = amount.min(debt);
        let self_addr = env.current_contract_address();
        token::TokenClient::new(&env, &usd).transfer(&payer, &self_addr, &paid);
        let rem = debt - paid;
        env.storage().instance().set(&symbol_short!("DEBT"), &rem);
        Repayment {
            paid,
            debt_remaining: rem,
            closed: rem == 0,
        }
    }
}

#[test]
fn payee_limits_expiry_caps_and_permissionless_auto_repay_sweep() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.timestamp = 1_750_000_000;
    });

    let admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let vendor = Address::generate(&env);
    let stranger = Address::generate(&env);

    let sac = env.register_stellar_asset_contract_v2(admin);
    let usdc_id = sac.address();
    let usdc_admin = token::StellarAssetClient::new(&env, &usdc_id);
    let usdc = token::TokenClient::new(&env, &usdc_id);

    let mkt_id = env.register(MockMarket, ());
    let mkt = MockMarketClient::new(&env, &mkt_id);
    mkt.setup(&usdc_id, &(500_000 * ONE));

    let route_id = env.register(
        OrielRoute,
        (RouteInit {
            owner,
            market: mkt_id.clone(),
            stablecoin: usdc_id.clone(),
        },),
    );
    let route = OrielRouteClient::new(&env, &route_id);

    // Configure auto-repay: 25% of incoming USDC sweeps to loan #2.
    route.set_auto_repay(&2u64, &2500u32);

    // 100,000 USDC arrives into the route contract.
    usdc_admin.mint(&route_id, &(100_000 * ONE));

    // Permissionless sweep routes 25,000 USDC directly into market::repay.
    let swept = route.sweep_repay();
    assert_eq!(swept, 25_000 * ONE);
    assert_eq!(mkt.loan_debt(&2u64), 475_000 * ONE);
    assert_eq!(usdc.balance(&mkt_id), 25_000 * ONE);
    assert_eq!(usdc.balance(&route_id), 75_000 * ONE);

    // Calling sweep_repay again with no new inflow returns NothingToSweep (#806).
    assert_eq!(route.try_sweep_repay(), Err(Ok(RouteError::NothingToSweep)));

    // Allowlist vendor for 40,000 USDC cap expiring in 1 hour.
    route.set_payee_limit(&vendor, &(40_000 * ONE), &(1_750_000_000 + 3600));

    // Stranger is refused (#801).
    assert_eq!(
        route.try_pay(&stranger, &(1_000 * ONE)),
        Err(Ok(RouteError::PayeeNotAllowed))
    );

    // Pay vendor 30,000 USDC succeeds.
    route.pay(&vendor, &(30_000 * ONE));
    assert_eq!(usdc.balance(&vendor), 30_000 * ONE);

    // Paying another 15,000 USDC exceeds the 40,000 cap (#803).
    assert_eq!(
        route.try_pay(&vendor, &(15_000 * ONE)),
        Err(Ok(RouteError::CapExceeded))
    );

    // After expiry, even 1,000 USDC within cap is refused (#802).
    env.ledger().with_mut(|li| {
        li.timestamp += 3601;
    });
    assert_eq!(
        route.try_pay(&vendor, &(1_000 * ONE)),
        Err(Ok(RouteError::PayeeExpired))
    );
}
