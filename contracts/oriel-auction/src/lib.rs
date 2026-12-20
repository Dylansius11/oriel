#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contractmeta, contracttype,
    panic_with_error, token, xdr::ToXdr, Address, BytesN, Env, Symbol,
};

contractmeta!(key = "ver", val = "0.1.0");

const MAX_AMOUNT: i128 = 1_000_000_000_000_000_000; // 10^18
const INSTANCE_LIFETIME_THRESHOLD: u32 = 17_280;
const INSTANCE_BUMP_AMOUNT: u32 = 120_960;
const PERSISTENT_LIFETIME_THRESHOLD: u32 = 17_280;
const PERSISTENT_BUMP_AMOUNT: u32 = 120_960;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum AuctionError {
    LiquidatorNotAllowed = 900,
    AuctionNotOpen = 901,
    CommitWindowClosed = 902,
    RevealWindowClosed = 903,
    RevealNotStarted = 904,
    CommitmentMismatch = 905,
    BidTooLow = 906,
    AlreadySettled = 907,
    NoWinningBid = 908,
    InvalidConfig = 909,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum AuctionStatus {
    Open,
    Settled,
    CancelledNoBid,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AuctionInit {
    pub admin: Address,
    pub debt_receiver: Address,
    pub stablecoin: Address,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Auction {
    pub id: u64,
    pub loan_id: u64,
    pub owner: Address,
    pub collateral: Address,
    pub shares: i128,
    pub debt_payoff: i128,
    pub commit_end: u64,
    pub reveal_end: u64,
    pub highest_bid: i128,
    pub highest_bidder: Option<Address>,
    pub status: AuctionStatus,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SettlementReceipt {
    pub auction_id: u64,
    pub loan_id: u64,
    pub winner: Address,
    pub winning_bid: i128,
    pub debt_paid: i128,
    pub owner_surplus: i128,
    pub shares_delivered: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum AuctionKey {
    Init,
    NextId,
    Liquidator(Address),
    Auction(u64),
    Commitment(u64, Address),
}

#[contractevent(topics = ["AuctionStarted"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AuctionStarted {
    #[topic]
    pub auction_id: u64,
    pub loan_id: u64,
    pub owner: Address,
    pub shares: i128,
    pub debt_payoff: i128,
    pub commit_end: u64,
    pub reveal_end: u64,
}

#[contractevent(topics = ["BidCommitted"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BidCommitted {
    #[topic]
    pub auction_id: u64,
    #[topic]
    pub liquidator: Address,
    pub commitment: BytesN<32>,
}

#[contractevent(topics = ["BidRevealed"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BidRevealed {
    #[topic]
    pub auction_id: u64,
    #[topic]
    pub liquidator: Address,
    pub bid_amount: i128,
    pub is_new_leader: bool,
}

#[contractevent(topics = ["AuctionSettled"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AuctionSettled {
    #[topic]
    pub auction_id: u64,
    pub loan_id: u64,
    pub winner: Address,
    pub winning_bid: i128,
    pub debt_paid: i128,
    pub owner_surplus: i128,
    pub shares_delivered: i128,
}

fn is_contract_address(env: &Env, addr: &Address) -> bool {
    let xdr = addr.to_xdr(env);
    if xdr.len() != 40 {
        return false;
    }
    let Ok(header): Result<BytesN<8>, _> = xdr.slice(0..8).try_into() else {
        return false;
    };
    header.to_array() == [0, 0, 0, 18, 0, 0, 0, 1]
}

fn bump_instance(env: &Env) {
    let max_ttl = env.storage().max_ttl();
    let threshold = INSTANCE_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = INSTANCE_BUMP_AMOUNT.min(max_ttl);
    env.storage().instance().extend_ttl(threshold, extend_to);
}

fn bump_persistent(env: &Env, key: &AuctionKey) {
    let max_ttl = env.storage().max_ttl();
    let threshold = PERSISTENT_LIFETIME_THRESHOLD.min(max_ttl / 4);
    let extend_to = PERSISTENT_BUMP_AMOUNT.min(max_ttl);
    env.storage()
        .persistent()
        .extend_ttl(key, threshold, extend_to);
}

fn load_init(env: &Env) -> Result<AuctionInit, AuctionError> {
    env.storage()
        .instance()
        .get(&AuctionKey::Init)
        .ok_or(AuctionError::InvalidConfig)
}

fn load_auction(env: &Env, auction_id: u64) -> Result<Auction, AuctionError> {
    env.storage()
        .persistent()
        .get(&AuctionKey::Auction(auction_id))
        .ok_or(AuctionError::AuctionNotOpen)
}

#[contract]
pub struct OrielAuction;

#[contractimpl]
impl OrielAuction {
    pub fn __constructor(env: Env, init: AuctionInit) {
        if !is_contract_address(&env, &init.stablecoin) {
            panic_with_error!(&env, AuctionError::InvalidConfig);
        }
        env.storage().instance().set(&AuctionKey::Init, &init);
        env.storage().instance().set(&AuctionKey::NextId, &1u64);
        bump_instance(&env);
    }

    pub fn set_liquidator(
        env: Env,
        liquidator: Address,
        allowed: bool,
    ) -> Result<(), AuctionError> {
        let init = load_init(&env)?;
        init.admin.require_auth();
        let key = AuctionKey::Liquidator(liquidator);
        if allowed {
            env.storage().persistent().set(&key, &true);
            bump_persistent(&env, &key);
        } else {
            env.storage().persistent().remove(&key);
        }
        bump_instance(&env);
        Ok(())
    }

    pub fn is_liquidator(env: Env, liquidator: Address) -> bool {
        env.storage()
            .persistent()
            .get(&AuctionKey::Liquidator(liquidator))
            .unwrap_or(false)
    }

    /// Start a short sealed-bid liquidation auction. Escrows collateral shares until settlement.
    #[allow(clippy::too_many_arguments)]
    pub fn start_auction(
        env: Env,
        loan_id: u64,
        owner: Address,
        collateral_from: Address,
        collateral: Address,
        shares: i128,
        debt_payoff: i128,
        commit_secs: u64,
        reveal_secs: u64,
    ) -> Result<u64, AuctionError> {
        let init = load_init(&env)?;
        init.admin.require_auth();
        collateral_from.require_auth();

        if !is_contract_address(&env, &collateral)
            || !(1..=MAX_AMOUNT).contains(&shares)
            || !(1..=MAX_AMOUNT).contains(&debt_payoff)
            || commit_secs == 0
            || reveal_secs == 0
        {
            return Err(AuctionError::InvalidConfig);
        }

        let self_addr = env.current_contract_address();
        token::TokenClient::new(&env, &collateral).transfer(&collateral_from, &self_addr, &shares);

        let now = env.ledger().timestamp();
        let commit_end = now
            .checked_add(commit_secs)
            .ok_or(AuctionError::InvalidConfig)?;
        let reveal_end = commit_end
            .checked_add(reveal_secs)
            .ok_or(AuctionError::InvalidConfig)?;

        let id: u64 = env
            .storage()
            .instance()
            .get(&AuctionKey::NextId)
            .unwrap_or(1);
        let auction = Auction {
            id,
            loan_id,
            owner: owner.clone(),
            collateral,
            shares,
            debt_payoff,
            commit_end,
            reveal_end,
            highest_bid: 0,
            highest_bidder: None,
            status: AuctionStatus::Open,
        };

        let key = AuctionKey::Auction(id);
        env.storage().persistent().set(&key, &auction);
        bump_persistent(&env, &key);
        env.storage().instance().set(&AuctionKey::NextId, &(id + 1));
        bump_instance(&env);

        AuctionStarted {
            auction_id: id,
            loan_id,
            owner,
            shares,
            debt_payoff,
            commit_end,
            reveal_end,
        }
        .publish(&env);

        Ok(id)
    }

    /// Canonical SHA-256 sealed-bid commitment helper.
    pub fn compute_commitment(
        env: Env,
        auction_id: u64,
        liquidator: Address,
        bid_amount: i128,
        salt: BytesN<32>,
    ) -> BytesN<32> {
        let domain = Symbol::new(&env, "ORIEL_AUCTION_BID_V0");
        let net_id: BytesN<32> = env.ledger().network_id();
        let self_addr = env.current_contract_address();
        let payload = (
            domain, net_id, self_addr, auction_id, liquidator, bid_amount, salt,
        )
            .to_xdr(&env);
        env.crypto().sha256(&payload).into()
    }

    /// Submit a sealed commitment hash during the commit window (allowlisted liquidators only).
    pub fn commit_bid(
        env: Env,
        auction_id: u64,
        liquidator: Address,
        commitment: BytesN<32>,
    ) -> Result<(), AuctionError> {
        if !Self::is_liquidator(env.clone(), liquidator.clone()) {
            return Err(AuctionError::LiquidatorNotAllowed);
        }
        liquidator.require_auth();

        let auction = load_auction(&env, auction_id)?;
        if auction.status != AuctionStatus::Open {
            return Err(AuctionError::AuctionNotOpen);
        }
        if env.ledger().timestamp() >= auction.commit_end {
            return Err(AuctionError::CommitWindowClosed);
        }

        let key = AuctionKey::Commitment(auction_id, liquidator.clone());
        env.storage().persistent().set(&key, &commitment);
        bump_persistent(&env, &key);
        bump_instance(&env);

        BidCommitted {
            auction_id,
            liquidator,
            commitment,
        }
        .publish(&env);

        Ok(())
    }

    /// Reveal a sealed bid during the reveal window. Leading bidder's USDC is escrowed; outbid leader is refunded atomically.
    pub fn reveal_bid(
        env: Env,
        auction_id: u64,
        liquidator: Address,
        bid_amount: i128,
        salt: BytesN<32>,
    ) -> Result<bool, AuctionError> {
        let init = load_init(&env)?;
        if !Self::is_liquidator(env.clone(), liquidator.clone()) {
            return Err(AuctionError::LiquidatorNotAllowed);
        }
        liquidator.require_auth();

        let a_key = AuctionKey::Auction(auction_id);
        let mut auction = load_auction(&env, auction_id)?;
        if auction.status != AuctionStatus::Open {
            return Err(AuctionError::AuctionNotOpen);
        }
        let now = env.ledger().timestamp();
        if now < auction.commit_end {
            return Err(AuctionError::RevealNotStarted);
        }
        if now >= auction.reveal_end {
            return Err(AuctionError::RevealWindowClosed);
        }

        let c_key = AuctionKey::Commitment(auction_id, liquidator.clone());
        let expected: BytesN<32> = env
            .storage()
            .persistent()
            .get(&c_key)
            .ok_or(AuctionError::CommitmentMismatch)?;
        let actual = Self::compute_commitment(
            env.clone(),
            auction_id,
            liquidator.clone(),
            bid_amount,
            salt,
        );
        if actual != expected {
            return Err(AuctionError::CommitmentMismatch);
        }
        if bid_amount < auction.debt_payoff || bid_amount > MAX_AMOUNT {
            return Err(AuctionError::BidTooLow);
        }

        // Consume commitment so it cannot be re-revealed.
        env.storage().persistent().remove(&c_key);

        let is_new_leader = bid_amount > auction.highest_bid;
        if is_new_leader {
            let self_addr = env.current_contract_address();
            let stable = token::TokenClient::new(&env, &init.stablecoin);
            stable.transfer(&liquidator, &self_addr, &bid_amount);

            if let Some(prev_bidder) = auction.highest_bidder {
                if auction.highest_bid > 0 {
                    stable.transfer(&self_addr, &prev_bidder, &auction.highest_bid);
                }
            }
            auction.highest_bid = bid_amount;
            auction.highest_bidder = Some(liquidator.clone());
            env.storage().persistent().set(&a_key, &auction);
            bump_persistent(&env, &a_key);
        }
        bump_instance(&env);

        BidRevealed {
            auction_id,
            liquidator,
            bid_amount,
            is_new_leader,
        }
        .publish(&env);

        Ok(is_new_leader)
    }

    /// Permissionless settlement after the reveal window ends:
    /// debt_payoff goes to debt_receiver, 100% of surplus goes to the borrower owner, collateral shares go to the winner.
    pub fn settle_auction(env: Env, auction_id: u64) -> Result<SettlementReceipt, AuctionError> {
        let init = load_init(&env)?;
        let a_key = AuctionKey::Auction(auction_id);
        let mut auction = load_auction(&env, auction_id)?;
        if auction.status != AuctionStatus::Open {
            return Err(AuctionError::AlreadySettled);
        }
        if env.ledger().timestamp() < auction.reveal_end {
            return Err(AuctionError::RevealWindowClosed);
        }

        let self_addr = env.current_contract_address();
        let Some(winner) = auction.highest_bidder.clone() else {
            return Err(AuctionError::NoWinningBid);
        };

        let winning_bid = auction.highest_bid;
        let debt_paid = auction.debt_payoff;
        let owner_surplus = winning_bid
            .checked_sub(debt_paid)
            .ok_or(AuctionError::BidTooLow)?;

        let stable = token::TokenClient::new(&env, &init.stablecoin);
        let coll = token::TokenClient::new(&env, &auction.collateral);

        stable.transfer(&self_addr, &init.debt_receiver, &debt_paid);
        if owner_surplus > 0 {
            stable.transfer(&self_addr, &auction.owner, &owner_surplus);
        }
        coll.transfer(&self_addr, &winner, &auction.shares);

        auction.status = AuctionStatus::Settled;
        env.storage().persistent().set(&a_key, &auction);
        bump_persistent(&env, &a_key);
        bump_instance(&env);

        AuctionSettled {
            auction_id,
            loan_id: auction.loan_id,
            winner: winner.clone(),
            winning_bid,
            debt_paid,
            owner_surplus,
            shares_delivered: auction.shares,
        }
        .publish(&env);

        Ok(SettlementReceipt {
            auction_id,
            loan_id: auction.loan_id,
            winner,
            winning_bid,
            debt_paid,
            owner_surplus,
            shares_delivered: auction.shares,
        })
    }

    /// Return escrowed collateral to owner if an auction ended with zero revealed bids.
    pub fn cancel_unfilled(env: Env, auction_id: u64) -> Result<(), AuctionError> {
        let a_key = AuctionKey::Auction(auction_id);
        let mut auction = load_auction(&env, auction_id)?;
        if auction.status != AuctionStatus::Open {
            return Err(AuctionError::AlreadySettled);
        }
        if env.ledger().timestamp() < auction.reveal_end {
            return Err(AuctionError::RevealWindowClosed);
        }
        if auction.highest_bidder.is_some() {
            return Err(AuctionError::AuctionNotOpen);
        }

        let self_addr = env.current_contract_address();
        token::TokenClient::new(&env, &auction.collateral).transfer(
            &self_addr,
            &auction.owner,
            &auction.shares,
        );
        auction.status = AuctionStatus::CancelledNoBid;
        env.storage().persistent().set(&a_key, &auction);
        bump_persistent(&env, &a_key);
        bump_instance(&env);
        Ok(())
    }

    pub fn get_auction(env: Env, auction_id: u64) -> Option<Auction> {
        env.storage()
            .persistent()
            .get(&AuctionKey::Auction(auction_id))
    }

    pub fn bump(env: Env, auction_id: Option<u64>) {
        bump_instance(&env);
        if let Some(id) = auction_id {
            let key = AuctionKey::Auction(id);
            if env.storage().persistent().has(&key) {
                bump_persistent(&env, &key);
            }
        }
    }
}

#[cfg(test)]
mod tests;
