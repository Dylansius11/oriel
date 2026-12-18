#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, contracttype, Address, Env,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum SpikeMarketError {
    NotAdmin = 313,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum SpikeMarketKey {
    Admin,
    Factory,
    Stablecoin,
}

#[contractclient(name = "AccountClient")]
pub trait AccountInterface {
    fn register_lien(
        env: Env,
        market: Address,
        asset: Address,
        loan_id: u64,
        amount: i128,
    ) -> soroban_sdk::Val;
    fn release_lien(env: Env, market: Address, asset: Address, loan_id: u64, amount: i128) -> i128;
    fn release_to_liquidator(
        env: Env,
        market: Address,
        asset: Address,
        loan_id: u64,
        amount: i128,
        liquidator: Address,
    ) -> i128;
}

#[contract]
pub struct SpikeMarket;

#[contractimpl]
impl SpikeMarket {
    pub fn __constructor(env: Env, admin: Address, factory: Address, stablecoin: Address) {
        env.storage().instance().set(&SpikeMarketKey::Admin, &admin);
        env.storage()
            .instance()
            .set(&SpikeMarketKey::Factory, &factory);
        env.storage()
            .instance()
            .set(&SpikeMarketKey::Stablecoin, &stablecoin);
    }

    pub fn factory(env: Env) -> Address {
        env.storage()
            .instance()
            .get(&SpikeMarketKey::Factory)
            .unwrap()
    }

    pub fn stablecoin(env: Env) -> Address {
        env.storage()
            .instance()
            .get(&SpikeMarketKey::Stablecoin)
            .unwrap()
    }

    pub fn spike_register_lien(
        env: Env,
        admin: Address,
        account: Address,
        asset: Address,
        loan_id: u64,
        amount: i128,
    ) -> Result<(), SpikeMarketError> {
        let expected: Address = env
            .storage()
            .instance()
            .get(&SpikeMarketKey::Admin)
            .unwrap();
        if admin != expected {
            return Err(SpikeMarketError::NotAdmin);
        }
        admin.require_auth();
        let self_addr = env.current_contract_address();
        AccountClient::new(&env, &account).register_lien(&self_addr, &asset, &loan_id, &amount);
        Ok(())
    }

    pub fn spike_release_lien(
        env: Env,
        admin: Address,
        account: Address,
        asset: Address,
        loan_id: u64,
        amount: i128,
    ) -> Result<i128, SpikeMarketError> {
        let expected: Address = env
            .storage()
            .instance()
            .get(&SpikeMarketKey::Admin)
            .unwrap();
        if admin != expected {
            return Err(SpikeMarketError::NotAdmin);
        }
        admin.require_auth();
        let self_addr = env.current_contract_address();
        let res =
            AccountClient::new(&env, &account).release_lien(&self_addr, &asset, &loan_id, &amount);
        Ok(res)
    }

    pub fn spike_foreclose(
        env: Env,
        admin: Address,
        account: Address,
        asset: Address,
        loan_id: u64,
        amount: i128,
        liquidator: Address,
    ) -> Result<i128, SpikeMarketError> {
        let expected: Address = env
            .storage()
            .instance()
            .get(&SpikeMarketKey::Admin)
            .unwrap();
        if admin != expected {
            return Err(SpikeMarketError::NotAdmin);
        }
        admin.require_auth();
        let self_addr = env.current_contract_address();
        let sold = AccountClient::new(&env, &account).release_to_liquidator(
            &self_addr,
            &asset,
            &loan_id,
            &amount,
            &liquidator,
        );
        Ok(sold)
    }

    /// Minimal owner-gated call for S4 CAP-71 delegated auth testing.
    pub fn spike_owner_gated(env: Env, account: Address, tag: u64) -> u64 {
        account.require_auth();
        let _ = env;
        tag
    }
}
