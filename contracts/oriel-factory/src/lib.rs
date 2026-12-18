#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contractmeta,
    contracttype, panic_with_error, xdr::ToXdr, Address, BytesN, Env,
};

contractmeta!(key = "ver", val = "0.1.0");

const INSTANCE_LIFETIME_THRESHOLD: u32 = 17_280;
const INSTANCE_BUMP_AMOUNT: u32 = 120_960;
const PERSISTENT_LIFETIME_THRESHOLD: u32 = 17_280;
const PERSISTENT_BUMP_AMOUNT: u32 = 120_960;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum FactoryError {
    InvalidOwner = 200,
    MarketNotBound = 201,
    AlreadyBound = 202,
    NotAdmin = 203,
    InvalidMarket = 204,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FactoryInit {
    pub admin: Address,
    pub account_wasm_hash: BytesN<32>,
    pub stablecoin: Address,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum FactoryKey {
    Init,
    Market,
    Created(Address),
}

#[contractevent(topics = ["MarketBound"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MarketBound {
    #[topic]
    pub market: Address,
}

#[contractevent(topics = ["AccountDeployed"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AccountDeployed {
    #[topic]
    pub owner: Address,
    #[topic]
    pub account: Address,
}

#[contractclient(name = "MarketProbeClient")]
pub trait MarketProbe {
    fn factory(env: Env) -> Address;
    fn stablecoin(env: Env) -> Address;
}

fn is_account_address(env: &Env, addr: &Address) -> bool {
    let xdr = addr.to_xdr(env);
    if xdr.len() != 44 {
        return false;
    }
    let header: BytesN<12> = match xdr.slice(0..12).try_into() {
        Ok(h) => h,
        Err(_) => return false,
    };
    header.to_array() == [0, 0, 0, 18, 0, 0, 0, 0, 0, 0, 0, 0]
}

fn is_contract_address(env: &Env, addr: &Address) -> bool {
    let xdr = addr.to_xdr(env);
    if xdr.len() != 40 {
        return false;
    }
    let header: BytesN<8> = match xdr.slice(0..8).try_into() {
        Ok(h) => h,
        Err(_) => return false,
    };
    header.to_array() == [0, 0, 0, 18, 0, 0, 0, 1]
}

fn bump_instance(env: &Env) {
    let max_ttl = env.storage().max_ttl();
    let threshold = INSTANCE_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = INSTANCE_BUMP_AMOUNT.min(max_ttl);
    env.storage().instance().extend_ttl(threshold, extend_to);
}

fn bump_persistent(env: &Env, key: &FactoryKey) {
    let max_ttl = env.storage().max_ttl();
    let threshold = PERSISTENT_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = PERSISTENT_BUMP_AMOUNT.min(max_ttl);
    env.storage()
        .persistent()
        .extend_ttl(key, threshold, extend_to);
}

fn owner_salt(env: &Env, owner: &Address) -> Result<BytesN<32>, FactoryError> {
    if !is_account_address(env, owner) {
        return Err(FactoryError::InvalidOwner);
    }
    let xdr = owner.to_xdr(env);
    Ok(env.crypto().sha256(&xdr).into())
}

#[contract]
pub struct OrielFactory;

#[contractimpl]
impl OrielFactory {
    pub fn __constructor(
        env: Env,
        admin: Address,
        account_wasm_hash: BytesN<32>,
        stablecoin: Address,
    ) {
        if !is_contract_address(&env, &stablecoin) {
            panic_with_error!(&env, FactoryError::InvalidMarket);
        }
        let init = FactoryInit {
            admin,
            account_wasm_hash,
            stablecoin,
        };
        env.storage().instance().set(&FactoryKey::Init, &init);
        bump_instance(&env);
    }

    pub fn bind_market(env: Env, admin: Address, market: Address) -> Result<(), FactoryError> {
        let init: FactoryInit = env
            .storage()
            .instance()
            .get(&FactoryKey::Init)
            .ok_or(FactoryError::MarketNotBound)?;

        if admin != init.admin {
            return Err(FactoryError::NotAdmin);
        }
        admin.require_auth();

        if env.storage().instance().has(&FactoryKey::Market) {
            return Err(FactoryError::AlreadyBound);
        }

        if !is_contract_address(&env, &market) {
            return Err(FactoryError::InvalidMarket);
        }

        let probe = MarketProbeClient::new(&env, &market);
        let reported_factory = probe.factory();
        let reported_stable = probe.stablecoin();
        if reported_factory != env.current_contract_address() || reported_stable != init.stablecoin
        {
            return Err(FactoryError::InvalidMarket);
        }

        env.storage().instance().set(&FactoryKey::Market, &market);
        bump_instance(&env);

        MarketBound { market }.publish(&env);

        Ok(())
    }

    pub fn address_of(env: Env, owner: Address) -> Result<Address, FactoryError> {
        let salt = owner_salt(&env, &owner)?;
        Ok(env
            .deployer()
            .with_current_contract(salt)
            .deployed_address())
    }

    pub fn get_or_deploy(env: Env, owner: Address) -> Result<Address, FactoryError> {
        let salt = owner_salt(&env, &owner)?;
        owner.require_auth();

        let init: FactoryInit = env
            .storage()
            .instance()
            .get(&FactoryKey::Init)
            .ok_or(FactoryError::MarketNotBound)?;
        let market: Address = env
            .storage()
            .instance()
            .get(&FactoryKey::Market)
            .ok_or(FactoryError::MarketNotBound)?;

        let deployer = env.deployer().with_current_contract(salt);
        let predicted = deployer.deployed_address();
        let created_key = FactoryKey::Created(predicted.clone());

        if env.storage().persistent().has(&created_key) {
            bump_persistent(&env, &created_key);
            bump_instance(&env);
            return Ok(predicted);
        }

        let deployed = deployer.deploy_contract(
            soroban_sdk::ContractExecutable::Wasm(init.account_wasm_hash),
            (owner.clone(), market, init.stablecoin),
        );

        env.storage().persistent().set(&created_key, &owner);
        bump_persistent(&env, &created_key);
        bump_instance(&env);

        AccountDeployed {
            owner,
            account: deployed.clone(),
        }
        .publish(&env);

        Ok(deployed)
    }

    pub fn is_oriel_account(env: Env, account: Address) -> bool {
        env.storage()
            .persistent()
            .has(&FactoryKey::Created(account))
    }

    pub fn bump(env: Env, account: Option<Address>) {
        bump_instance(&env);
        if let Some(acc) = account {
            let key = FactoryKey::Created(acc);
            if env.storage().persistent().has(&key) {
                bump_persistent(&env, &key);
            }
        }
    }
}

#[cfg(test)]
mod tests;
