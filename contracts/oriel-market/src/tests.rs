use super::*;
use crate::types::{
    AssetConfig, CloseReason, Lien, LoanState, MarketError, MarketInit, NavReading, Params,
    RescuePolicy, T_SCALE,
};
use soroban_sdk::{
    contract, contractimpl,
    testutils::{Address as _, IssuerFlags, Ledger},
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

    pub fn set_autopilot(env: Env, policy: RescuePolicy) {
        env.storage().instance().set(&99u32, &policy);
    }

    pub fn autopilot_status(env: Env) -> Option<RescuePolicy> {
        env.storage().instance().get(&99u32)
    }

    pub fn consume_rescue(env: Env, _market: Address, amount: i128) -> i128 {
        let mut p: RescuePolicy = env.storage().instance().get(&99u32).unwrap();
        assert!(p.enabled && amount > 0 && amount <= p.buffer && amount <= p.per_call);
        p.buffer -= amount;
        p.day_spent += amount;
        env.storage().instance().set(&99u32, &p);
        p.buffer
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
        market.try_set_asset(&admin, &bad_cfg).unwrap_err().unwrap(),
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
    assert_eq!(
        TokenClient::new(&env, &stable).balance(&lp),
        1_000_000_0000000
    );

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

#[allow(dead_code)]
struct FullFixture {
    env: Env,
    admin: Address,
    issuer: Address,
    lp: Address,
    liquidator: Address,
    factory_id: Address,
    stable: Address,
    fund: Address,
    feed_id: Address,
    market_id: Address,
    account: Address,
}

fn setup_full() -> FullFixture {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000_000);

    let admin = Address::from_str(&env, ADMIN_G);
    let issuer = Address::from_str(&env, ISSUER_G);
    let lp = Address::generate(&env);
    let liquidator = Address::generate(&env);

    let factory_id = env.register(TestFactory, ());
    let stable_sac_reg = env.register_stellar_asset_contract_v2(admin.clone());
    let fund_sac_reg = env.register_stellar_asset_contract_v2(issuer.clone());
    fund_sac_reg.issuer().set_flag(IssuerFlags::RequiredFlag);
    fund_sac_reg.issuer().set_flag(IssuerFlags::RevocableFlag);
    fund_sac_reg
        .issuer()
        .set_flag(IssuerFlags::ClawbackEnabledFlag);

    let stable = stable_sac_reg.address();
    let fund = fund_sac_reg.address();

    let feed_id = env.register(TestNavFeed, ());
    TestNavFeedClient::new(&env, &feed_id).set(&fund, &T_SCALE); // 1.0000000

    let init = MarketInit {
        admin: admin.clone(),
        factory: factory_id.clone(),
        stablecoin: stable.clone(),
        collateral: fund.clone(),
        issuer: issuer.clone(),
        asset_code: String::from_str(&env, "ORSH"),
    };
    let market_id = env.register(OrielMarket, (init, default_params()));
    let market = OrielMarketClient::new(&env, &market_id);

    let cfg = default_asset_config(&env, fund.clone(), issuer.clone(), feed_id.clone());
    market.set_asset(&admin, &cfg);
    market.set_liquidator(&admin, &liquidator, &true);

    let account = env.register(TestAccount, ());
    TestFactoryClient::new(&env, &factory_id).mark(&account, &true);

    let fund_sac = StellarAssetClient::new(&env, &fund);
    fund_sac.set_authorized(&account, &true);
    fund_sac.set_authorized(&liquidator, &true);
    fund_sac.mint(&account, &1_200_000_0000000);

    let stable_sac = StellarAssetClient::new(&env, &stable);
    stable_sac.mint(&lp, &2_000_000_0000000);
    stable_sac.mint(&liquidator, &2_000_000_0000000);
    market.deposit(&lp, &1_500_000_0000000, &1_500_000_0000000);

    FullFixture {
        env,
        admin,
        issuer,
        lp,
        liquidator,
        factory_id,
        stable,
        fund,
        feed_id,
        market_id,
        account,
    }
}

#[test]
fn worked_example_full_lifecycle_and_foreclosure() {
    let f = setup_full();
    let market = OrielMarketClient::new(&f.env, &f.market_id);
    let feed = TestNavFeedClient::new(&f.env, &f.feed_id);
    let fund_tok = TokenClient::new(&f.env, &f.fund);
    let stable_tok = TokenClient::new(&f.env, &f.stable);

    // 1. Open loan: 1,200,000 pledged shares, draw 1,000,000
    let loan_id = market.open_loan(&f.account, &f.fund, &1_200_000_0000000, &1_000_000_0000000);
    assert_eq!(loan_id, 1);
    assert_eq!(market.active_loan(&f.account), Some(1));
    assert_eq!(stable_tok.balance(&f.account), 1_000_000_0000000);

    let h0 = market.health(&loan_id);
    assert_eq!(h0.state, LoanState::Open);
    assert_eq!(h0.debt, 1_002_500_0000000);
    assert_eq!(h0.ltv_bps, 8354);
    assert_eq!(market.pool_state().rate_bps, 601);

    // 2. +60 seconds, NAV drops to 0.9550 -> AtRisk, debt = 1,002,500.1146314, LTV = 8747 bps
    f.env.ledger().set_timestamp(1_000_060);
    feed.set(&f.fund, &9_550_000);
    let h1 = market.health(&loan_id);
    assert_eq!(h1.state, LoanState::AtRisk);
    assert_eq!(h1.debt, 1_002_500_1146314);
    assert_eq!(h1.ltv_bps, 8747);

    // Foreclose refused below liquidation threshold (#305 NotForeclosable)
    assert_eq!(
        market
            .try_foreclose(&loan_id, &f.liquidator)
            .unwrap_err()
            .unwrap(),
        MarketError::NotForeclosable
    );

    // 3. Repay 20,000 -> debt = 982,500.1146314, LTV = 8573 bps, state = Open, rate = 593 bps
    let rep = market.repay(&loan_id, &f.account, &20_000_0000000, &RepayMode::Ordinary);
    assert_eq!(rep.paid, 20_000_0000000);
    assert_eq!(rep.debt_remaining, 982_500_1146314);
    assert!(!rep.closed);
    let h2 = market.health(&loan_id);
    assert_eq!(h2.state, LoanState::Open);
    assert_eq!(h2.ltv_bps, 8573);
    assert_eq!(market.pool_state().rate_bps, 593);

    // 4. +60 seconds, NAV drops to 0.9000 -> Foreclosable, debt = 982,500.2254805, LTV = 9097 bps
    f.env.ledger().set_timestamp(1_000_120);
    feed.set(&f.fund, &9_000_000);
    let h3 = market.health(&loan_id);
    assert_eq!(h3.state, LoanState::Foreclosable);
    assert_eq!(h3.debt, 982_500_2254805);
    assert_eq!(h3.ltv_bps, 9097);

    // Unauthorized liquidator refused (#306)
    let rogue_liq = Address::generate(&f.env);
    assert_eq!(
        market
            .try_foreclose(&loan_id, &rogue_liq)
            .unwrap_err()
            .unwrap(),
        MarketError::LiquidatorNotAllowed
    );

    // 5. Foreclose: exact numbers from SMART-CONTRACT.md Section 6!
    let rec = market.foreclose(&loan_id, &f.liquidator);
    assert_eq!(rec.debt, 982_500_2254805);
    assert_eq!(rec.debt + rec.fee_due, 992_325_2277354);
    assert_eq!(rec.price_to_liquidator, 8_730_000);
    assert_eq!(rec.shares_sold, 1_136_684_1096626);
    assert_eq!(rec.shares_unsold, 63_315_8903374);
    assert_eq!(rec.bad_debt, 0);
    assert_eq!(rec.reserve_loss_num, math::i256(&f.env, 0));
    assert_eq!(rec.lp_loss_num, math::i256(&f.env, 0));

    // Liquidator received exact sold shares, residual stayed in Alice's Oriel account, lien cleared
    assert_eq!(fund_tok.balance(&f.liquidator), 1_136_684_1096626);
    assert_eq!(fund_tok.balance(&f.account), 63_315_8903374);
    assert!(TestAccountClient::new(&f.env, &f.account)
        .liens(&f.fund)
        .is_none());
    assert_eq!(market.active_loan(&f.account), None);
    let closed_loan = market.get_loan(&loan_id);
    assert_eq!(closed_loan.close_reason, CloseReason::Foreclosed);
    assert_eq!(market.health(&loan_id).state, LoanState::Closed);
}

#[test]
fn adjustments_repay_and_close_and_stale_or_frozen_exit() {
    let f = setup_full();
    let market = OrielMarketClient::new(&f.env, &f.market_id);
    let fund_sac = StellarAssetClient::new(&f.env, &f.fund);
    let stable_sac = StellarAssetClient::new(&f.env, &f.stable);

    // Non-factory account rejected (#308 NotOrielAccount)
    let fake_acct = Address::generate(&f.env);
    assert_eq!(
        market
            .try_open_loan(&fake_acct, &f.fund, &100_0000000, &50_0000000)
            .unwrap_err()
            .unwrap(),
        MarketError::NotOrielAccount
    );

    // Open with 1,000,000 pledged (leaving 200,000 free in account), draw 500,000
    let loan_id = market.open_loan(&f.account, &f.fund, &1_000_000_0000000, &500_000_0000000);
    let open_auths = f.env.auths();
    assert_eq!(open_auths.len(), 1);
    assert_eq!(open_auths[0].0, f.account);
    // Second loan on same account rejected (#311 LoanAlreadyOpen)
    assert_eq!(
        market
            .try_open_loan(&f.account, &f.fund, &100_0000000, &50_0000000)
            .unwrap_err()
            .unwrap(),
        MarketError::LoanAlreadyOpen
    );

    // borrow_more 100,000 -> total debt = 501,250 + 100,250 = 601,500
    let debt_after = market.borrow_more(&loan_id, &100_000_0000000);
    assert_eq!(debt_after, 601_500_0000000);
    assert_eq!(f.env.auths()[0].0, f.account);

    // release_collateral 200,000 -> 800,000 pledged (LTV = 601.5k / 800k = 75.18% <= 85%)
    let rem_pledge = market.release_collateral(&loan_id, &200_000_0000000);
    assert_eq!(rem_pledge, 800_000_0000000);
    // Over-release past 85% LTV rejected (#303 OverMaxLtv)
    assert_eq!(
        market
            .try_release_collateral(&loan_id, &200_000_0000000)
            .unwrap_err()
            .unwrap(),
        MarketError::OverMaxLtv
    );

    // Make NAV stale (> 259,200 seconds)
    f.env.ledger().set_timestamp(1_000_000 + 259_201);
    let h_stale = market.health(&loan_id);
    assert_eq!(h_stale.state, LoanState::Paused);
    assert_eq!(h_stale.pause_reason, Some(MarketError::NavStale as u32));

    // borrow_more, release_collateral, and foreclose all rejected with NavStale (#302)
    assert_eq!(
        market
            .try_borrow_more(&loan_id, &1_0000000)
            .unwrap_err()
            .unwrap(),
        MarketError::NavStale
    );
    assert_eq!(
        market
            .try_release_collateral(&loan_id, &1_0000000)
            .unwrap_err()
            .unwrap(),
        MarketError::NavStale
    );
    assert_eq!(
        market
            .try_foreclose(&loan_id, &f.liquidator)
            .unwrap_err()
            .unwrap(),
        MarketError::NavStale
    );

    // add_collateral by owner STILL works during stale NAV!
    let new_pledge = market.add_collateral(&loan_id, &100_000_0000000, &CollateralMode::Owner);
    assert_eq!(new_pledge, 900_000_0000000);

    // Freeze borrower on SAC too — repay_and_close STILL works!
    fund_sac.set_authorized(&f.account, &false);
    stable_sac.mint(&f.account, &100_000_0000000);

    // PayoffChanged (#321) when max_amount < debt (no partial repay!)
    assert_eq!(
        market
            .try_repay_and_close(&loan_id, &f.account, &600_000_0000000)
            .unwrap_err()
            .unwrap(),
        MarketError::PayoffChanged
    );

    // Full repay_and_close succeeds even with stale NAV + frozen collateral!
    let closed = market.repay_and_close(&loan_id, &f.account, &700_000_0000000);
    assert!(closed.closed);
    assert_eq!(closed.debt_remaining, 0);
    assert!(TestAccountClient::new(&f.env, &f.account)
        .liens(&f.fund)
        .is_none());
    assert_eq!(market.active_loan(&f.account), None);
    assert_eq!(
        market.try_borrow_more(&loan_id, &100).unwrap_err().unwrap(),
        MarketError::LoanClosed
    );
}

#[test]
fn bad_debt_waterfall_and_zero_collateral_foreclosure() {
    // 1. Exact black-box math fixture from SMART-CONTRACT.md Section 6:
    // stated debt 980,000, effective 1,000,000 shares, NAV 0.9000, starting reserves 25,000
    // -> sell 1,000,000 at 0.8730000 = 873,000; bad_debt = 107,000; fee_collected = 0;
    // -> reserves absorb 25,000, LPs absorb 82,000.
    let env_m = Env::default();
    let u_sc = math::u_scale(&env_m);
    let existing_res = math::i256(&env_m, 25_000_0000000).mul(&u_sc);
    let rec = math::compute_foreclosure(
        &env_m,
        &math::ForeclosureInput {
            loan_units: 980_000_0000000 * R_SCALE,
            index: R_SCALE,
            effective: 1_000_000_0000000,
            nav: 9_000_000,
            discount_bps: 300,
            fee_bps: 100,
            existing_reserve_num: &existing_res,
        },
    )
    .unwrap();
    assert_eq!(rec.shares_sold, 1_000_000_0000000);
    assert_eq!(rec.shares_unsold, 0);
    assert_eq!(rec.proceeds, 873_000_0000000);
    assert_eq!(rec.bad_debt, 107_000_0000000);
    assert_eq!(rec.fee_collected, 0);
    assert_eq!(
        rec.reserve_loss_num,
        math::i256(&env_m, 25_000_0000000).mul(&u_sc)
    );
    assert_eq!(
        rec.lp_loss_num,
        math::i256(&env_m, 82_000_0000000).mul(&u_sc)
    );

    // 2. End-to-end contract bad-debt & zero-collateral clawback foreclosure
    let f = setup_full();
    let market = OrielMarketClient::new(&f.env, &f.market_id);
    let fund_sac = StellarAssetClient::new(&f.env, &f.fund);
    let feed = TestNavFeedClient::new(&f.env, &f.feed_id);

    let loan_id = market.open_loan(&f.account, &f.fund, &1_200_000_0000000, &1_000_000_0000000);
    // Reserves right now are 2,500 (origination fee)
    assert_eq!(market.pool_state().reserves, 2_500_0000000);

    // Issuer claws back 100% of shares -> effective == 0, LTV == u32::MAX (Foreclosable!)
    fund_sac.clawback(&f.account, &1_200_000_0000000);
    feed.set(&f.fund, &9_000_000);
    let h = market.health(&loan_id);
    assert_eq!(h.state, LoanState::Foreclosable);
    assert_eq!(h.effective, 0);
    assert_eq!(h.ltv_bps, u32::MAX);

    let r0 = market.foreclose(&loan_id, &f.liquidator);
    let foreclose_auths = f.env.auths();
    assert_eq!(foreclose_auths.len(), 1);
    assert_eq!(foreclose_auths[0].0, f.liquidator);
    assert_eq!(r0.shares_sold, 0);
    assert_eq!(r0.proceeds, 0);
    assert_eq!(r0.bad_debt, 1_002_500_0000000);
    assert_eq!(r0.fee_collected, 0);
    assert_eq!(
        market.get_loan(&loan_id).close_reason,
        CloseReason::ForeclosedBadDebt
    );

    // Reserves absorbed 2,500 (now 0); LP assets absorbed 1,000,000 (1,500,000 -> 500,000)
    let pv = market.pool_state();
    assert_eq!(pv.reserves, 0);
    assert_eq!(pv.lp_assets, 500_000_0000000);
    assert_eq!(pv.cash, 500_000_0000000);
    assert_eq!(pv.borrows, 0);
}

#[test]
fn tier1_autopilot_rescue_and_helper_collateral() {
    let f = setup_full();
    let market = OrielMarketClient::new(&f.env, &f.market_id);
    let feed = TestNavFeedClient::new(&f.env, &f.feed_id);
    let acct = TestAccountClient::new(&f.env, &f.account);
    let fund_sac = StellarAssetClient::new(&f.env, &f.fund);

    // Arm Autopilot Protect before opening loan (20,000 USDC buffer, warning 8700 bps)
    acct.set_autopilot(&RescuePolicy {
        helper: Address::from_str(&f.env, OTHER_G),
        enabled: true,
        warning_bps: 8700,
        buffer: 20_000_0000000,
        per_call: 20_000_0000000,
        daily_cap: 40_000_0000000,
        day_spent: 0,
        day_index: 0,
    });

    // Open worked-example loan: 1,200,000 ORSH -> 1,000,000 USDC (debt 1,002,500, LTV 8354 bps)
    let loan_id = market.open_loan(&f.account, &f.fund, &1_200_000_0000000, &1_000_000_0000000);

    // Below warning (83.54% < 87%): rescue_repay and helper repay/add_collateral refused (#317)
    assert_eq!(
        market
            .try_repay(&loan_id, &f.account, &20_000_0000000, &RepayMode::Rescue)
            .unwrap_err()
            .unwrap(),
        MarketError::RescueNotAllowed
    );
    assert_eq!(
        market
            .try_rescue_repay(&loan_id, &20_000_0000000)
            .unwrap_err()
            .unwrap(),
        MarketError::RescueNotAllowed
    );
    assert_eq!(
        market
            .try_add_collateral(&loan_id, &10_000_0000000, &CollateralMode::Helper)
            .unwrap_err()
            .unwrap(),
        MarketError::RescueNotAllowed
    );

    // Advance 60s and mark NAV down to 0.9550 -> debt = 1,002,500.1146314, LTV = 8747 bps (AtRisk!)
    f.env.ledger().set_timestamp(1_000_060);
    feed.set(&f.fund, &9_550_000);
    let h_warn = market.health(&loan_id);
    assert_eq!(h_warn.state, LoanState::AtRisk);
    assert_eq!(h_warn.ltv_bps, 8747);

    // Helper rescue_repay (or repay(..., Rescue)) spends 15,000 first, then owner rescue_repay spends remaining 5,000
    let rep1 = market.repay(&loan_id, &f.account, &15_000_0000000, &RepayMode::Rescue);
    assert_eq!(rep1.paid, 15_000_0000000);
    assert!(!rep1.closed);

    // Still above 87%? Let's check: 987,500 / (1,200,000 * 0.955) = 86.17% -> Open!
    let h_after1 = market.health(&loan_id);
    assert_eq!(h_after1.state, LoanState::Open);
    assert_eq!(acct.autopilot_status().unwrap().buffer, 5_000_0000000);

    // Mark slightly lower (0.9400) so LTV >= 87% again -> test owner rescue_repay bounded to remaining 5,000 buffer
    feed.set(&f.fund, &9_400_000);
    let h_warn2 = market.health(&loan_id);
    assert_eq!(h_warn2.state, LoanState::AtRisk);
    let rep2 = market.rescue_repay(&loan_id, &100_000_0000000);
    assert_eq!(rep2.paid, 5_000_0000000);
    assert_eq!(acct.autopilot_status().unwrap().buffer, 0);

    // Helper add_collateral from free shares also works when AtRisk!
    fund_sac.mint(&f.account, &50_000_0000000);
    let new_pledge = market.add_collateral(&loan_id, &50_000_0000000, &CollateralMode::Helper);
    assert_eq!(new_pledge, 1_250_000_0000000);
}

#[test]
fn loan_debt_view_matches_accrued_payoff_and_stale_nav() {
    let f = setup_full();
    let market = OrielMarketClient::new(&f.env, &f.market_id);
    let stable_sac = StellarAssetClient::new(&f.env, &f.stable);

    assert_eq!(
        market.try_loan_debt(&99).unwrap_err().unwrap(),
        MarketError::LoanNotFound
    );

    let loan_id = market.open_loan(&f.account, &f.fund, &1_200_000_0000000, &1_000_000_0000000);
    assert_eq!(market.loan_debt(&loan_id), 1_002_500_0000000);

    // Advance past NAV max_age (stale NAV) -> loan_debt still returns exact accrued payoff!
    f.env.ledger().set_timestamp(1_000_000 + 80 * 3_600);
    let d_stale = market.loan_debt(&loan_id);
    assert_eq!(d_stale, market.health(&loan_id).debt);
    assert!(d_stale > 1_002_500_0000000);

    stable_sac.mint(&f.account, &20_000_0000000);
    let rep = market.repay_and_close(&loan_id, &f.account, &d_stale);
    assert!(rep.closed);
    assert_eq!(market.loan_debt(&loan_id), 0);
}
