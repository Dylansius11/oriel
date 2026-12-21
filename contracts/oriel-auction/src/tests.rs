#![cfg(test)]

use soroban_sdk::{
    testutils::{Address as _, Ledger as _},
    token, Address, BytesN, Env,
};

use crate::{AuctionError, AuctionInit, AuctionStatus, OrielAuction, OrielAuctionClient};

const ONE: i128 = 10_000_000;

#[test]
fn sealed_bid_commit_reveal_and_surplus_to_owner() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.timestamp = 1_750_000_000;
    });

    let admin = Address::generate(&env);
    let debt_receiver = Address::generate(&env);
    let owner = Address::generate(&env);
    let liq1 = Address::generate(&env);
    let liq2 = Address::generate(&env);
    let rogue = Address::generate(&env);

    let usdc_id = env
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    let orsh_id = env
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    let usdc_admin = token::StellarAssetClient::new(&env, &usdc_id);
    let orsh_admin = token::StellarAssetClient::new(&env, &orsh_id);
    let usdc = token::TokenClient::new(&env, &usdc_id);
    let orsh = token::TokenClient::new(&env, &orsh_id);

    orsh_admin.mint(&owner, &(1_200_000 * ONE));
    usdc_admin.mint(&liq1, &(1_500_000 * ONE));
    usdc_admin.mint(&liq2, &(1_500_000 * ONE));

    let auc_id = env.register(
        OrielAuction,
        (AuctionInit {
            admin,
            debt_receiver: debt_receiver.clone(),
            stablecoin: usdc_id,
        },),
    );
    let auc = OrielAuctionClient::new(&env, &auc_id);
    auc.set_liquidator(&liq1, &true);
    auc.set_liquidator(&liq2, &true);

    // Start 60s commit + 60s reveal auction for 1,200,000 ORSH against 1,000,000 USDC debt payoff.
    let id = auc.start_auction(
        &3u64,
        &owner,
        &owner,
        &orsh_id,
        &(1_200_000 * ONE),
        &(1_000_000 * ONE),
        &60u64,
        &60u64,
    );

    let salt1 = BytesN::from_array(&env, &[0x11u8; 32]);
    let salt2 = BytesN::from_array(&env, &[0x22u8; 32]);
    let bid1 = 1_050_000 * ONE;
    let bid2 = 1_120_000 * ONE;

    let c1 = auc.compute_commitment(&id, &liq1, &bid1, &salt1);
    let c2 = auc.compute_commitment(&id, &liq2, &bid2, &salt2);

    // Unallowlisted liquidator is refused (#900).
    assert_eq!(
        auc.try_commit_bid(&id, &rogue, &c1),
        Err(Ok(AuctionError::LiquidatorNotAllowed))
    );

    auc.commit_bid(&id, &liq1, &c1);
    auc.commit_bid(&id, &liq2, &c2);

    // Early reveal before commit window ends is refused (#904).
    assert_eq!(
        auc.try_reveal_bid(&id, &liq1, &bid1, &salt1),
        Err(Ok(AuctionError::RevealNotStarted))
    );

    // Enter reveal window.
    env.ledger().with_mut(|li| {
        li.timestamp += 60;
    });

    // Late commit is refused (#902).
    assert_eq!(
        auc.try_commit_bid(&id, &liq1, &c1),
        Err(Ok(AuctionError::CommitWindowClosed))
    );

    // Wrong salt or tampered amount is refused (#905).
    assert_eq!(
        auc.try_reveal_bid(&id, &liq1, &(bid1 + 1), &salt1),
        Err(Ok(AuctionError::CommitmentMismatch))
    );

    // Reveal bid1 (becomes leader, 1.05M USDC escrowed), then reveal bid2 (1.12M USDC wins, liq1 refunded atomically!).
    assert!(auc.reveal_bid(&id, &liq1, &bid1, &salt1));
    assert_eq!(usdc.balance(&liq1), 450_000 * ONE);

    assert!(auc.reveal_bid(&id, &liq2, &bid2, &salt2));
    assert_eq!(usdc.balance(&liq1), 1_500_000 * ONE); // Refunded atomically!
    assert_eq!(usdc.balance(&liq2), 380_000 * ONE);

    // Advance past reveal window and settle permissionlessly.
    env.ledger().with_mut(|li| {
        li.timestamp += 60;
    });
    let receipt = auc.settle_auction(&id);
    assert_eq!(receipt.winner, liq2);
    assert_eq!(receipt.winning_bid, bid2);
    assert_eq!(receipt.debt_paid, 1_000_000 * ONE);
    assert_eq!(receipt.owner_surplus, 120_000 * ONE);
    assert_eq!(receipt.shares_delivered, 1_200_000 * ONE);

    // Verify exact balances: debt_receiver got 1M, owner got 120k surplus, winner got 1.2M ORSH!
    assert_eq!(usdc.balance(&debt_receiver), 1_000_000 * ONE);
    assert_eq!(usdc.balance(&owner), 120_000 * ONE);
    assert_eq!(orsh.balance(&liq2), 1_200_000 * ONE);
    assert_eq!(auc.get_auction(&id).unwrap().status, AuctionStatus::Settled);

    // Double settlement refused (#907).
    assert_eq!(
        auc.try_settle_auction(&id),
        Err(Ok(AuctionError::AlreadySettled))
    );
}

#[test]
fn bid_below_debt_payoff_and_unfilled_auction_return_collateral() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.timestamp = 1_750_000_000;
    });

    let admin = Address::generate(&env);
    let debt_receiver = Address::generate(&env);
    let owner = Address::generate(&env);
    let liq = Address::generate(&env);

    let usdc_id = env
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    let orsh_id = env
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    token::StellarAssetClient::new(&env, &orsh_id).mint(&owner, &(100_000 * ONE));
    let orsh = token::TokenClient::new(&env, &orsh_id);

    let auc_id = env.register(
        OrielAuction,
        (AuctionInit {
            admin,
            debt_receiver,
            stablecoin: usdc_id,
        },),
    );
    let auc = OrielAuctionClient::new(&env, &auc_id);
    auc.set_liquidator(&liq, &true);

    let id = auc.start_auction(
        &4u64,
        &owner,
        &owner,
        &orsh_id,
        &(100_000 * ONE),
        &(80_000 * ONE),
        &30u64,
        &30u64,
    );

    let salt = BytesN::from_array(&env, &[0x77u8; 32]);
    let low_bid = 79_000 * ONE;
    let commit = auc.compute_commitment(&id, &liq, &low_bid, &salt);
    auc.commit_bid(&id, &liq, &commit);

    env.ledger().with_mut(|li| {
        li.timestamp += 30;
    });
    assert_eq!(
        auc.try_reveal_bid(&id, &liq, &low_bid, &salt),
        Err(Ok(AuctionError::BidTooLow))
    );

    env.ledger().with_mut(|li| {
        li.timestamp += 30;
    });
    assert_eq!(
        auc.try_settle_auction(&id),
        Err(Ok(AuctionError::NoWinningBid))
    );

    auc.cancel_unfilled(&id);
    assert_eq!(orsh.balance(&owner), 100_000 * ONE);
    assert_eq!(
        auc.get_auction(&id).unwrap().status,
        AuctionStatus::CancelledNoBid
    );
}
