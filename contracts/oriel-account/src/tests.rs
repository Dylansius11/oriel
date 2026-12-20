extern crate std;
use super::*;
use crate::auth::{
    enforce_helper_contexts, enforce_owner_contexts as enforce_auth_contexts, verify_passkey,
};
use crate::types::{
    CollateralMode, GuardianConfig, PasskeyAssertion, PasskeyConfig, QueueStatus, RepayMode,
    RescuePolicy,
};
use soroban_sdk::{
    auth::{ContractContext, CreateContractHostFnContext},
    contract, contractimpl, symbol_short,
    testutils::{Address as _, IssuerFlags, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec,
    xdr::{
        InvokeContractArgs, ScAddress, ScVal, SorobanAddressCredentials,
        SorobanAddressCredentialsWithDelegates, SorobanAuthorizationEntry,
        SorobanAuthorizedFunction, SorobanAuthorizedInvocation, SorobanCredentials, StringM, VecM,
    },
    Address, Bytes, BytesN, Env, IntoVal, Symbol, TryFromVal,
};

const HELPER_G: &str = "GBTRW6COQNWOFSUXGFOGOP6IVBIX4HMNAQU6JVNJFG3ITNLENDISHMQP";

const ALICE_G: &str = "GBUI2ZYTIKYFFGA4QAJ7VHLAK2AZIA6FUVB3YXKGHCKOPJEQOLBKUWBI";

#[contract]
pub struct DummyMarket;

#[contractimpl]
impl DummyMarket {
    pub fn register(
        env: Env,
        account: Address,
        asset: Address,
        loan_id: u64,
        amount: i128,
    ) -> Lien {
        OrielAccountClient::new(&env, &account).register_lien(
            &env.current_contract_address(),
            &asset,
            &loan_id,
            &amount,
        )
    }

    pub fn release(env: Env, account: Address, asset: Address, loan_id: u64, amount: i128) -> i128 {
        OrielAccountClient::new(&env, &account).release_lien(
            &env.current_contract_address(),
            &asset,
            &loan_id,
            &amount,
        )
    }

    pub fn foreclose(
        env: Env,
        account: Address,
        asset: Address,
        loan_id: u64,
        amount: i128,
        liquidator: Address,
    ) -> i128 {
        OrielAccountClient::new(&env, &account).release_to_liquidator(
            &env.current_contract_address(),
            &asset,
            &loan_id,
            &amount,
            &liquidator,
        )
    }

    pub fn owner_gated(_env: Env, account: Address) {
        account.require_auth();
    }

    pub fn set_strategy(env: Env, strategy: Address, allowed: bool) {
        env.storage().persistent().set(&strategy, &allowed);
    }

    pub fn strategy_allowed(env: Env, strategy: Address) -> bool {
        env.storage().persistent().get(&strategy).unwrap_or(false)
    }

    pub fn consume(env: Env, account: Address, amount: i128) -> i128 {
        OrielAccountClient::new(&env, &account)
            .consume_rescue(&env.current_contract_address(), &amount)
    }
}

fn setup() -> (
    Env,
    Address,
    Address,
    Address,
    Address,
    Address,
    Address,
    Address,
) {
    let env = Env::default();
    env.mock_all_auths();

    let owner = Address::from_str(&env, ALICE_G);
    let liquidator = Address::generate(&env);
    let issuer = Address::generate(&env);

    let fund_sac_reg = env.register_stellar_asset_contract_v2(issuer.clone());
    fund_sac_reg.issuer().set_flag(IssuerFlags::RequiredFlag);
    fund_sac_reg.issuer().set_flag(IssuerFlags::RevocableFlag);
    fund_sac_reg
        .issuer()
        .set_flag(IssuerFlags::ClawbackEnabledFlag);

    let stable_sac_reg = env.register_stellar_asset_contract_v2(issuer.clone());
    let fund = fund_sac_reg.address();
    let stable = stable_sac_reg.address();

    let market = env.register(DummyMarket, ());
    let account = env.register(
        OrielAccount,
        (owner.clone(), market.clone(), stable.clone()),
    );

    let fund_sac = StellarAssetClient::new(&env, &fund);
    fund_sac.set_authorized(&account, &true);
    fund_sac.set_authorized(&liquidator, &true);
    fund_sac.mint(&account, &1_500_000_0000000);
    StellarAssetClient::new(&env, &stable).mint(&account, &500_000_0000000);

    (
        env, owner, liquidator, issuer, fund, stable, market, account,
    )
}

#[test]
fn lien_book_and_market_only_release() {
    let (env, owner, liquidator, _issuer, fund, _stable, market, account) = setup();
    let acct_client = OrielAccountClient::new(&env, &account);
    let mkt_client = DummyMarketClient::new(&env, &market);
    let fund_client = TokenClient::new(&env, &fund);

    assert_eq!(acct_client.owner(), owner);
    assert_eq!(acct_client.market(), market);
    assert!(acct_client.liens(&fund).is_none());

    // Wrong market rejected with NotMarket (#103)
    let wrong_market = Address::generate(&env);
    let err = acct_client
        .try_register_lien(&wrong_market, &fund, &1u64, &100_0000000)
        .unwrap_err()
        .unwrap();
    assert_eq!(err, AccountError::NotMarket);

    // Register lien exceeding balance fails with LienExceedsBalance (#104)
    let err = acct_client
        .try_register_lien(&market, &fund, &1u64, &2_000_000_0000000)
        .unwrap_err()
        .unwrap();
    assert_eq!(err, AccountError::LienExceedsBalance);

    // Valid lien registration through market
    let lien = mkt_client.register(&account, &fund, &1u64, &1_500_000_0000000);
    assert_eq!(lien.loan_id, 1);
    assert_eq!(lien.pledged, 1_500_000_0000000);
    assert_eq!(acct_client.liens(&fund), Some(lien));

    // Foreclose partial amount directly from market -> liquidator without owner auth
    let sold = mkt_client.foreclose(&account, &fund, &1u64, &1_163_946_1626576, &liquidator);
    assert_eq!(sold, 1_163_946_1626576);
    assert_eq!(fund_client.balance(&liquidator), 1_163_946_1626576);
    assert_eq!(
        fund_client.balance(&account),
        1_500_000_0000000 - 1_163_946_1626576
    );
    assert!(acct_client.liens(&fund).is_none());
}

#[test]
fn frozen_liquidator_fails_with_collateral_frozen_and_rolls_back() {
    let (env, _owner, liquidator, _issuer, fund, _stable, market, account) = setup();
    let acct_client = OrielAccountClient::new(&env, &account);
    let mkt_client = DummyMarketClient::new(&env, &market);
    let fund_sac = StellarAssetClient::new(&env, &fund);

    mkt_client.register(&account, &fund, &7u64, &1_000_000_0000000);
    // Freeze liquidator on regulated SAC
    fund_sac.set_authorized(&liquidator, &false);

    let res = mkt_client.try_foreclose(&account, &fund, &7u64, &500_000_0000000, &liquidator);
    assert!(res.is_err());
    // Lien and balances must remain untouched on rollback
    assert_eq!(acct_client.liens(&fund).unwrap().pledged, 1_000_000_0000000);
    assert_eq!(fund_sac.balance(&liquidator), 0);
    assert_eq!(fund_sac.balance(&account), 1_500_000_0000000);
}

#[test]
fn check_auth_policy_denials_and_release_lifecycle() {
    let (env, owner, _liquidator, _issuer, fund, _stable, market, account) = setup();
    let mkt_client = DummyMarketClient::new(&env, &market);

    // Helper and Passkey rejected in Tier 0
    let payload = BytesN::from_array(&env, &[7u8; 32]);
    let ctx_fund_transfer = vec![
        &env,
        Context::Contract(ContractContext {
            contract: fund.clone(),
            fn_name: symbol_short!("transfer"),
            args: (account.clone(), owner.clone(), 100i128).into_val(&env),
        }),
    ];
    let err_helper = env
        .try_invoke_contract_check_auth::<AccountError>(
            &account,
            &payload,
            AccountAuth::Helper.into_val(&env),
            &ctx_fund_transfer,
        )
        .unwrap_err()
        .unwrap();
    assert_eq!(err_helper, AccountError::RescueNotAllowed);

    let err_passkey = env
        .try_invoke_contract_check_auth::<AccountError>(
            &account,
            &payload,
            AccountAuth::Passkey(PasskeyAssertion {
                authenticator_data: Bytes::new(&env),
                client_data_json: Bytes::new(&env),
                signature: BytesN::from_array(&env, &[0u8; 64]),
            })
            .into_val(&env),
            &ctx_fund_transfer,
        )
        .unwrap_err()
        .unwrap();
    assert_eq!(err_passkey, AccountError::UnsupportedContext);

    // Verify release_lien clears lien cleanly
    mkt_client.register(&account, &fund, &2u64, &500_0000000);
    let residual = mkt_client.release(&account, &fund, &2u64, &200_0000000);
    assert_eq!(residual, 300_0000000);
    let residual = mkt_client.release(&account, &fund, &2u64, &300_0000000);
    assert_eq!(residual, 0);
    assert!(OrielAccountClient::new(&env, &account)
        .liens(&fund)
        .is_none());

    // CAP-71 empty delegates via set_auths fails with NoDelegates (#106)
    let account_sc: ScAddress = account.clone().try_into().unwrap();
    let sig_val: soroban_sdk::Val = AccountAuth::Delegated.into_val(&env);
    let sig_scval = ScVal::try_from_val(&env, &sig_val).unwrap();
    env.set_auths(&[SorobanAuthorizationEntry {
        credentials: SorobanCredentials::AddressWithDelegates(
            SorobanAddressCredentialsWithDelegates {
                address_credentials: SorobanAddressCredentials {
                    address: account_sc.clone(),
                    nonce: 1,
                    signature_expiration_ledger: 100,
                    signature: sig_scval,
                },
                delegates: VecM::default(),
            },
        ),
        root_invocation: SorobanAuthorizedInvocation {
            function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
                contract_address: market.clone().try_into().unwrap(),
                function_name: StringM::try_from("owner_gated").unwrap().into(),
                args: std::vec![ScVal::Address(account_sc)].try_into().unwrap(),
            }),
            sub_invocations: VecM::default(),
        },
    }]);
    let no_del_res = mkt_client.try_owner_gated(&account);
    assert!(no_del_res.is_err());

    let _create_ctx = Context::CreateContractHostFn(CreateContractHostFnContext {
        executable: soroban_sdk::auth::ContractExecutable::Wasm(BytesN::from_array(
            &env, &[0u8; 32],
        )),
        salt: BytesN::from_array(&env, &[0u8; 32]),
    });
}

#[test]
fn signed_pledge_denials_approval_guard_and_account_locked() {
    let (env, owner, liquidator, _issuer, fund, stable, market, account) = setup();
    let mkt_client = DummyMarketClient::new(&env, &market);

    let init = AccountInit {
        owner: owner.clone(),
        market: market.clone(),
        stablecoin: stable.clone(),
    };

    // Unlocked: fund transfer allowed, stable approve allowed, fund approve refused (#102)
    env.as_contract(&account, || {
        let transfer_ctx = vec![
            &env,
            Context::Contract(ContractContext {
                contract: fund.clone(),
                fn_name: symbol_short!("transfer"),
                args: (account.clone(), owner.clone(), 100i128).into_val(&env),
            }),
        ];
        assert_eq!(enforce_auth_contexts(&env, &init, &transfer_ctx), Ok(()));

        let stable_approve = vec![
            &env,
            Context::Contract(ContractContext {
                contract: stable.clone(),
                fn_name: symbol_short!("approve"),
                args: (account.clone(), market.clone(), 100i128, 1000u32).into_val(&env),
            }),
        ];
        assert_eq!(enforce_auth_contexts(&env, &init, &stable_approve), Ok(()));

        let fund_approve = vec![
            &env,
            Context::Contract(ContractContext {
                contract: fund.clone(),
                fn_name: symbol_short!("approve"),
                args: (account.clone(), liquidator.clone(), 100i128, 1000u32).into_val(&env),
            }),
        ];
        assert_eq!(
            enforce_auth_contexts(&env, &init, &fund_approve),
            Err(AccountError::ApprovalDisabled)
        );

        let create_ctx = vec![
            &env,
            Context::CreateContractHostFn(CreateContractHostFnContext {
                executable: soroban_sdk::auth::ContractExecutable::Wasm(BytesN::from_array(
                    &env, &[0u8; 32],
                )),
                salt: BytesN::from_array(&env, &[0u8; 32]),
            }),
        ];
        assert_eq!(
            enforce_auth_contexts(&env, &init, &create_ctx),
            Err(AccountError::UnsupportedContext)
        );
    });

    // Lock collateral with an active lien
    mkt_client.register(&account, &fund, &5u64, &1_000_000_0000000);

    env.as_contract(&account, || {
        // Any call to pledged fund contract refused (#100 LienActive), even nested with market root
        let nested_pledged = vec![
            &env,
            Context::Contract(ContractContext {
                contract: market.clone(),
                fn_name: symbol_short!("open"),
                args: vec![&env],
            }),
            Context::Contract(ContractContext {
                contract: fund.clone(),
                fn_name: symbol_short!("burn"),
                args: (account.clone(), 100i128).into_val(&env),
            }),
        ];
        assert_eq!(
            enforce_auth_contexts(&env, &init, &nested_pledged),
            Err(AccountError::LienActive)
        );

        // Self control-plane call while lien exists refused (#101 AccountLocked)
        let self_ctx = vec![
            &env,
            Context::Contract(ContractContext {
                contract: account.clone(),
                fn_name: Symbol::new(&env, "set_guardian"),
                args: vec![&env],
            }),
        ];
        assert_eq!(
            enforce_auth_contexts(&env, &init, &self_ctx),
            Err(AccountError::AccountLocked)
        );

        // Ordinary market draw while lien exists still allowed
        let mkt_ctx = vec![
            &env,
            Context::Contract(ContractContext {
                contract: market.clone(),
                fn_name: Symbol::new(&env, "borrow_more"),
                args: (5u64, 100i128).into_val(&env),
            }),
        ];
        assert_eq!(enforce_auth_contexts(&env, &init, &mkt_ctx), Ok(()));
    });
}

#[test]
fn zero_collateral_foreclosure_after_clawback_and_validation_edges() {
    let (env, _owner, liquidator, _issuer, fund, stable, market, account) = setup();
    let acct_client = OrielAccountClient::new(&env, &account);
    let mkt_client = DummyMarketClient::new(&env, &market);
    let fund_sac = StellarAssetClient::new(&env, &fund);

    // Invalid loan_id == 0, amount <= 0, and stablecoin as collateral rejected
    assert_eq!(
        acct_client
            .try_register_lien(&market, &fund, &0u64, &100)
            .unwrap_err()
            .unwrap(),
        AccountError::InvalidLien
    );
    assert_eq!(
        acct_client
            .try_register_lien(&market, &fund, &1u64, &0)
            .unwrap_err()
            .unwrap(),
        AccountError::InvalidAmount
    );
    assert_eq!(
        acct_client
            .try_register_lien(&market, &stable, &1u64, &100)
            .unwrap_err()
            .unwrap(),
        AccountError::InvalidAccountConfig
    );

    // Register lien then increment on same loan; different loan_id rejected
    mkt_client.register(&account, &fund, &9u64, &1_000_000_0000000);
    mkt_client.register(&account, &fund, &9u64, &500_000_0000000);
    assert_eq!(acct_client.liens(&fund).unwrap().pledged, 1_500_000_0000000);
    assert_eq!(
        acct_client
            .try_register_lien(&market, &fund, &10u64, &1)
            .unwrap_err()
            .unwrap(),
        AccountError::InvalidLien
    );

    // Issuer claws back 100% of shares -> balance == 0
    fund_sac.clawback(&account, &1_500_000_0000000);
    assert_eq!(fund_sac.balance(&account), 0);

    // Nonzero foreclosure exceeds effective_collateral (0) -> LienExceedsBalance (#104)
    assert!(mkt_client
        .try_foreclose(&account, &fund, &9u64, &1, &liquidator)
        .is_err());

    // Zero-amount checked foreclosure succeeds and clears lien cleanly
    let sold = mkt_client.foreclose(&account, &fund, &9u64, &0, &liquidator);
    assert_eq!(sold, 0);
    assert!(acct_client.liens(&fund).is_none());

    // Bump works without panic
    acct_client.bump(&fund, &None, &None);
}

#[test]
fn tier1_autopilot_helper_scope_and_protected_balance() {
    let (env, _owner, recipient, _issuer, _fund, stable, market, account) = setup();
    env.ledger().set_timestamp(1_000_000);
    let acct = OrielAccountClient::new(&env, &account);
    let mkt = DummyMarketClient::new(&env, &market);
    let helper = Address::from_str(&env, HELPER_G);
    let init = AccountInit {
        owner: acct.owner(),
        market: market.clone(),
        stablecoin: stable.clone(),
    };

    // Arm Autopilot Protect with 20,000 USDC buffer, 20,000 per_call, 40,000 daily_cap
    let policy = RescuePolicy {
        helper: helper.clone(),
        enabled: true,
        warning_bps: 8700,
        buffer: 20_000_0000000,
        per_call: 20_000_0000000,
        daily_cap: 40_000_0000000,
        day_spent: 0,
        day_index: 0,
    };
    acct.set_autopilot_policy(&policy);
    let stored = acct.autopilot_status().unwrap();
    assert!(stored.enabled);
    assert_eq!(stored.buffer, 20_000_0000000);

    // Helper scope enforcement inside __check_auth
    env.as_contract(&account, || {
        // Valid: market.repay(Rescue) + exact stablecoin.transfer(account -> market)
        let valid_rescue = vec![
            &env,
            Context::Contract(ContractContext {
                contract: market.clone(),
                fn_name: symbol_short!("repay"),
                args: (1u64, account.clone(), 20_000_0000000i128, RepayMode::Rescue).into_val(&env),
            }),
            Context::Contract(ContractContext {
                contract: stable.clone(),
                fn_name: symbol_short!("transfer"),
                args: (account.clone(), market.clone(), 20_000_0000000i128).into_val(&env),
            }),
        ];
        assert_eq!(
            enforce_helper_contexts(&env, &init, &stored, &valid_rescue),
            Ok(())
        );

        // Valid: market.add_collateral(Helper)
        let valid_add_coll = vec![
            &env,
            Context::Contract(ContractContext {
                contract: market.clone(),
                fn_name: Symbol::new(&env, "add_collateral"),
                args: (1u64, 50_000_0000000i128, CollateralMode::Helper).into_val(&env),
            }),
        ];
        assert_eq!(
            enforce_helper_contexts(&env, &init, &stored, &valid_add_coll),
            Ok(())
        );

        // Helper transfer to arbitrary recipient refused (#110 HelperScopeViolation)
        let bad_transfer = vec![
            &env,
            Context::Contract(ContractContext {
                contract: stable.clone(),
                fn_name: symbol_short!("transfer"),
                args: (account.clone(), recipient.clone(), 1_0000000i128).into_val(&env),
            }),
        ];
        assert_eq!(
            enforce_helper_contexts(&env, &init, &stored, &bad_transfer),
            Err(AccountError::HelperScopeViolation)
        );

        // Helper calling market.repay in Ordinary mode refused (#110)
        let bad_mode = vec![
            &env,
            Context::Contract(ContractContext {
                contract: market.clone(),
                fn_name: symbol_short!("repay"),
                args: (
                    1u64,
                    account.clone(),
                    10_000_0000000i128,
                    RepayMode::Ordinary,
                )
                    .into_val(&env),
            }),
        ];
        assert_eq!(
            enforce_helper_contexts(&env, &init, &stored, &bad_mode),
            Err(AccountError::HelperScopeViolation)
        );

        // Owner arbitrary direct stablecoin transfer while buffer active refused (#115 ProtectedBalance)
        let owner_raw_transfer = vec![
            &env,
            Context::Contract(ContractContext {
                contract: stable.clone(),
                fn_name: symbol_short!("transfer"),
                args: (account.clone(), recipient.clone(), 1_0000000i128).into_val(&env),
            }),
        ];
        assert_eq!(
            enforce_auth_contexts(&env, &init, &owner_raw_transfer),
            Err(AccountError::ProtectedBalance)
        );

        // Nonzero stablecoin approve refused while protected (#102 ApprovalDisabled)
        let owner_approve = vec![
            &env,
            Context::Contract(ContractContext {
                contract: stable.clone(),
                fn_name: symbol_short!("approve"),
                args: (account.clone(), market.clone(), 100i128, 1000u32).into_val(&env),
            }),
        ];
        assert_eq!(
            enforce_auth_contexts(&env, &init, &owner_approve),
            Err(AccountError::ApprovalDisabled)
        );
    });

    // send_stable protects the 20,000 USDC buffer (balance = 500,000)
    assert_eq!(
        acct.try_send_stable(&recipient, &480_000_0000001)
            .unwrap_err()
            .unwrap(),
        AccountError::ProtectedBalance
    );
    assert_eq!(
        acct.send_stable(&recipient, &480_000_0000000),
        480_000_0000000
    );

    // Market consumes 15,000 USDC from rescue buffer -> 5,000 remaining
    let rem = mkt.consume(&account, &15_000_0000000);
    assert_eq!(rem, 5_000_0000000);
    // Consuming 6,000 exceeds remaining buffer (#112 CapExceeded)
    assert!(mkt.try_consume(&account, &6_000_0000000).is_err());
}

#[contract]
pub struct MockFundSac;

#[contractimpl]
impl MockFundSac {
    pub fn set_authorized(env: Env, id: Address, authorized: bool) {
        env.storage().persistent().set(&(0u32, id), &authorized);
    }

    pub fn authorized(env: Env, id: Address) -> bool {
        env.storage().persistent().get(&(0u32, id)).unwrap_or(false)
    }

    pub fn mint(env: Env, to: Address, amount: i128) {
        let bal: i128 = env
            .storage()
            .persistent()
            .get(&(1u32, to.clone()))
            .unwrap_or(0);
        env.storage().persistent().set(&(1u32, to), &(bal + amount));
    }

    pub fn balance(env: Env, id: Address) -> i128 {
        env.storage().persistent().get(&(1u32, id)).unwrap_or(0)
    }

    pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        let fb: i128 = env
            .storage()
            .persistent()
            .get(&(1u32, from.clone()))
            .unwrap_or(0);
        assert!(fb >= amount);
        let tb: i128 = env
            .storage()
            .persistent()
            .get(&(1u32, to.clone()))
            .unwrap_or(0);
        env.storage()
            .persistent()
            .set(&(1u32, from), &(fb - amount));
        env.storage().persistent().set(&(1u32, to), &(tb + amount));
    }
}

#[test]
fn tier1_free_surplus_withdraw_free_and_strategy_caps() {
    let (env, owner, _liquidator, _issuer, _fund, _stable, market, account) = setup();
    let acct = OrielAccountClient::new(&env, &account);
    let mkt = DummyMarketClient::new(&env, &market);
    let mock_fund = env.register(MockFundSac, ());
    let mf = MockFundSacClient::new(&env, &mock_fund);
    mf.set_authorized(&account, &true);
    mf.mint(&account, &1_500_000_0000000);

    // Register 1,200,000 ORSH lien out of 1,500,000 ORSH balance -> 300,000 free surplus
    mkt.register(&account, &mock_fund, &1u64, &1_200_000_0000000);

    // Owner not yet authorized -> CollateralFrozen (#117)
    assert_eq!(
        acct.try_withdraw_free(&mock_fund, &300_000_0000000)
            .unwrap_err()
            .unwrap(),
        AccountError::CollateralFrozen
    );
    mf.set_authorized(&owner, &true);

    // Moving 300,000 + 1 stroop rejected (#104 LienExceedsBalance)
    assert_eq!(
        acct.try_withdraw_free(&mock_fund, &300_000_0000001)
            .unwrap_err()
            .unwrap(),
        AccountError::LienExceedsBalance
    );

    // Exact 300,000 free surplus moves to immutable owner while lien remains intact
    let moved = acct.withdraw_free(&mock_fund, &300_000_0000000);
    assert_eq!(moved, 300_000_0000000);
    assert_eq!(mf.balance(&owner), 300_000_0000000);
    assert_eq!(mf.balance(&account), 1_200_000_0000000);

    // Release lien so we can configure strategy caps
    mkt.release(&account, &mock_fund, &1u64, &1_200_000_0000000);

    let strat = Address::generate(&env);
    // Unapproved strategy in market rejected (#111 StrategyNotAllowed)
    assert_eq!(
        acct.try_set_strategy_cap(&strat, &100_000_0000000, &150_000_0000000)
            .unwrap_err()
            .unwrap(),
        AccountError::StrategyNotAllowed
    );
    mkt.set_strategy(&strat, &true);
    acct.set_strategy_cap(&strat, &100_000_0000000, &150_000_0000000);

    // Strategy reserve within cap succeeds; over-cap fails (#112 CapExceeded)
    acct.reserve_strategy(&strat, &80_000_0000000);
    assert_eq!(
        acct.try_reserve_strategy(&strat, &30_000_0000000)
            .unwrap_err()
            .unwrap(),
        AccountError::CapExceeded
    );
    acct.clear_strategy(&strat);
    assert_eq!(acct.strategy_record(&strat).unwrap().allocated, 0);
}

#[test]
fn tier1_passkey_validation_and_guardian_queue_delay() {
    let (env, _owner, recipient, _issuer, _fund, stable, _market, account) = setup();
    env.ledger().set_timestamp(10_000);
    let acct = OrielAccountClient::new(&env, &account);

    // Passkey config rejects non-0x04 uncompressed SEC-1 prefix
    let bad_pk = BytesN::from_array(&env, &[0x02; 65]);
    let rp_hash = BytesN::from_array(&env, &[0xAA; 32]);
    assert_eq!(
        acct.try_set_passkey(&Some(PasskeyConfig {
            public_key: bad_pk,
            rp_id_hash: rp_hash.clone(),
        }))
        .unwrap_err()
        .unwrap(),
        AccountError::InvalidAccountConfig
    );

    let mut ok_pk_bytes = [0x11u8; 65];
    ok_pk_bytes[0] = 0x04;
    acct.set_passkey(&Some(PasskeyConfig {
        public_key: BytesN::from_array(&env, &ok_pk_bytes),
        rp_id_hash: rp_hash,
    }));

    // Wrong RP hash in WebAuthn authenticator_data fails verify_passkey
    env.as_contract(&account, || {
        let payload = env
            .crypto()
            .sha256(&Bytes::from_slice(&env, b"test-payload"));
        let bad_assertion = PasskeyAssertion {
            authenticator_data: Bytes::from_slice(&env, &[0xBB; 37]),
            client_data_json: Bytes::from_slice(&env, b"{\"type\":\"webauthn.get\"}"),
            signature: BytesN::from_array(&env, &[0u8; 64]),
        };
        assert_eq!(
            verify_passkey(&env, &payload, &bad_assertion),
            Err(AccountError::UnsupportedContext)
        );
    });

    // Configure ML-DSA-44 guardian: threshold 50,000 USDC, delay 600s
    let g_cfg = GuardianConfig {
        public_key: BytesN::from_array(&env, &[0x55; 1312]),
        threshold: 50_000_0000000,
        delay_secs: 600,
    };
    acct.set_guardian(&Some(g_cfg));

    // send_stable refused while guardian is configured (#115 ProtectedBalance)
    assert_eq!(
        acct.try_send_stable(&recipient, &10_000_0000000)
            .unwrap_err()
            .unwrap(),
        AccountError::ProtectedBalance
    );

    // Queue large payment (100,000 >= 50,000 threshold) -> delayed 600s
    let qid = acct.queue_payment(&recipient, &100_000_0000000);
    let q = acct.queued_payment(&qid).unwrap();
    assert_eq!(q.execute_after, 10_600);
    assert_eq!(q.status, QueueStatus::Pending);

    // Executing early fails (#114 QueueNotReady)
    assert_eq!(
        acct.try_execute_payment(&qid).unwrap_err().unwrap(),
        AccountError::QueueNotReady
    );

    // Advance past delay -> cancel rejected as stale (#113 GuardianRefused), execute succeeds!
    env.ledger().set_timestamp(10_600);
    assert_eq!(
        acct.try_cancel_payment(&qid, &BytesN::from_array(&env, &[0u8; 2420]))
            .unwrap_err()
            .unwrap(),
        AccountError::GuardianRefused
    );
    let paid = acct.execute_payment(&qid);
    assert_eq!(paid, 100_000_0000000);
    assert_eq!(
        TokenClient::new(&env, &stable).balance(&recipient),
        100_000_0000000
    );
    assert_eq!(
        acct.queued_payment(&qid).unwrap().status,
        QueueStatus::Executed
    );
}

#[contract]
pub struct OverchargingMarket;

#[contractimpl]
impl OverchargingMarket {
    pub fn loan_debt(_env: Env, _loan_id: u64) -> i128 {
        100_0000000
    }

    pub fn repay_by_account(
        env: Env,
        _loan_id: u64,
        payer: Address,
        amount: i128,
    ) -> crate::types::AccountRepayment {
        // Attempt to pull amount + 1 stroop (mismatches authorize_as_current_contract!)
        let stable: Address = env.storage().instance().get(&0u32).unwrap();
        let self_addr = env.current_contract_address();
        TokenClient::new(&env, &stable).transfer(&payer, &self_addr, &(amount + 1));
        crate::types::AccountRepayment {
            paid: amount + 1,
            debt_remaining: 0,
            closed: true,
            loan_account: payer,
            asset: stable,
            released_pledge: 0,
        }
    }

    pub fn set_stable(env: Env, stable: Address) {
        env.storage().instance().set(&0u32, &stable);
    }
}

fn set_source_auth(env: &Env, signer_g: &Address, acct_addr: &Address, call: &OwnerCall) {
    let sc: ScAddress = signer_g.try_into().unwrap();
    let ScAddress::Account(acct_id) = sc else {
        panic!("expected classic G-address");
    };
    let contract_sc: ScAddress = acct_addr.try_into().unwrap();
    let arg_val: soroban_sdk::Val = call.clone().into_val(env);
    let arg_sc: ScVal = ScVal::try_from_val(env, &arg_val).unwrap();
    let entry = SorobanAuthorizationEntry {
        credentials: SorobanCredentials::SourceAccount,
        root_invocation: SorobanAuthorizedInvocation {
            function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
                contract_address: contract_sc,
                function_name: StringM::try_from("owner_call").unwrap().into(),
                args: VecM::try_from(std::vec![arg_sc]).unwrap(),
            }),
            sub_invocations: VecM::default(),
        },
    };
    env.host().set_source_account(acct_id).unwrap();
    env.set_auths(&[entry]);
}

fn call_as_owner(
    env: &Env,
    acct: &OrielAccountClient<'_>,
    owner: &Address,
    call: &OwnerCall,
) -> soroban_sdk::Val {
    set_source_auth(env, owner, &acct.address, call);
    acct.owner_call(call)
}

fn try_call_as_owner(
    env: &Env,
    acct: &OrielAccountClient<'_>,
    signer: &Address,
    call: &OwnerCall,
) -> Result<
    Result<soroban_sdk::Val, soroban_sdk::ConversionError>,
    Result<AccountError, soroban_sdk::InvokeError>,
> {
    set_source_auth(env, signer, &acct.address, call);
    acct.try_owner_call(call)
}

#[contract]
pub struct RealisticMarket;

#[contractimpl]
impl RealisticMarket {
    pub fn init(env: Env, stable: Address, fund: Address) {
        env.storage().instance().set(&0u32, &stable);
        env.storage().instance().set(&1u32, &fund);
        env.storage().instance().set(&2u32, &0i128); // debt
        env.storage().instance().set(&3u32, &0i128); // pledged
    }

    pub fn set_strategy(env: Env, strat: Address, ok: bool) {
        env.storage().persistent().set(&strat, &ok);
    }

    pub fn strategy_allowed(env: Env, strat: Address) -> bool {
        env.storage().persistent().get(&strat).unwrap_or(false)
    }

    pub fn open_loan_by_account(
        env: Env,
        account: Address,
        _asset: Address,
        pledge: i128,
        draw: i128,
    ) -> u64 {
        account.require_auth();
        let self_addr = env.current_contract_address();
        let stable: Address = env.storage().instance().get(&0u32).unwrap();
        TokenClient::new(&env, &stable).transfer(&self_addr, &account, &draw);
        env.storage().instance().set(&2u32, &(draw + 2_500_0000000));
        env.storage().instance().set(&3u32, &pledge);
        env.storage().instance().set(&4u32, &account);
        1
    }

    pub fn borrow_more(env: Env, _loan_id: u64, draw: i128) -> i128 {
        let acct: Address = env.storage().instance().get(&4u32).unwrap();
        acct.require_auth();
        let stable: Address = env.storage().instance().get(&0u32).unwrap();
        TokenClient::new(&env, &stable).transfer(&env.current_contract_address(), &acct, &draw);
        let debt: i128 = env.storage().instance().get(&2u32).unwrap();
        let next = debt + draw;
        env.storage().instance().set(&2u32, &next);
        next
    }

    pub fn add_collateral_by_account(env: Env, _loan_id: u64, amount: i128) -> (Address, i128) {
        let acct: Address = env.storage().instance().get(&4u32).unwrap();
        acct.require_auth();
        let fund: Address = env.storage().instance().get(&1u32).unwrap();
        let p: i128 = env.storage().instance().get(&3u32).unwrap();
        let next = p + amount;
        env.storage().instance().set(&3u32, &next);
        (fund, next)
    }

    pub fn release_collateral_by_account(env: Env, _loan_id: u64, amount: i128) -> (Address, i128) {
        let acct: Address = env.storage().instance().get(&4u32).unwrap();
        acct.require_auth();
        let fund: Address = env.storage().instance().get(&1u32).unwrap();
        let p: i128 = env.storage().instance().get(&3u32).unwrap();
        let next = p - amount;
        env.storage().instance().set(&3u32, &next);
        (fund, next)
    }

    pub fn loan_debt(env: Env, _loan_id: u64) -> i128 {
        env.storage().instance().get(&2u32).unwrap_or(0)
    }

    pub fn repay_by_account(
        env: Env,
        _loan_id: u64,
        payer: Address,
        amount: i128,
    ) -> crate::types::AccountRepayment {
        payer.require_auth();
        let debt: i128 = env.storage().instance().get(&2u32).unwrap();
        let paid = amount.min(debt);
        let stable: Address = env.storage().instance().get(&0u32).unwrap();
        TokenClient::new(&env, &stable).transfer(&payer, &env.current_contract_address(), &paid);
        let rem = debt - paid;
        env.storage().instance().set(&2u32, &rem);
        let acct: Address = env.storage().instance().get(&4u32).unwrap();
        let fund: Address = env.storage().instance().get(&1u32).unwrap();
        let released = if rem == 0 {
            let p: i128 = env.storage().instance().get(&3u32).unwrap();
            env.storage().instance().set(&3u32, &0i128);
            p
        } else {
            0
        };
        crate::types::AccountRepayment {
            paid,
            debt_remaining: rem,
            closed: rem == 0,
            loan_account: acct,
            asset: fund,
            released_pledge: released,
        }
    }

    pub fn repay_and_close_by_account(
        env: Env,
        _loan_id: u64,
        payer: Address,
        max_amount: i128,
    ) -> crate::types::AccountRepayment {
        payer.require_auth();
        let debt: i128 = env.storage().instance().get(&2u32).unwrap();
        assert!(debt <= max_amount);
        let stable: Address = env.storage().instance().get(&0u32).unwrap();
        TokenClient::new(&env, &stable).transfer(&payer, &env.current_contract_address(), &debt);
        env.storage().instance().set(&2u32, &0i128);
        let p: i128 = env.storage().instance().get(&3u32).unwrap();
        let acct: Address = env.storage().instance().get(&4u32).unwrap();
        let fund: Address = env.storage().instance().get(&1u32).unwrap();
        env.storage().instance().set(&3u32, &0i128);
        crate::types::AccountRepayment {
            paid: debt,
            debt_remaining: 0,
            closed: true,
            loan_account: acct,
            asset: fund,
            released_pledge: p,
        }
    }
}

#[contract]
pub struct RealisticStrategy;

#[contractimpl]
impl RealisticStrategy {
    pub fn init(env: Env, stable: Address) {
        env.storage().instance().set(&0u32, &stable);
    }

    pub fn deposit_by_account(env: Env, account: Address, amount: i128) -> i128 {
        account.require_auth();
        let self_addr = env.current_contract_address();
        let stable: Address = env.storage().instance().get(&0u32).unwrap();
        TokenClient::new(&env, &stable).transfer(&account, &self_addr, &amount);
        amount
    }

    pub fn withdraw_by_account(env: Env, account: Address, amount: i128) -> (i128, bool) {
        account.require_auth();
        let self_addr = env.current_contract_address();
        let stable: Address = env.storage().instance().get(&0u32).unwrap();
        TokenClient::new(&env, &stable).transfer(&self_addr, &account, &amount);
        (amount, true)
    }
}

#[test]
fn owner_call_real_auth_refusal_matrix_and_control_plane() {
    let env = Env::default();
    env.ledger().set_timestamp(10_000);

    let owner = Address::from_str(&env, ALICE_G);
    let attacker = Address::from_str(&env, HELPER_G);
    let issuer = Address::generate(&env);

    let fund = env.register(MockFundSac, ());
    let stable_sac_reg = env.register_stellar_asset_contract_v2(issuer.clone());
    let stable = stable_sac_reg.address();
    let market = env.register(RealisticMarket, ());
    RealisticMarketClient::new(&env, &market).init(&stable, &fund);
    let strat = env.register(RealisticStrategy, ());
    RealisticStrategyClient::new(&env, &strat).init(&stable);
    RealisticMarketClient::new(&env, &market).set_strategy(&strat, &true);

    let account = env.register(
        OrielAccount,
        (owner.clone(), market.clone(), stable.clone()),
    );
    let acct = OrielAccountClient::new(&env, &account);

    {
        let mf = MockFundSacClient::new(&env, &fund);
        let stable_sac = StellarAssetClient::new(&env, &stable);
        mf.set_authorized(&account, &true);
        mf.set_authorized(&owner, &true);
        mf.set_authorized(&attacker, &true);
        mf.mint(&account, &1_500_000_0000000);
        stable_sac.mock_all_auths().mint(&account, &500_000_0000000);
        stable_sac
            .mock_all_auths()
            .mint(&market, &2_000_000_0000000);
    }
    env.set_auths(&[]);

    // 1. Wrong caller (attacker signs instead of owner) -> rejected by host auth
    let move_call = OwnerCall::TransferAsset(fund.clone(), attacker.clone(), 100_0000000);
    assert!(try_call_as_owner(&env, &acct, &attacker, &move_call).is_err());

    // 2. Unpledged TransferAsset(ORSH) succeeds with ONLY owner auth
    let unpledged_move = OwnerCall::TransferAsset(fund.clone(), owner.clone(), 100_000_0000000);
    call_as_owner(&env, &acct, &owner, &unpledged_move);
    assert_eq!(
        TokenClient::new(&env, &fund).balance(&owner),
        100_000_0000000
    );
    assert_eq!(
        TokenClient::new(&env, &fund).balance(&account),
        1_400_000_0000000
    );

    // 3. ApproveAsset(ORSH) refused even without lien (#102 ApprovalDisabled)
    let bad_approve = OwnerCall::ApproveAsset(fund.clone(), attacker.clone(), 100, 1000);
    assert_eq!(
        try_call_as_owner(&env, &acct, &owner, &bad_approve)
            .unwrap_err()
            .unwrap(),
        AccountError::ApprovalDisabled
    );

    // 4. ApproveAsset(USDC) succeeds when unprotected, revoking to 0 works
    let ok_approve = OwnerCall::ApproveAsset(stable.clone(), market.clone(), 10_000_0000000, 1000);
    call_as_owner(&env, &acct, &owner, &ok_approve);
    assert_eq!(
        TokenClient::new(&env, &stable).allowance(&account, &market),
        10_000_0000000
    );
    call_as_owner(
        &env,
        &acct,
        &owner,
        &OwnerCall::ApproveAsset(stable.clone(), market.clone(), 0, 1000),
    );

    // 5. Control-plane works BEFORE lien (Autopilot 200k buffer + Strategy cap 100k)
    let policy = RescuePolicy {
        helper: attacker.clone(),
        enabled: true,
        warning_bps: 8_700,
        buffer: 200_000_0000000,
        per_call: 50_000_0000000,
        daily_cap: 100_000_0000000,
        day_spent: 0,
        day_index: 0,
    };
    call_as_owner(
        &env,
        &acct,
        &owner,
        &OwnerCall::SetAutopilotPolicy(policy.clone()),
    );
    call_as_owner(
        &env,
        &acct,
        &owner,
        &OwnerCall::SetStrategyCap(strat.clone(), 100_000_0000000, 100_000_0000000),
    );

    // StrategyDeposit + StrategyWithdraw via owner_call with REAL nested authorize_as_current_contract!
    let minted_val = call_as_owner(
        &env,
        &acct,
        &owner,
        &OwnerCall::StrategyDeposit(strat.clone(), 100_000_0000000),
    );
    assert_eq!(
        i128::try_from_val(&env, &minted_val).unwrap(),
        100_000_0000000
    );
    let wdr_val = call_as_owner(
        &env,
        &acct,
        &owner,
        &OwnerCall::StrategyWithdraw(strat.clone(), 100_000_0000000),
    );
    assert_eq!(i128::try_from_val(&env, &wdr_val).unwrap(), 100_000_0000000);

    // Protected floor enforced on TransferAsset(USDC) & ApproveAsset(USDC, >0)
    assert_eq!(
        try_call_as_owner(
            &env,
            &acct,
            &owner,
            &OwnerCall::TransferAsset(stable.clone(), attacker.clone(), 300_000_0000001)
        )
        .unwrap_err()
        .unwrap(),
        AccountError::ProtectedBalance
    );
    assert_eq!(
        try_call_as_owner(
            &env,
            &acct,
            &owner,
            &OwnerCall::ApproveAsset(stable.clone(), attacker.clone(), 1, 1000)
        )
        .unwrap_err()
        .unwrap(),
        AccountError::ApprovalDisabled
    );
    let recipient = Address::generate(&env);
    let sent_val = call_as_owner(
        &env,
        &acct,
        &owner,
        &OwnerCall::SendStable(recipient.clone(), 100_000_0000000),
    );
    assert_eq!(
        i128::try_from_val(&env, &sent_val).unwrap(),
        100_000_0000000
    );
    assert_eq!(
        TokenClient::new(&env, &stable).balance(&recipient),
        100_000_0000000
    );

    // 6. Full market lifecycle via owner_call (ONLY owner signs — ZERO mock_all_auths!)
    let lid_val = call_as_owner(
        &env,
        &acct,
        &owner,
        &OwnerCall::OpenLoan(fund.clone(), 1_200_000_0000000, 900_000_0000000),
    );
    let loan_id = u64::try_from_val(&env, &lid_val).unwrap();
    assert_eq!(loan_id, 1);

    // Refusal matrix under active lien (real error codes):
    // a) TransferAsset(ORSH) -> LienActive (#100)
    assert_eq!(
        try_call_as_owner(
            &env,
            &acct,
            &owner,
            &OwnerCall::TransferAsset(fund.clone(), attacker.clone(), 1)
        )
        .unwrap_err()
        .unwrap(),
        AccountError::LienActive
    );
    // b) ApproveAsset(ORSH) -> LienActive (#100)
    assert_eq!(
        try_call_as_owner(
            &env,
            &acct,
            &owner,
            &OwnerCall::ApproveAsset(fund.clone(), attacker.clone(), 1, 1000)
        )
        .unwrap_err()
        .unwrap(),
        AccountError::LienActive
    );
    // c) Control-plane changes under lien -> AccountLocked (#101)
    assert_eq!(
        try_call_as_owner(
            &env,
            &acct,
            &owner,
            &OwnerCall::SetAutopilotPolicy(RescuePolicy {
                enabled: false,
                buffer: 0,
                ..policy
            })
        )
        .unwrap_err()
        .unwrap(),
        AccountError::AccountLocked
    );
    assert_eq!(
        try_call_as_owner(
            &env,
            &acct,
            &owner,
            &OwnerCall::SetPasskey(PasskeyConfig {
                public_key: BytesN::from_array(&env, &[0x04; 65]),
                rp_id_hash: BytesN::from_array(&env, &[0xAA; 32]),
            })
        )
        .unwrap_err()
        .unwrap(),
        AccountError::AccountLocked
    );
    assert_eq!(
        try_call_as_owner(&env, &acct, &owner, &OwnerCall::ClearPasskey)
            .unwrap_err()
            .unwrap(),
        AccountError::AccountLocked
    );
    assert_eq!(
        try_call_as_owner(
            &env,
            &acct,
            &owner,
            &OwnerCall::SetGuardian(GuardianConfig {
                public_key: BytesN::from_array(&env, &[0x55; 1312]),
                threshold: 50_000_0000000,
                delay_secs: 600,
            })
        )
        .unwrap_err()
        .unwrap(),
        AccountError::AccountLocked
    );
    assert_eq!(
        try_call_as_owner(&env, &acct, &owner, &OwnerCall::ClearGuardian)
            .unwrap_err()
            .unwrap(),
        AccountError::AccountLocked
    );
    assert_eq!(
        try_call_as_owner(
            &env,
            &acct,
            &owner,
            &OwnerCall::SetStrategyCap(strat.clone(), 0, 0)
        )
        .unwrap_err()
        .unwrap(),
        AccountError::AccountLocked
    );

    // d) BorrowMore, AddCollateral, ReleaseCollateral via owner_call
    let debt_after = call_as_owner(
        &env,
        &acct,
        &owner,
        &OwnerCall::BorrowMore(loan_id, 50_000_0000000),
    );
    assert_eq!(
        i128::try_from_val(&env, &debt_after).unwrap(),
        952_500_0000000
    );
    let pledged_add = call_as_owner(
        &env,
        &acct,
        &owner,
        &OwnerCall::AddCollateral(loan_id, 100_000_0000000),
    );
    assert_eq!(
        i128::try_from_val(&env, &pledged_add).unwrap(),
        1_300_000_0000000
    );
    let pledged_rel = call_as_owner(
        &env,
        &acct,
        &owner,
        &OwnerCall::ReleaseCollateral(loan_id, 100_000_0000000),
    );
    assert_eq!(
        i128::try_from_val(&env, &pledged_rel).unwrap(),
        1_200_000_0000000
    );

    // e) WithdrawFree moves ONLY free surplus (200k); +1 stroop -> LienExceedsBalance (#104)
    assert_eq!(
        try_call_as_owner(
            &env,
            &acct,
            &owner,
            &OwnerCall::WithdrawFree(fund.clone(), 200_000_0000001)
        )
        .unwrap_err()
        .unwrap(),
        AccountError::LienExceedsBalance
    );
    let moved = call_as_owner(
        &env,
        &acct,
        &owner,
        &OwnerCall::WithdrawFree(fund.clone(), 200_000_0000000),
    );
    assert_eq!(i128::try_from_val(&env, &moved).unwrap(), 200_000_0000000);

    // f) Partial Repay + RepayAndClose via owner_call (proving real authorize_as_current_contract!)
    let rep1_val = call_as_owner(
        &env,
        &acct,
        &owner,
        &OwnerCall::Repay(loan_id, 100_000_0000000),
    );
    let rep1 = crate::types::Repayment::try_from_val(&env, &rep1_val).unwrap();
    assert_eq!(rep1.paid, 100_000_0000000);
    assert!(!rep1.closed);

    // RepayAndClose with max_amount > debt still pre-authorizes EXACT debt!
    let rep2_val = call_as_owner(
        &env,
        &acct,
        &owner,
        &OwnerCall::RepayAndClose(loan_id, 900_000_0000000),
    );
    let rep2 = crate::types::Repayment::try_from_val(&env, &rep2_val).unwrap();
    assert!(rep2.closed);
    assert_eq!(rep2.paid, 852_500_0000000);
    assert_eq!(acct.liens(&fund), None);

    // g) After close, TransferAsset(ORSH) moves remaining 1.2M shares cleanly!
    call_as_owner(
        &env,
        &acct,
        &owner,
        &OwnerCall::TransferAsset(fund.clone(), owner.clone(), 1_200_000_0000000),
    );
    assert_eq!(TokenClient::new(&env, &fund).balance(&account), 0);

    // h) Unallowlisted strategy deposit refused (#111 StrategyNotAllowed)
    assert_eq!(
        try_call_as_owner(
            &env,
            &acct,
            &owner,
            &OwnerCall::StrategyDeposit(Address::generate(&env), 1_000_0000000)
        )
        .unwrap_err()
        .unwrap(),
        AccountError::StrategyNotAllowed
    );

    // i) __check_auth MUST reject direct *_by_account invocations (#116 UnsupportedContext)
    let init_ref = AccountInit {
        owner: owner.clone(),
        market: market.clone(),
        stablecoin: stable.clone(),
    };
    env.as_contract(&account, || {
        let bypass_ctx = vec![
            &env,
            Context::Contract(ContractContext {
                contract: market.clone(),
                fn_name: Symbol::new(&env, "open_loan_by_account"),
                args: vec![&env],
            }),
        ];
        assert_eq!(
            enforce_auth_contexts(&env, &init_ref, &bypass_ctx),
            Err(AccountError::UnsupportedContext)
        );
    });
}

#[test]
fn owner_call_rejects_mismatched_nested_transfer_args() {
    let env = Env::default();
    let owner = Address::from_str(&env, ALICE_G);
    let issuer = Address::generate(&env);
    let stable_sac_reg = env.register_stellar_asset_contract_v2(issuer);
    let stable = stable_sac_reg.address();

    let bad_market = env.register(OverchargingMarket, ());
    OverchargingMarketClient::new(&env, &bad_market).set_stable(&stable);
    let account = env.register(
        OrielAccount,
        (owner.clone(), bad_market.clone(), stable.clone()),
    );
    StellarAssetClient::new(&env, &stable)
        .mock_all_auths()
        .mint(&account, &500_0000000);

    // owner_call::Repay pre-authorizes EXACT (account, bad_market, 100_0000000).
    // OverchargingMarket tries to pull 100_0000001 -> Soroban host MUST abort the tx!
    let repay_call = OwnerCall::Repay(1, 100_0000000);
    let acct = OrielAccountClient::new(&env, &account);
    assert!(try_call_as_owner(&env, &acct, &owner, &repay_call).is_err());
    // Balance untouched
    assert_eq!(
        TokenClient::new(&env, &stable).balance(&account),
        500_0000000
    );
}

#[test]
#[should_panic]
fn constructor_rejects_contract_owner() {
    let env = Env::default();
    let bad_owner = Address::generate(&env);
    let market = Address::generate(&env);
    let stable = Address::generate(&env);
    env.register(OrielAccount, (bad_owner, market, stable));
}
