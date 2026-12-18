use super::*;
use crate::types::{AssetConfig, Lien, MarketError, MarketInit, NavReading, Params, T_SCALE};
use soroban_sdk::{
    contract, contractimpl,
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    Address, Env, String,
};

const ADMIN_G: &str = "GBYLPYBNWUZAGVX5BJUI6M3SKNJSBWPP7MMJXPTKCWVKLA77WO2WGH6W";
const ISSUER_G: &str = "GAE6ARJYOGCRI3W4I6T6I6ZKXEP5NDBOFFLRDDMTHD4VAB4BEFJJIVFO";
const OTHER_G: &str = "GBUI2ZYTIKYFFGA4QAJ7VHLAK2AZIA6FUVB3YXKGHCKOPJEQOLBKUWBI";

#[contract]
pub struct TestNavFeed;

#[contractimpl]
impl TestNavFeed {
    pub fn set(env: Env, asset: Address, price: i128) {
        let now = env.ledger().timestamp();
        env.storage().persistent().set(&asset, &(price, now));
    }

    pub fn get_nav(env: Env, asset: Address) -> NavReading {
        let (price, ts): (i128, u64) = env.storage().persistent().get(&asset).unwrap();
        let now = env.ledger().timestamp();
        NavReading {
            price,
            timestamp: ts,
            age: now - ts,
        }
    }
}

#[contract]
pub struct TestFactory;

#[contractimpl]
impl TestFactory {
    pub fn mark(env: Env, account: Address, allowed: bool) {
        env.storage().persistent().set(&account, &allowed);
    }

    pub fn is_oriel_account(env: Env, account: Address) -> bool {
        env.storage().persistent().get(&account).unwrap_or(false)
    }
}

#[contract]
pub struct TestAccount;

#[contractimpl]
impl TestAccount {
    pub fn register_lien(
        env: Env,
        _market: Address,
        asset: Address,
        loan_id: u64,
        amount: i128,
    ) -> Lien {
        let self_addr = env.current_contract_address();
        let old: i128 = env
            .storage()
            .persistent()
            .get::<Address, Lien>(&asset)
            .map(|l| l.pledged)
            .unwrap_or(0);
        let new_pledged = old + amount;
        let bal = TokenClient::new(&env, &asset).balance(&self_addr);
        assert!(bal >= new_pledged, "LienExceedsBalance");
        let lien = Lien {
            loan_id,
            pledged: new_pledged,
        };
        env.storage().persistent().set(&asset, &lien);
        lien
    }

    pub fn release_lien(
        env: Env,
        _market: Address,
        asset: Address,
        loan_id: u64,
        amount: i128,
    ) -> i128 {
        let existing: Lien = env.storage().persistent().get(&asset).unwrap();
        assert_eq!(existing.loan_id, loan_id);
        let res = existing.pledged - amount;
        if res == 0 {
            env.storage().persistent().remove(&asset);
        } else {
            env.storage().persistent().set(
                &asset,
                &Lien {
                    loan_id,
                    pledged: res,
                },
            );
        }
        res
    }

    pub fn release_to_liquidator(
        env: Env,
        _market: Address,
        asset: Address,
        loan_id: u64,
        amount: i128,
        liquidator: Address,
    ) -> i128 {
        let existing: Lien = env.storage().persistent().get(&asset).unwrap();
        assert_eq!(existing.loan_id, loan_id);
        let self_addr = env.current_contract_address();
        if amount > 0 {
            let sac = StellarAssetClient::new(&env, &asset);
            assert!(sac.authorized(&self_addr) && sac.authorized(&liquidator));
            sac.transfer(&self_addr, &liquidator, &amount);
        }
        env.storage().persistent().remove(&asset);
        amount
    }

    pub fn liens(env: Env, asset: Address) -> Option<Lien> {
        env.storage().persistent().get(&asset)
    }
}

pub fn default_params() -> Params {
    Params {
        origination_bps: 25,
        reserve_bps: 1000,
        base_bps: 200,
        slope1_bps: 600,
        kink_bps: 8000,
        slope2_bps: 6000,
    }
}

pub fn default_asset_config(
    env: &Env,
    token: Address,
    issuer: Address,
    nav_feed: Address,
) -> AssetConfig {
    AssetConfig {
        token,
        issuer,
        nav_feed,
        code: String::from_str(env, "ORSH"),
        decimals: 7,
        max_ltv_bps: 8500,
        warning_bps: 8700,
        liquidation_bps: 9000,
        discount_bps: 300,
        foreclosure_fee_bps: 100,
        max_age_secs: 259_200,
        enabled: true,
    }
}

#[test]
fn registry_issuer_pinning_and_pool_book() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000_000);

    let admin = Address::from_str(&env, ADMIN_G);
    let issuer = Address::from_str(&env, ISSUER_G);
    let lp = Address::generate(&env);
    let other = Address::from_str(&env, OTHER_G);

    let factory = env.register(TestFactory, ());
    let stable_sac = env.register_stellar_asset_contract_v2(admin.clone());
    let fund_sac = env.register_stellar_asset_contract_v2(issuer.clone());
    let lookalike_sac = env.register_stellar_asset_contract_v2(other.clone());
    let stable = stable_sac.address();
    let fund = fund_sac.address();
    let lookalike = lookalike_sac.address();

    let feed_id = env.register(TestNavFeed, ());
    let feed = TestNavFeedClient::new(&env, &feed_id);
    feed.set(&fund, &T_SCALE); // NAV = 1.0000000

    let init = MarketInit {
        admin: admin.clone(),
        factory: factory.clone(),
        stablecoin: stable.clone(),
        collateral: fund.clone(),
        issuer: issuer.clone(),
        asset_code: String::from_str(&env, "ORSH"),
    };
    let market_id = env.register(OrielMarket, (init, default_params()));
    let market = OrielMarketClient::new(&env, &market_id);

    assert_eq!(market.factory(), factory);
    assert_eq!(market.stablecoin(), stable);
    assert!(market.asset_config(&fund).is_none());

    // Lookalike token (same code, wrong issuer/contract) rejected with UnknownIssuer (#300)
    let bad_cfg = default_asset_config(&env, lookalike.clone(), other.clone(), feed_id.clone());
    assert_eq!(
        market
            .try_set_asset(&admin, &bad_cfg)
            .unwrap_err()
            .unwrap(),
        MarketError::UnknownIssuer
    );
    let bad_quote = market.quote_loan(&lookalike, &1_200_000_0000000, &1_000_000_0000000);
    assert_eq!(bad_quote.refusal, Some(MarketError::UnknownIssuer as u32));

    // Non-admin set_asset rejected (#313)
    let mut cfg = default_asset_config(&env, fund.clone(), issuer.clone(), feed_id.clone());
    assert_eq!(
        market.try_set_asset(&other, &cfg).unwrap_err().unwrap(),
        MarketError::NotAdmin
    );

    // Disabled asset quote returns AssetDisabled (#301)
    cfg.enabled = false;
    market.set_asset(&admin, &cfg);
    let dis_quote = market.quote_loan(&fund, &1_200_000_0000000, &1_000_000_0000000);
    assert_eq!(dis_quote.refusal, Some(MarketError::AssetDisabled as u32));

    // Enable asset
    cfg.enabled = true;
    market.set_asset(&admin, &cfg);

    // Seed LP with 1,500,000 stablecoin
    StellarAssetClient::new(&env, &stable).mint(&lp, &2_000_000_0000000);
    let minted = market.deposit(&lp, &1_500_000_0000000, &1_500_000_0000000);
    assert_eq!(minted, 1_500_000_0000000);
    assert_eq!(market.lp_balance(&lp), 1_500_000_0000000);

    // Donation directly to market contract does NOT inflate tracked cash
    StellarAssetClient::new(&env, &stable).mint(&market_id, &500_0000000);
    let pv = market.pool_state();
    assert_eq!(pv.cash, 1_500_000_0000000);
    assert_eq!(pv.available_cash, 1_500_000_0000000);
    assert_eq!(pv.rate_bps, 200);

    // Worked example quote (SMART-CONTRACT Section 6):
    // 1,200,000 pledged shares at NAV 1.0000, draw 1,000,000
    // -> max_draw = 1,017,456.3591022, fee = 2,500, ltv = 8354 bps, projected_rate = 601 bps!
    let q = market.quote_loan(&fund, &1_200_000_0000000, &1_000_000_0000000);
    assert_eq!(q.refusal, None);
    assert_eq!(q.max_draw, 1_017_456_3591022);
    assert_eq!(q.origination_fee, 2_500_0000000);
    assert_eq!(q.ltv_bps, 8354);
    assert_eq!(q.projected_rate_bps, 601);

    // Drawing max_draw succeeds in quote; max_draw + 1 returns OverMaxLtv (#303)
    let q_max = market.quote_loan(&fund, &1_200_000_0000000, &1_017_456_3591022);
    assert_eq!(q_max.refusal, None);
    let q_over = market.quote_loan(&fund, &1_200_000_0000000, &1_017_456_3591023);
    assert_eq!(q_over.refusal, Some(MarketError::OverMaxLtv as u32));

    // Withdraw partial LP shares and check balance & cash conservation
    let out = market.withdraw(&lp, &500_000_0000000, &500_000_0000000);
    assert_eq!(out, 500_000_0000000);
    assert_eq!(market.lp_balance(&lp), 1_000_000_0000000);
    assert_eq!(TokenClient::new(&env, &stable).balance(&lp), 1_000_000_0000000);

    // Withdraw more than LP holds -> LpSharesLow (#316)
    assert_eq!(
        market
            .try_withdraw(&lp, &1_000_000_0000001, &0)
            .unwrap_err()
            .unwrap(),
        MarketError::LpSharesLow
    );

    // Rate model check at 80% kink = 680 bps and 100% = 1880 bps
    let (_, rate_80) = math::compute_rate_bps(
        &env,
        200_000_0000000,
        800_000_0000000 * R_SCALE,
        R_SCALE,
        &default_params(),
    )
    .unwrap();
    assert_eq!(rate_80, 680);
    let (_, rate_100) = math::compute_rate_bps(
        &env,
        0,
        1_000_000_0000000 * R_SCALE,
        R_SCALE,
        &default_params(),
    )
    .unwrap();
    assert_eq!(rate_100, 1880);
}
