use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    Address, Env,
};

const ADMIN_G: &str = "GBYLPYBNWUZAGVX5BJUI6M3SKNJSBWPP7MMJXPTKCWVKLA77WO2WGH6W";
const PUB_G: &str = "GAE6ARJYOGCRI3W4I6T6I6ZKXEP5NDBOFFLRDDMTHD4VAB4BEFJJIVFO";
const OTHER_G: &str = "GBUI2ZYTIKYFFGA4QAJ7VHLAK2AZIA6FUVB3YXKGHCKOPJEQOLBKUWBI";

#[test]
fn publisher_and_steps() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000_000);

    let admin = Address::from_str(&env, ADMIN_G);
    let publisher = Address::from_str(&env, PUB_G);
    let other = Address::from_str(&env, OTHER_G);
    let asset = Address::generate(&env);

    let feed_id = env.register(NavFeed, (admin.clone(),));
    let client = NavFeedClient::new(&env, &feed_id);

    // Missing mark returns NavMissing (#402)
    assert_eq!(
        client.try_get_nav(&asset).unwrap_err().unwrap(),
        NavError::NavMissing
    );

    // Unconfigured asset set_nav returns NotPublisher (#400)
    assert_eq!(
        client
            .try_set_nav(&publisher, &asset, &1_0000000, &false)
            .unwrap_err()
            .unwrap(),
        NavError::NotPublisher
    );

    // Non-admin set_publisher returns NotAdmin (#404)
    assert_eq!(
        client
            .try_set_publisher(&other, &asset, &publisher, &500)
            .unwrap_err()
            .unwrap(),
        NavError::NotAdmin
    );

    // Invalid config: step_bps == 0, step_bps > 10000, or G-address as asset
    assert_eq!(
        client
            .try_set_publisher(&admin, &asset, &publisher, &0)
            .unwrap_err()
            .unwrap(),
        NavError::InvalidConfig
    );
    assert_eq!(
        client
            .try_set_publisher(&admin, &asset, &publisher, &10_001)
            .unwrap_err()
            .unwrap(),
        NavError::InvalidConfig
    );
    assert_eq!(
        client
            .try_set_publisher(&admin, &other, &publisher, &500)
            .unwrap_err()
            .unwrap(),
        NavError::InvalidConfig
    );

    // Configure publisher with 500 bps (5%) step limit and verify admin auth
    client.set_publisher(&admin, &asset, &publisher, &500);
    let auths = env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, admin);

    // Wrong publisher rejected (#400)
    assert_eq!(
        client
            .try_set_nav(&other, &asset, &1_0000000, &false)
            .unwrap_err()
            .unwrap(),
        NavError::NotPublisher
    );

    // Invalid NAV (0, negative, > 10^18) rejected (#403)
    assert_eq!(
        client
            .try_set_nav(&publisher, &asset, &0, &false)
            .unwrap_err()
            .unwrap(),
        NavError::InvalidNav
    );
    assert_eq!(
        client
            .try_set_nav(&publisher, &asset, &-1, &false)
            .unwrap_err()
            .unwrap(),
        NavError::InvalidNav
    );
    assert_eq!(
        client
            .try_set_nav(&publisher, &asset, &(MAX_NAV_AMOUNT + 1), &false)
            .unwrap_err()
            .unwrap(),
        NavError::InvalidNav
    );

    // First mark: 1.0000000 and verify publisher auth
    let r1 = client.set_nav(&publisher, &asset, &1_0000000, &false);
    let auths = env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, publisher);
    assert_eq!(
        r1,
        NavReading {
            price: 1_0000000,
            timestamp: 1_000_000,
            age: 0
        }
    );

    // Exact 5% down (0.9500000) succeeds; +1 atom below (0.9499999) fails StepTooLarge (#401)
    assert_eq!(
        client
            .try_set_nav(&publisher, &asset, &9_499_999, &false)
            .unwrap_err()
            .unwrap(),
        NavError::StepTooLarge
    );
    // Mark unchanged after error
    assert_eq!(client.get_nav(&asset).price, 1_0000000);

    // Exact 5% increase (1.0500000) succeeds on same timestamp
    let r2 = client.set_nav(&publisher, &asset, &1_0500000, &false);
    assert_eq!(r2.price, 1_0500000);
    assert_eq!(r2.age, 0);

    // Move back to 1.0000000 (-4.76% <= 5%) then 0.9550000 (-4.5% <= 5%)
    client.set_nav(&publisher, &asset, &1_0000000, &false);
    client.set_nav(&publisher, &asset, &9_550_000, &false);

    // Demo stress beat: 0.9550000 -> 0.9000000 (-5.76% > 5%) rejected without override
    assert_eq!(
        client
            .try_set_nav(&publisher, &asset, &9_000_000, &false)
            .unwrap_err()
            .unwrap(),
        NavError::StepTooLarge
    );
    assert_eq!(client.get_nav(&asset).price, 9_550_000);

    // With override_step = true, 0.9550000 -> 0.9000000 succeeds
    env.ledger().set_timestamp(1_000_060);
    let r3 = client.set_nav(&publisher, &asset, &9_000_000, &true);
    assert_eq!(r3.price, 9_000_000);
    assert_eq!(r3.timestamp, 1_000_060);
    assert_eq!(r3.age, 0);

    // Age advances with ledger timestamp
    env.ledger().set_timestamp(1_000_360);
    let r4 = client.get_nav(&asset);
    assert_eq!(r4.age, 300);

    // Clock regression rejected (#403)
    env.ledger().set_timestamp(1_000_059);
    assert_eq!(
        client
            .try_set_nav(&publisher, &asset, &9_000_000, &false)
            .unwrap_err()
            .unwrap(),
        NavError::InvalidNav
    );

    // Bump works without mutating mark
    env.ledger().set_timestamp(1_000_400);
    client.bump(&asset);
    assert_eq!(client.get_nav(&asset).price, 9_000_000);
}
