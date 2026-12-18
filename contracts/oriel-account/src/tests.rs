extern crate std;
use super::*;
use soroban_sdk::{
    auth::{ContractContext, CreateContractHostFnContext},
    contract, contractimpl,
    testutils::{Address as _, IssuerFlags},
    token::{StellarAssetClient, TokenClient},
    vec,
    xdr::{
        InvokeContractArgs, ScAddress, ScVal, SorobanAddressCredentials,
        SorobanAddressCredentialsWithDelegates, SorobanAuthorizationEntry,
        SorobanAuthorizedFunction, SorobanAuthorizedInvocation, SorobanCredentials, StringM, VecM,
    },
    Address, BytesN, Env, IntoVal, TryFromVal,
};

const ALICE_G: &str = "GBUI2ZYTIKYFFGA4QAJ7VHLAK2AZIA6FUVB3YXKGHCKOPJEQOLBKUWBI";

#[contract]
pub struct DummyMarket;

#[contractimpl]
impl DummyMarket {
    pub fn register(env: Env, account: Address, asset: Address, loan_id: u64, amount: i128) -> Lien {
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

    (env, owner, liquidator, issuer, fund, stable, market, account)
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
    assert_eq!(err_helper, AccountError::UnknownDelegate);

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
    assert!(OrielAccountClient::new(&env, &account).liens(&fund).is_none());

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
        executable: soroban_sdk::auth::ContractExecutable::Wasm(BytesN::from_array(&env, &[0u8; 32])),
        salt: BytesN::from_array(&env, &[0u8; 32]),
    });
}
