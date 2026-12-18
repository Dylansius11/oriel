extern crate std;

use crate::math::{compute_foreclosure, debt_due, i256, lp_nav_num, u_scale, ForeclosureInput};
use crate::tests::{
    default_asset_config, default_params, TestAccount, TestAccountClient, TestFactory,
    TestFactoryClient, TestNavFeed, TestNavFeedClient,
};
use crate::types::{
    CollateralMode, Lien, MarketInit, MarketKey, Pool, RepayMode, MAX_AMOUNT, R_SCALE, T_SCALE,
};
use crate::{OrielMarket, OrielMarketClient};
use soroban_sdk::{
    testutils::{Address as _, IssuerFlags, Ledger},
    token::{StellarAssetClient, TokenClient},
    Address, Env, String,
};
use std::vec::Vec;

struct XorShift64(u64);

impl XorShift64 {
    fn new(seed: u64) -> Self {
        Self(if seed == 0 { 0x9E3779B97F4A7C15 } else { seed })
    }

    fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }

    fn range(&mut self, lo: i128, hi: i128) -> i128 {
        if hi <= lo {
            return lo;
        }
        let span = (hi - lo + 1) as u128;
        lo + ((self.next_u64() as u128) % span) as i128
    }
}

fn read_pool(env: &Env, market_id: &Address) -> Pool {
    env.as_contract(market_id, || {
        env.storage().instance().get(&MarketKey::Pool).unwrap()
    })
}

fn assert_pool_invariants(
    env: &Env,
    market_id: &Address,
    stable: &Address,
    fund: &Address,
    accounts: &[Address],
    prev_index: i128,
) -> i128 {
    let pool = read_pool(env, market_id);
    let market = OrielMarketClient::new(env, market_id);
    let stable_tok = TokenClient::new(env, stable);

    // INV-4a: tracked cash equals market stablecoin balance (no donations in this harness)
    assert_eq!(pool.cash, stable_tok.balance(market_id));

    // INV-4d: index never decreases
    assert!(pool.index >= prev_index);

    // INV-4b & INV-2: sum of live loan debt_units equals pool.debt_units and liens match
    let mut sum_units = 0i128;
    for acct in accounts {
        if let Some(lid) = market.active_loan(acct) {
            let loan = market.get_loan(&lid);
            assert!(loan.closed_at.is_none());
            sum_units += loan.debt_units;
            let lien = TestAccountClient::new(env, acct).liens(fund);
            assert_eq!(
                lien,
                Some(Lien {
                    loan_id: lid,
                    pledged: loan.pledged,
                })
            );
        } else {
            assert!(TestAccountClient::new(env, acct).liens(fund).is_none());
        }
    }
    assert_eq!(pool.debt_units, sum_units);

    // INV-4c: exact subunit balance sheet conservation
    let u_sc = u_scale(env);
    let total_assets_num = i256(env, pool.cash)
        .mul(&u_sc)
        .add(&i256(env, pool.debt_units).mul(&i256(env, pool.index)));
    let nav_num = lp_nav_num(env, &pool);
    if total_assets_num >= pool.reserve_num {
        assert_eq!(nav_num.add(&pool.reserve_num), total_assets_num);
    } else {
        assert_eq!(nav_num, i256(env, 0));
    }

    pool.index
}

#[test]
fn accounting_fuzz_stateful_pool_and_multi_loan_conservation() {
    for seed in 1u64..=12u64 {
        let mut rng = XorShift64::new(seed.wrapping_mul(0x517CC1B727220A95));
        let env = Env::default();
        env.mock_all_auths();
        let mut ts = 1_000_000u64;
        env.ledger().set_timestamp(ts);

        let admin = Address::from_str(
            &env,
            "GBYLPYBNWUZAGVX5BJUI6M3SKNJSBWPP7MMJXPTKCWVKLA77WO2WGH6W",
        );
        let issuer = Address::from_str(
            &env,
            "GAE6ARJYOGCRI3W4I6T6I6ZKXEP5NDBOFFLRDDMTHD4VAB4BEFJJIVFO",
        );
        let lp1 = Address::generate(&env);
        let lp2 = Address::generate(&env);
        let liquidator = Address::generate(&env);

        let factory_id = env.register(TestFactory, ());
        let stable_reg = env.register_stellar_asset_contract_v2(admin.clone());
        let fund_reg = env.register_stellar_asset_contract_v2(issuer.clone());
        fund_reg.issuer().set_flag(IssuerFlags::RequiredFlag);
        fund_reg.issuer().set_flag(IssuerFlags::RevocableFlag);
        fund_reg.issuer().set_flag(IssuerFlags::ClawbackEnabledFlag);
        let stable = stable_reg.address();
        let fund = fund_reg.address();

        let feed_id = env.register(TestNavFeed, ());
        let feed = TestNavFeedClient::new(&env, &feed_id);
        let mut current_nav = T_SCALE;
        feed.set(&fund, &current_nav);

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
        market.set_asset(
            &admin,
            &default_asset_config(&env, fund.clone(), issuer.clone(), feed_id.clone()),
        );
        market.set_liquidator(&admin, &liquidator, &true);

        let fund_sac = StellarAssetClient::new(&env, &fund);
        let stable_sac = StellarAssetClient::new(&env, &stable);
        fund_sac.set_authorized(&liquidator, &true);
        stable_sac.mint(&lp1, &10_000_000_0000000);
        stable_sac.mint(&lp2, &10_000_000_0000000);
        stable_sac.mint(&liquidator, &20_000_000_0000000);

        let mut accounts: Vec<Address> = Vec::new();
        for _ in 0..3 {
            let a = env.register(TestAccount, ());
            TestFactoryClient::new(&env, &factory_id).mark(&a, &true);
            fund_sac.set_authorized(&a, &true);
            fund_sac.mint(&a, &2_000_000_0000000);
            stable_sac.mint(&a, &5_000_000_0000000);
            accounts.push(a);
        }

        // Initial LP liquidity
        market.deposit(&lp1, &2_000_000_0000000, &0);
        let mut prev_index =
            assert_pool_invariants(&env, &market_id, &stable, &fund, &accounts, R_SCALE);

        // Execute 35 randomized transitions per seed
        for _step in 0..35 {
            // Advance time randomly (0s, 1s, 60s, 3600s, or 43200s)
            let dt = match rng.next_u64() % 5 {
                0 => 0u64,
                1 => 1,
                2 => 60,
                3 => 3_600,
                _ => 43_200,
            };
            ts += dt;
            env.ledger().set_timestamp(ts);
            // Keep NAV refreshed periodically
            if rng.next_u64() % 3 == 0 {
                current_nav = rng.range(7_500_000, 11_000_000);
                feed.set(&fund, &current_nav);
            }

            let op = rng.next_u64() % 9;
            let acct = &accounts[(rng.next_u64() as usize) % accounts.len()];

            match op {
                0 => {
                    // LP deposit
                    let lp = if rng.next_u64() % 2 == 0 { &lp1 } else { &lp2 };
                    let amt = rng.range(10_000_0000000, 500_000_0000000);
                    let _ = market.try_deposit(lp, &amt, &0);
                }
                1 => {
                    // LP partial withdraw
                    let lp = if rng.next_u64() % 2 == 0 { &lp1 } else { &lp2 };
                    let bal = market.lp_balance(lp);
                    if bal > 10_000_0000000 {
                        let sh = rng.range(1_0000000, bal / 2);
                        let _ = market.try_withdraw(lp, &sh, &0);
                    }
                }
                2 => {
                    // Open loan
                    let bal = TokenClient::new(&env, &fund).balance(acct);
                    if bal >= 100_000_0000000 {
                        let pledge = rng.range(100_000_0000000, bal);
                        let draw = rng.range(10_000_0000000, 600_000_0000000);
                        let _ = market.try_open_loan(acct, &fund, &pledge, &draw);
                    }
                }
                3 => {
                    // Borrow more
                    if let Some(lid) = market.active_loan(acct) {
                        let draw = rng.range(1_000_0000000, 100_000_0000000);
                        let _ = market.try_borrow_more(&lid, &draw);
                    }
                }
                4 => {
                    // Add collateral
                    if let Some(lid) = market.active_loan(acct) {
                        let amt = rng.range(1_000_0000000, 50_000_0000000);
                        let _ = market.try_add_collateral(&lid, &amt, &CollateralMode::Owner);
                    }
                }
                5 => {
                    // Release collateral
                    if let Some(lid) = market.active_loan(acct) {
                        let amt = rng.range(1_000_0000000, 50_000_0000000);
                        let _ = market.try_release_collateral(&lid, &amt);
                    }
                }
                6 => {
                    // Partial or full repay
                    if let Some(lid) = market.active_loan(acct) {
                        let amt = rng.range(1_000_0000000, 300_000_0000000);
                        let _ = market.try_repay(&lid, acct, &amt, &RepayMode::Ordinary);
                    }
                }
                7 => {
                    // Repay and close
                    if let Some(lid) = market.active_loan(acct) {
                        let _ = market.try_repay_and_close(&lid, acct, &5_000_000_0000000);
                    }
                }
                _ => {
                    // Attempt foreclosure (sometimes after mild clawback)
                    if let Some(lid) = market.active_loan(acct) {
                        if rng.next_u64() % 4 == 0 {
                            let bal = TokenClient::new(&env, &fund).balance(acct);
                            if bal > 50_000_0000000 {
                                let claw = rng.range(10_000_0000000, bal / 4);
                                fund_sac.clawback(acct, &claw);
                            }
                        }
                        let _ = market.try_foreclose(&lid, &liquidator);
                    }
                }
            }

            prev_index =
                assert_pool_invariants(&env, &market_id, &stable, &fund, &accounts, prev_index);
        }

        // Clean shutdown: repay all remaining open loans, then drain all LP shares
        for acct in &accounts {
            if let Some(lid) = market.active_loan(acct) {
                market.repay_and_close(&lid, acct, &5_000_000_0000000);
            }
        }
        prev_index =
            assert_pool_invariants(&env, &market_id, &stable, &fund, &accounts, prev_index);

        for lp in [&lp1, &lp2] {
            let bal = market.lp_balance(lp);
            if bal > 0 {
                market.withdraw(lp, &bal, &0);
            }
        }
        let final_pool = read_pool(&env, &market_id);
        assert_eq!(final_pool.lp_supply, 0);
        assert_eq!(final_pool.debt_units, 0);
        assert_eq!(lp_nav_num(&env, &final_pool), i256(&env, 0));
        let _ = assert_pool_invariants(&env, &market_id, &stable, &fund, &accounts, prev_index);
    }
}

#[test]
fn foreclosure_math_fuzz_minimality_and_waterfall() {
    let env = Env::default();
    let mut rng = XorShift64::new(0x0F1E_1A2B_3C4D_5E6F);
    let u_sc = u_scale(&env);
    let zero = i256(&env, 0);

    for _ in 0..400 {
        let debt_target = match rng.next_u64() % 4 {
            0 => rng.range(1, 10_000),                             // dust
            1 => rng.range(10_000_0000000, 1_000_000_0000000),     // medium
            2 => rng.range(1_000_000_0000000, 50_000_000_0000000), // large
            _ => rng.range(100_0000000, 5_000_000_0000000),
        };
        let index = rng.range(R_SCALE, R_SCALE + R_SCALE / 2);
        let loan_units = (i256(&env, debt_target).mul(&u_sc).div(&i256(&env, index)))
            .to_i128()
            .unwrap()
            .max(1);
        let debt = debt_due(&env, loan_units, index).unwrap();
        if debt <= 0 || debt > MAX_AMOUNT / 2 {
            continue;
        }

        let nav = rng.range(100_000, 50_000_000); // 0.01 to 5.00
        let discount_bps = rng.range(0, 2000) as u32;
        let fee_bps = rng.range(0, 1000) as u32;
        let effective = match rng.next_u64() % 4 {
            0 => 0,                                              // full clawback
            1 => rng.range(1, 500_000_0000000),                  // often capped
            _ => rng.range(100_000_0000000, 20_000_000_0000000), // often uncapped
        };
        let existing_res = i256(&env, rng.range(0, 500_000_0000000)).mul(&u_sc);

        let rec = compute_foreclosure(
            &env,
            &ForeclosureInput {
                loan_units,
                index,
                effective,
                nav,
                discount_bps,
                fee_bps,
                existing_reserve_num: &existing_res,
            },
        )
        .unwrap();

        let payoff = rec.debt + rec.fee_due;
        assert_eq!(rec.debt, debt);
        assert!(rec.shares_sold <= effective);
        assert_eq!(rec.shares_sold + rec.shares_unsold, effective);
        assert!(rec.proceeds <= payoff);

        if rec.shares_sold < effective {
            // Uncapped sale: covers exact payoff with zero bad debt and minimal shares
            assert_eq!(rec.proceeds, payoff);
            assert_eq!(rec.bad_debt, 0);
            assert_eq!(rec.fee_collected, rec.fee_due);
            assert_eq!(rec.reserve_loss_num, zero);
            assert_eq!(rec.lp_loss_num, zero);
            if rec.shares_sold > 0 {
                // Selling 1 fewer share base unit must yield strictly less than payoff
                let prev_proceeds =
                    i256(&env, rec.shares_sold - 1).mul(&i256(&env, rec.price_to_liquidator));
                assert!(prev_proceeds < i256(&env, payoff).mul(&i256(&env, T_SCALE)));
            }
        } else if rec.bad_debt > 0 {
            // Capped bad-debt sale: never collects foreclosure fee; reserves absorb before LPs
            assert_eq!(rec.fee_collected, 0);
            assert!(rec.reserve_loss_num <= existing_res);
            if rec.lp_loss_num > zero {
                assert_eq!(rec.reserve_loss_num, existing_res);
            }
            let erased_debt_num = i256(&env, loan_units).mul(&i256(&env, index));
            let debt_paid_num = i256(&env, rec.debt - rec.bad_debt).mul(&u_sc);
            assert_eq!(
                rec.reserve_loss_num.add(&rec.lp_loss_num),
                erased_debt_num.sub(&debt_paid_num)
            );
        }
    }
}
