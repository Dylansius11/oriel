use crate::events::{
    FreeCollateralMoved, GuardianSet, PasskeySet, PaymentCancelled, PaymentExecuted, PaymentQueued,
    RescueBufferUsed, RescuePolicySet, StablecoinSent, StrategyAllocation, StrategyCapSet,
};
use crate::storage::{
    bump_instance, bump_persistent, is_account_address, is_contract_address, load_guardian,
    load_init, load_lien_count, load_queue, load_queued_total, load_rescue_policy, load_strategy,
    load_total_strategy_alloc, load_total_strategy_cap, protected_floor,
};
use crate::types::{
    AccountError, AccountKey, GuardianConfig, Lien, MarketClient, PasskeyConfig, QueueStatus,
    QueuedPayment, RescuePolicy, StrategyRecord, BPS_DENOM, DAY_SECS, MAX_AMOUNT,
};
use soroban_sdk::{token, xdr::ToXdr, Address, Bytes, BytesN, Env, Symbol};

fn require_unlocked(env: &Env) -> Result<Address, AccountError> {
    if load_lien_count(env) > 0 {
        return Err(AccountError::AccountLocked);
    }
    Ok(env.current_contract_address())
}

fn require_self_unlocked(env: &Env) -> Result<Address, AccountError> {
    let self_addr = env.current_contract_address();
    self_addr.require_auth();
    require_unlocked(env)
}

pub fn set_autopilot_policy(env: &Env, policy: RescuePolicy) -> Result<(), AccountError> {
    require_self_unlocked(env)?;
    set_autopilot_policy_inner(env, policy)
}

pub fn set_autopilot_policy_inner(env: &Env, policy: RescuePolicy) -> Result<(), AccountError> {
    let self_addr = require_unlocked(env)?;
    let init = load_init(env)?;

    if !is_account_address(env, &policy.helper) || policy.helper == init.owner {
        return Err(AccountError::InvalidAccountConfig);
    }
    if policy.day_spent != 0 || policy.day_index != 0 {
        return Err(AccountError::InvalidAccountConfig);
    }
    if policy.buffer < 0 || policy.per_call < 0 || policy.daily_cap < 0 {
        return Err(AccountError::InvalidAccountConfig);
    }
    if policy.buffer > MAX_AMOUNT || policy.per_call > MAX_AMOUNT || policy.daily_cap > MAX_AMOUNT {
        return Err(AccountError::InvalidAccountConfig);
    }

    if !policy.enabled {
        if policy.buffer != 0 {
            return Err(AccountError::InvalidAccountConfig);
        }
        let stored = RescuePolicy {
            day_spent: 0,
            day_index: env.ledger().timestamp() / DAY_SECS,
            ..policy
        };
        env.storage()
            .instance()
            .set(&AccountKey::RescuePolicy, &stored);
        bump_instance(env);

        RescuePolicySet {
            helper: stored.helper,
            enabled: false,
            warning_bps: stored.warning_bps,
            buffer: 0,
            per_call: stored.per_call,
            daily_cap: stored.daily_cap,
        }
        .publish(env);
        return Ok(());
    }

    if policy.warning_bps == 0
        || policy.warning_bps >= BPS_DENOM
        || policy.buffer == 0
        || policy.per_call == 0
        || policy.daily_cap < policy.per_call
    {
        return Err(AccountError::InvalidAccountConfig);
    }

    // Verify stablecoin balance covers buffer + queued payments
    let queued = load_queued_total(env);
    let required = policy
        .buffer
        .checked_add(queued)
        .ok_or(AccountError::InvalidAccountConfig)?;
    let stable_bal = token::TokenClient::new(env, &init.stablecoin).balance(&self_addr);
    if stable_bal < required {
        return Err(AccountError::ProtectedBalance);
    }

    let stored = RescuePolicy {
        day_spent: 0,
        day_index: env.ledger().timestamp() / DAY_SECS,
        ..policy
    };
    env.storage()
        .instance()
        .set(&AccountKey::RescuePolicy, &stored);
    bump_instance(env);

    RescuePolicySet {
        helper: stored.helper,
        enabled: true,
        warning_bps: stored.warning_bps,
        buffer: stored.buffer,
        per_call: stored.per_call,
        daily_cap: stored.daily_cap,
    }
    .publish(env);
    Ok(())
}

pub fn consume_rescue(env: &Env, market: Address, amount: i128) -> Result<i128, AccountError> {
    let init = load_init(env)?;
    if market != init.market {
        return Err(AccountError::NotMarket);
    }
    market.require_auth();

    if amount <= 0 || amount > MAX_AMOUNT {
        return Err(AccountError::InvalidAmount);
    }

    let mut policy = load_rescue_policy(env).ok_or(AccountError::RescueNotAllowed)?;
    if !policy.enabled {
        return Err(AccountError::RescueNotAllowed);
    }

    let today = env.ledger().timestamp() / DAY_SECS;
    if today > policy.day_index {
        policy.day_index = today;
        policy.day_spent = 0;
    }

    if amount > policy.per_call {
        return Err(AccountError::CapExceeded);
    }
    let new_day_spent = policy
        .day_spent
        .checked_add(amount)
        .ok_or(AccountError::CapExceeded)?;
    if new_day_spent > policy.daily_cap {
        return Err(AccountError::CapExceeded);
    }
    let remaining = policy
        .buffer
        .checked_sub(amount)
        .ok_or(AccountError::CapExceeded)?;
    if remaining < 0 {
        return Err(AccountError::CapExceeded);
    }

    policy.buffer = remaining;
    policy.day_spent = new_day_spent;
    env.storage()
        .instance()
        .set(&AccountKey::RescuePolicy, &policy);
    bump_instance(env);

    RescueBufferUsed {
        amount,
        remaining,
        day_spent: new_day_spent,
    }
    .publish(env);

    Ok(remaining)
}

pub fn set_strategy_cap(
    env: &Env,
    strategy: Address,
    cap: i128,
    total_cap: i128,
) -> Result<(), AccountError> {
    require_self_unlocked(env)?;
    set_strategy_cap_inner(env, strategy, cap, total_cap)
}

pub fn set_strategy_cap_inner(
    env: &Env,
    strategy: Address,
    cap: i128,
    total_cap: i128,
) -> Result<(), AccountError> {
    require_unlocked(env)?;
    let init = load_init(env)?;

    if !is_contract_address(env, &strategy)
        || cap < 0
        || total_cap < 0
        || cap > MAX_AMOUNT
        || total_cap > MAX_AMOUNT
    {
        return Err(AccountError::InvalidAccountConfig);
    }
    if cap > 0 && !MarketClient::new(env, &init.market).strategy_allowed(&strategy) {
        return Err(AccountError::StrategyNotAllowed);
    }

    let existing = load_strategy(env, &strategy).unwrap_or(StrategyRecord {
        cap: 0,
        allocated: 0,
    });
    let total_alloc = load_total_strategy_alloc(env);
    if cap < existing.allocated || total_cap < total_alloc {
        return Err(AccountError::CapExceeded);
    }

    let updated = StrategyRecord {
        cap,
        allocated: existing.allocated,
    };
    let key = AccountKey::Strategy(strategy.clone());
    env.storage().persistent().set(&key, &updated);
    bump_persistent(env, &key);
    env.storage()
        .instance()
        .set(&AccountKey::TotalStrategyCap, &total_cap);
    bump_instance(env);

    StrategyCapSet {
        strategy,
        cap,
        total_cap,
    }
    .publish(env);
    Ok(())
}

pub fn reserve_strategy(env: &Env, strategy: Address, amount: i128) -> Result<(), AccountError> {
    strategy.require_auth();
    reserve_strategy_inner(env, strategy, amount)
}

pub fn reserve_strategy_inner(
    env: &Env,
    strategy: Address,
    amount: i128,
) -> Result<(), AccountError> {
    let init = load_init(env)?;
    let key = AccountKey::Strategy(strategy.clone());
    let mut rec = load_strategy(env, &strategy).ok_or(AccountError::StrategyNotAllowed)?;

    if amount <= 0 || amount > MAX_AMOUNT {
        return Err(AccountError::InvalidAmount);
    }
    if rec.cap == 0 || !MarketClient::new(env, &init.market).strategy_allowed(&strategy) {
        return Err(AccountError::StrategyNotAllowed);
    }

    let new_alloc = rec
        .allocated
        .checked_add(amount)
        .ok_or(AccountError::CapExceeded)?;
    if new_alloc > rec.cap {
        return Err(AccountError::CapExceeded);
    }
    let total_cap = load_total_strategy_cap(env);
    let new_total = load_total_strategy_alloc(env)
        .checked_add(amount)
        .ok_or(AccountError::CapExceeded)?;
    if new_total > total_cap {
        return Err(AccountError::CapExceeded);
    }

    rec.allocated = new_alloc;
    env.storage().persistent().set(&key, &rec);
    bump_persistent(env, &key);
    env.storage()
        .instance()
        .set(&AccountKey::TotalStrategyAlloc, &new_total);
    bump_instance(env);

    StrategyAllocation {
        strategy,
        allocated: new_alloc,
        total_allocated: new_total,
    }
    .publish(env);
    Ok(())
}

pub fn clear_strategy(env: &Env, strategy: Address) -> Result<(), AccountError> {
    strategy.require_auth();
    clear_strategy_inner(env, strategy)
}

pub fn clear_strategy_inner(env: &Env, strategy: Address) -> Result<(), AccountError> {
    let key = AccountKey::Strategy(strategy.clone());
    let mut rec = load_strategy(env, &strategy).ok_or(AccountError::StrategyNotAllowed)?;

    let prev = rec.allocated;
    rec.allocated = 0;
    env.storage().persistent().set(&key, &rec);
    bump_persistent(env, &key);

    let new_total = load_total_strategy_alloc(env).saturating_sub(prev);
    env.storage()
        .instance()
        .set(&AccountKey::TotalStrategyAlloc, &new_total);
    bump_instance(env);

    StrategyAllocation {
        strategy,
        allocated: 0,
        total_allocated: new_total,
    }
    .publish(env);
    Ok(())
}

pub fn withdraw_free(env: &Env, asset: Address, amount: i128) -> Result<i128, AccountError> {
    let self_addr = env.current_contract_address();
    self_addr.require_auth();
    withdraw_free_inner(env, asset, amount)
}

pub fn withdraw_free_inner(env: &Env, asset: Address, amount: i128) -> Result<i128, AccountError> {
    let self_addr = env.current_contract_address();
    let init = load_init(env)?;

    if !is_contract_address(env, &asset) || asset == init.stablecoin {
        return Err(AccountError::InvalidAccountConfig);
    }
    if amount <= 0 || amount > MAX_AMOUNT {
        return Err(AccountError::InvalidAmount);
    }

    let pledged = env
        .storage()
        .persistent()
        .get::<AccountKey, Lien>(&AccountKey::Lien(asset.clone()))
        .map(|l| l.pledged)
        .unwrap_or(0);

    let sac = token::StellarAssetClient::new(env, &asset);
    let bal = sac.balance(&self_addr);
    let post_bal = bal
        .checked_sub(amount)
        .ok_or(AccountError::LienExceedsBalance)?;
    if post_bal < pledged {
        return Err(AccountError::LienExceedsBalance);
    }

    let acct_auth = matches!(sac.try_authorized(&self_addr), Ok(Ok(true)));
    let owner_auth = matches!(sac.try_authorized(&init.owner), Ok(Ok(true)));
    if !acct_auth || !owner_auth {
        return Err(AccountError::CollateralFrozen);
    }

    sac.transfer(&self_addr, &init.owner, &amount);

    FreeCollateralMoved {
        asset,
        owner: init.owner,
        amount,
    }
    .publish(env);

    Ok(amount)
}

pub fn set_passkey(env: &Env, config: Option<PasskeyConfig>) -> Result<(), AccountError> {
    require_self_unlocked(env)?;
    set_passkey_inner(env, config)
}

pub fn set_passkey_inner(env: &Env, config: Option<PasskeyConfig>) -> Result<(), AccountError> {
    require_unlocked(env)?;
    let enabled = match config {
        Some(cfg) => {
            // Uncompressed SEC-1 P-256 key starts with 0x04
            if cfg.public_key.get(0) != Some(0x04) {
                return Err(AccountError::InvalidAccountConfig);
            }
            env.storage().instance().set(&AccountKey::Passkey, &cfg);
            true
        }
        None => {
            env.storage().instance().remove(&AccountKey::Passkey);
            false
        }
    };
    bump_instance(env);
    PasskeySet { enabled }.publish(env);
    Ok(())
}

pub fn set_guardian(env: &Env, config: Option<GuardianConfig>) -> Result<(), AccountError> {
    require_self_unlocked(env)?;
    set_guardian_inner(env, config)
}

pub fn set_guardian_inner(env: &Env, config: Option<GuardianConfig>) -> Result<(), AccountError> {
    require_unlocked(env)?;
    if load_queued_total(env) > 0 {
        return Err(AccountError::ProtectedBalance);
    }
    let enabled = match config {
        Some(cfg) => {
            if cfg.threshold <= 0 || cfg.threshold > MAX_AMOUNT || cfg.delay_secs == 0 {
                return Err(AccountError::InvalidAccountConfig);
            }
            env.storage().instance().set(&AccountKey::Guardian, &cfg);
            true
        }
        None => {
            env.storage().instance().remove(&AccountKey::Guardian);
            false
        }
    };
    bump_instance(env);
    GuardianSet { enabled }.publish(env);
    Ok(())
}

pub fn queue_payment(env: &Env, recipient: Address, amount: i128) -> Result<u64, AccountError> {
    let self_addr = env.current_contract_address();
    self_addr.require_auth();
    queue_payment_inner(env, recipient, amount)
}

pub fn queue_payment_inner(
    env: &Env,
    recipient: Address,
    amount: i128,
) -> Result<u64, AccountError> {
    let self_addr = env.current_contract_address();
    let init = load_init(env)?;

    let guardian = load_guardian(env).ok_or(AccountError::InvalidAccountConfig)?;
    if amount <= 0 || amount > MAX_AMOUNT || recipient == self_addr {
        return Err(AccountError::InvalidAmount);
    }

    let floor = protected_floor(env)?;
    let needed = floor
        .checked_add(amount)
        .ok_or(AccountError::ProtectedBalance)?;
    let bal = token::TokenClient::new(env, &init.stablecoin).balance(&self_addr);
    if bal < needed {
        return Err(AccountError::ProtectedBalance);
    }

    let id: u64 = env
        .storage()
        .instance()
        .get(&AccountKey::NextQueue)
        .unwrap_or(1);
    let next_id = id.checked_add(1).ok_or(AccountError::InvalidAmount)?;
    let now = env.ledger().timestamp();
    let execute_after = if amount >= guardian.threshold {
        now.saturating_add(guardian.delay_secs)
    } else {
        now
    };

    let item = QueuedPayment {
        recipient: recipient.clone(),
        amount,
        execute_after,
        status: QueueStatus::Pending,
    };
    let key = AccountKey::Queue(id);
    env.storage().persistent().set(&key, &item);
    bump_persistent(env, &key);

    let new_queued = load_queued_total(env)
        .checked_add(amount)
        .ok_or(AccountError::ProtectedBalance)?;
    env.storage()
        .instance()
        .set(&AccountKey::QueuedTotal, &new_queued);
    env.storage()
        .instance()
        .set(&AccountKey::NextQueue, &next_id);
    bump_instance(env);

    PaymentQueued {
        id,
        recipient,
        amount,
        execute_after,
    }
    .publish(env);
    Ok(id)
}

pub fn build_cancel_message(env: &Env, account: &Address, id: u64, item: &QueuedPayment) -> Bytes {
    let domain = Symbol::new(env, "ORIEL_CANCEL_V0");
    let net_id: BytesN<32> = env.ledger().network_id();
    let tuple = (
        domain,
        net_id,
        account.clone(),
        id,
        item.recipient.clone(),
        item.amount,
        item.execute_after,
    );
    tuple.to_xdr(env)
}

pub fn cancel_payment(env: &Env, id: u64, signature: BytesN<2420>) -> Result<(), AccountError> {
    let guardian = load_guardian(env).ok_or(AccountError::GuardianRefused)?;
    let key = AccountKey::Queue(id);
    let mut item = load_queue(env, id).ok_or(AccountError::GuardianRefused)?;
    if item.status != QueueStatus::Pending {
        return Err(AccountError::GuardianRefused);
    }
    let now = env.ledger().timestamp();
    if now >= item.execute_after {
        return Err(AccountError::GuardianRefused);
    }

    let self_addr = env.current_contract_address();
    let msg = build_cancel_message(env, &self_addr, id, &item);
    let empty_ctx = Bytes::new(env);
    env.crypto()
        .ml_dsa_44_verify(&guardian.public_key, &msg, &signature, &empty_ctx);

    item.status = QueueStatus::Cancelled;
    env.storage().persistent().set(&key, &item);
    bump_persistent(env, &key);

    let new_queued = load_queued_total(env).saturating_sub(item.amount);
    env.storage()
        .instance()
        .set(&AccountKey::QueuedTotal, &new_queued);
    bump_instance(env);

    PaymentCancelled {
        id,
        amount: item.amount,
    }
    .publish(env);
    Ok(())
}

pub fn execute_payment(env: &Env, id: u64) -> Result<i128, AccountError> {
    let init = load_init(env)?;
    let key = AccountKey::Queue(id);
    let mut item = load_queue(env, id).ok_or(AccountError::InvalidAmount)?;
    if item.status != QueueStatus::Pending {
        return Err(AccountError::InvalidAmount);
    }
    if env.ledger().timestamp() < item.execute_after {
        return Err(AccountError::QueueNotReady);
    }

    let self_addr = env.current_contract_address();
    let stable = token::TokenClient::new(env, &init.stablecoin);
    let bal = stable.balance(&self_addr);
    let remaining_queued = load_queued_total(env).saturating_sub(item.amount);
    let buffer = load_rescue_policy(env)
        .filter(|p| p.enabled)
        .map(|p| p.buffer)
        .unwrap_or(0);
    let post_floor = remaining_queued
        .checked_add(buffer)
        .ok_or(AccountError::ProtectedBalance)?;
    let post_bal = bal
        .checked_sub(item.amount)
        .ok_or(AccountError::ProtectedBalance)?;
    if post_bal < post_floor {
        return Err(AccountError::ProtectedBalance);
    }

    item.status = QueueStatus::Executed;
    env.storage().persistent().set(&key, &item);
    bump_persistent(env, &key);
    env.storage()
        .instance()
        .set(&AccountKey::QueuedTotal, &remaining_queued);
    bump_instance(env);

    stable.transfer(&self_addr, &item.recipient, &item.amount);

    PaymentExecuted {
        id,
        recipient: item.recipient,
        amount: item.amount,
    }
    .publish(env);
    Ok(item.amount)
}

pub fn send_stable(env: &Env, recipient: Address, amount: i128) -> Result<i128, AccountError> {
    let self_addr = env.current_contract_address();
    self_addr.require_auth();
    send_stable_inner(env, recipient, amount)
}

pub fn send_stable_inner(
    env: &Env,
    recipient: Address,
    amount: i128,
) -> Result<i128, AccountError> {
    let self_addr = env.current_contract_address();
    let init = load_init(env)?;

    if load_guardian(env).is_some() {
        return Err(AccountError::ProtectedBalance);
    }
    if amount <= 0 || amount > MAX_AMOUNT || recipient == self_addr {
        return Err(AccountError::InvalidAmount);
    }

    let floor = protected_floor(env)?;
    let stable = token::TokenClient::new(env, &init.stablecoin);
    let bal = stable.balance(&self_addr);
    let post_bal = bal
        .checked_sub(amount)
        .ok_or(AccountError::ProtectedBalance)?;
    if post_bal < floor {
        return Err(AccountError::ProtectedBalance);
    }

    stable.transfer(&self_addr, &recipient, &amount);

    StablecoinSent { recipient, amount }.publish(env);
    Ok(amount)
}
