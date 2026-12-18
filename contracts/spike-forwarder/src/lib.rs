#![no_std]

use soroban_sdk::{contract, contractimpl, token, Address, Env};

/// Benign nested forwarding contract used in Spike S2 to prove that a router/sub-invocation
/// cannot bypass `oriel-account::__check_auth` when transferring a pledged asset.
#[contract]
pub struct SpikeForwarder;

#[contractimpl]
impl SpikeForwarder {
    pub fn forward_transfer(
        env: Env,
        token: Address,
        from: Address,
        to: Address,
        amount: i128,
    ) {
        token::TokenClient::new(&env, &token).transfer(&from, &to, &amount);
    }
}
