use crate::storage::{
    load_guardian, load_lien_count, load_passkey, load_strategy, load_total_strategy_alloc,
    load_total_strategy_cap, protected_floor,
};
use crate::types::{
    AccountError, AccountInit, AccountKey, CollateralMode, PasskeyAssertion, RepayMode,
    RescuePolicy,
};
use soroban_sdk::{
    auth::{Context, ContractContext},
    crypto::Hash,
    symbol_short, token, Address, Bytes, Env, Symbol, TryFromVal, Vec,
};

const B64URL_TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

fn encode_b64url_32(input: &[u8; 32]) -> [u8; 43] {
    let mut out = [0u8; 43];
    let mut i = 0;
    let mut o = 0;
    while i < 30 {
        let n = ((input[i] as u32) << 16) | ((input[i + 1] as u32) << 8) | (input[i + 2] as u32);
        out[o] = B64URL_TABLE[((n >> 18) & 0x3f) as usize];
        out[o + 1] = B64URL_TABLE[((n >> 12) & 0x3f) as usize];
        out[o + 2] = B64URL_TABLE[((n >> 6) & 0x3f) as usize];
        out[o + 3] = B64URL_TABLE[(n & 0x3f) as usize];
        i += 3;
        o += 4;
    }
    // Last 2 bytes (bytes 30, 31) -> 3 base64url chars without '=' padding
    let n = ((input[30] as u32) << 16) | ((input[31] as u32) << 8);
    out[40] = B64URL_TABLE[((n >> 18) & 0x3f) as usize];
    out[41] = B64URL_TABLE[((n >> 12) & 0x3f) as usize];
    out[42] = B64URL_TABLE[((n >> 6) & 0x3f) as usize];
    out
}

fn bytes_contains(haystack: &Bytes, needle: &[u8]) -> bool {
    let h_len = haystack.len() as usize;
    let n_len = needle.len();
    if n_len == 0 || h_len < n_len {
        return false;
    }
    for start in 0..=(h_len - n_len) {
        let mut matched = true;
        for (offset, &b) in needle.iter().enumerate() {
            if haystack.get((start + offset) as u32) != Some(b) {
                matched = false;
                break;
            }
        }
        if matched {
            return true;
        }
    }
    false
}

pub fn verify_passkey(
    env: &Env,
    signature_payload: &Hash<32>,
    assertion: &PasskeyAssertion,
) -> Result<(), AccountError> {
    let cfg = load_passkey(env).ok_or(AccountError::UnsupportedContext)?;

    if assertion.authenticator_data.len() < 37 {
        return Err(AccountError::UnsupportedContext);
    }
    let rp_slice: soroban_sdk::BytesN<32> = assertion
        .authenticator_data
        .slice(0..32)
        .try_into()
        .map_err(|_| AccountError::UnsupportedContext)?;
    if rp_slice != cfg.rp_id_hash {
        return Err(AccountError::UnsupportedContext);
    }
    let flags = assertion
        .authenticator_data
        .get(32)
        .ok_or(AccountError::UnsupportedContext)?;
    // Require User Present (UP) bit
    if (flags & 0x01) == 0 {
        return Err(AccountError::UnsupportedContext);
    }

    // Bind WebAuthn clientDataJSON to exact Soroban signature_payload (base64url) & assertion type
    let challenge_b64 = encode_b64url_32(&signature_payload.to_array());
    if !bytes_contains(&assertion.client_data_json, &challenge_b64)
        || !bytes_contains(&assertion.client_data_json, b"webauthn.get")
    {
        return Err(AccountError::UnsupportedContext);
    }

    let client_data_hash = env.crypto().sha256(&assertion.client_data_json);
    let mut signed_msg = assertion.authenticator_data.clone();
    signed_msg.append(&Bytes::from_slice(env, &client_data_hash.to_array()));
    let digest = env.crypto().sha256(&signed_msg);

    env.crypto()
        .secp256r1_verify(&cfg.public_key, &digest, &assertion.signature);
    Ok(())
}

fn is_owner_call_only_fn(env: &Env, fn_name: &Symbol) -> bool {
    *fn_name == Symbol::new(env, "open_loan_by_account")
        || *fn_name == Symbol::new(env, "add_collateral_by_account")
        || *fn_name == Symbol::new(env, "release_collateral_by_account")
        || *fn_name == Symbol::new(env, "repay_by_account")
        || *fn_name == Symbol::new(env, "repay_and_close_by_account")
        || *fn_name == Symbol::new(env, "deposit_by_account")
        || *fn_name == Symbol::new(env, "withdraw_by_account")
}

fn is_operational_self_call(env: &Env, fn_name: &Symbol) -> bool {
    *fn_name == Symbol::new(env, "withdraw_free")
        || *fn_name == Symbol::new(env, "send_stable")
        || *fn_name == Symbol::new(env, "queue_payment")
}

fn parse_transfer_args(
    env: &Env,
    c: &ContractContext,
) -> Result<(Address, Address, i128), AccountError> {
    if c.args.len() != 3 {
        return Err(AccountError::HelperScopeViolation);
    }
    let from = Address::try_from_val(
        env,
        &c.args.get(0).ok_or(AccountError::HelperScopeViolation)?,
    )
    .map_err(|_| AccountError::HelperScopeViolation)?;
    let to = Address::try_from_val(
        env,
        &c.args.get(1).ok_or(AccountError::HelperScopeViolation)?,
    )
    .map_err(|_| AccountError::HelperScopeViolation)?;
    let amt = i128::try_from_val(
        env,
        &c.args.get(2).ok_or(AccountError::HelperScopeViolation)?,
    )
    .map_err(|_| AccountError::HelperScopeViolation)?;
    Ok((from, to, amt))
}

fn parse_approve_amount(env: &Env, c: &ContractContext) -> Result<i128, AccountError> {
    if c.args.len() < 3 {
        return Err(AccountError::ApprovalDisabled);
    }
    i128::try_from_val(env, &c.args.get(2).ok_or(AccountError::ApprovalDisabled)?)
        .map_err(|_| AccountError::ApprovalDisabled)
}

pub fn enforce_owner_contexts(
    env: &Env,
    init: &AccountInit,
    auth_contexts: &Vec<Context>,
) -> Result<(), AccountError> {
    let lien_count = load_lien_count(env);
    let self_addr = env.current_contract_address();
    let floor = protected_floor(env)?;
    let guardian_active = load_guardian(env).is_some();
    let is_protected = floor > 0 || guardian_active;

    let mut has_rescue_parent = false;
    let mut has_market_repay_parent = false;
    let mut allowed_strategy_target: Option<Address> = None;
    let mut stable_transfer_total: i128 = 0;
    let mut stable_transfer_count: u32 = 0;

    for ctx in auth_contexts.iter() {
        match ctx {
            Context::Contract(c) => {
                // `*_by_account` entrypoints skip re-entrant account callbacks and MUST ONLY
                // be invoked directly by `OrielAccount::owner_call`, never via `__check_auth`.
                if is_owner_call_only_fn(env, &c.fn_name) {
                    return Err(AccountError::UnsupportedContext);
                }
                if env
                    .storage()
                    .persistent()
                    .has(&AccountKey::Lien(c.contract.clone()))
                {
                    return Err(AccountError::LienActive);
                }
                if c.contract == self_addr
                    && lien_count > 0
                    && !is_operational_self_call(env, &c.fn_name)
                {
                    return Err(AccountError::AccountLocked);
                }
                if c.fn_name == symbol_short!("approve") {
                    if c.contract != init.stablecoin {
                        return Err(AccountError::ApprovalDisabled);
                    }
                    if is_protected && parse_approve_amount(env, &c)? > 0 {
                        return Err(AccountError::ApprovalDisabled);
                    }
                }
                if c.contract == init.market {
                    if c.fn_name == Symbol::new(env, "rescue_repay") {
                        has_rescue_parent = true;
                    } else if c.fn_name == symbol_short!("repay")
                        || c.fn_name == Symbol::new(env, "repay_and_close")
                    {
                        has_market_repay_parent = true;
                    }
                } else if c.fn_name == symbol_short!("deposit")
                    && load_strategy(env, &c.contract).is_some_and(|s| s.cap > 0)
                {
                    allowed_strategy_target = Some(c.contract);
                }
            }
            Context::CreateContractHostFn(_) | Context::CreateContractWithCtorHostFn(_) => {
                return Err(AccountError::UnsupportedContext);
            }
        }
    }

    if !is_protected {
        return Ok(());
    }

    // Protected-mode stablecoin debit guard: direct stablecoin.transfer is allowed ONLY
    // as a child of typed market repay/rescue_repay or approved strategy deposit.
    for ctx in auth_contexts.iter() {
        if let Context::Contract(c) = ctx {
            if c.contract == init.stablecoin && c.fn_name == symbol_short!("transfer") {
                let (from, to, amt) = parse_transfer_args(env, &c)?;
                if from != self_addr || amt <= 0 {
                    return Err(AccountError::ProtectedBalance);
                }
                stable_transfer_count = stable_transfer_count
                    .checked_add(1)
                    .ok_or(AccountError::ProtectedBalance)?;
                if stable_transfer_count > 1 {
                    return Err(AccountError::ProtectedBalance);
                }
                let valid_dest = (to == init.market
                    && (has_rescue_parent || has_market_repay_parent))
                    || (allowed_strategy_target.as_ref() == Some(&to));
                if !valid_dest {
                    return Err(AccountError::ProtectedBalance);
                }
                stable_transfer_total = stable_transfer_total
                    .checked_add(amt)
                    .ok_or(AccountError::ProtectedBalance)?;
            }
        }
    }

    if stable_transfer_total > 0 && !has_rescue_parent {
        let bal = token::TokenClient::new(env, &init.stablecoin).balance(&self_addr);
        let post_bal = bal
            .checked_sub(stable_transfer_total)
            .ok_or(AccountError::ProtectedBalance)?;
        if post_bal < floor {
            return Err(AccountError::ProtectedBalance);
        }
    }

    Ok(())
}

enum HelperRoot {
    RescueRepay { max_amt: i128 },
    AddCollateral,
    StrategyDeposit { strategy: Address, max_amt: i128 },
    StrategyWithdraw,
}

pub fn enforce_helper_contexts(
    env: &Env,
    init: &AccountInit,
    policy: &RescuePolicy,
    auth_contexts: &Vec<Context>,
) -> Result<(), AccountError> {
    if !policy.enabled {
        return Err(AccountError::RescueNotAllowed);
    }

    let self_addr = env.current_contract_address();
    let mut root: Option<HelperRoot> = None;
    let mut debit_sub: Option<(Address, i128)> = None;

    for ctx in auth_contexts.iter() {
        match ctx {
            Context::Contract(c) => {
                // `*_by_account` entrypoints skip re-entrant account callbacks and MUST ONLY
                // be invoked directly by `OrielAccount::owner_call`, never via `__check_auth`.
                if is_owner_call_only_fn(env, &c.fn_name) {
                    return Err(AccountError::UnsupportedContext);
                }
                if env
                    .storage()
                    .persistent()
                    .has(&AccountKey::Lien(c.contract.clone()))
                {
                    return Err(AccountError::LienActive);
                }
                if c.fn_name == symbol_short!("approve") {
                    return Err(AccountError::ApprovalDisabled);
                }
                if c.contract == init.stablecoin && c.fn_name == symbol_short!("transfer") {
                    if debit_sub.is_some() {
                        return Err(AccountError::HelperScopeViolation);
                    }
                    let (from, to, amt) = parse_transfer_args(env, &c)?;
                    if from != self_addr || amt <= 0 {
                        return Err(AccountError::HelperScopeViolation);
                    }
                    debit_sub = Some((to, amt));
                    continue;
                }

                // Every non-transfer context must be the single allowed helper root
                if root.is_some() {
                    return Err(AccountError::HelperScopeViolation);
                }

                if c.contract == init.market && c.fn_name == symbol_short!("repay") {
                    if c.args.len() != 4 {
                        return Err(AccountError::HelperScopeViolation);
                    }
                    let payer = Address::try_from_val(
                        env,
                        &c.args.get(1).ok_or(AccountError::HelperScopeViolation)?,
                    )
                    .map_err(|_| AccountError::HelperScopeViolation)?;
                    let amt = i128::try_from_val(
                        env,
                        &c.args.get(2).ok_or(AccountError::HelperScopeViolation)?,
                    )
                    .map_err(|_| AccountError::HelperScopeViolation)?;
                    let mode = RepayMode::try_from_val(
                        env,
                        &c.args.get(3).ok_or(AccountError::HelperScopeViolation)?,
                    )
                    .map_err(|_| AccountError::HelperScopeViolation)?;

                    if payer != self_addr || mode != RepayMode::Rescue || amt <= 0 {
                        return Err(AccountError::HelperScopeViolation);
                    }
                    if amt > policy.per_call || amt > policy.buffer {
                        return Err(AccountError::CapExceeded);
                    }
                    root = Some(HelperRoot::RescueRepay { max_amt: amt });
                } else if c.contract == init.market
                    && c.fn_name == Symbol::new(env, "add_collateral")
                {
                    if c.args.len() != 3 {
                        return Err(AccountError::HelperScopeViolation);
                    }
                    let amt = i128::try_from_val(
                        env,
                        &c.args.get(1).ok_or(AccountError::HelperScopeViolation)?,
                    )
                    .map_err(|_| AccountError::HelperScopeViolation)?;
                    let mode = CollateralMode::try_from_val(
                        env,
                        &c.args.get(2).ok_or(AccountError::HelperScopeViolation)?,
                    )
                    .map_err(|_| AccountError::HelperScopeViolation)?;
                    if mode != CollateralMode::Helper || amt <= 0 {
                        return Err(AccountError::HelperScopeViolation);
                    }
                    root = Some(HelperRoot::AddCollateral);
                } else if c.fn_name == symbol_short!("deposit") {
                    let rec =
                        load_strategy(env, &c.contract).ok_or(AccountError::StrategyNotAllowed)?;
                    if rec.cap == 0 {
                        return Err(AccountError::StrategyNotAllowed);
                    }
                    if c.args.len() != 2 {
                        return Err(AccountError::HelperScopeViolation);
                    }
                    let acct = Address::try_from_val(
                        env,
                        &c.args.get(0).ok_or(AccountError::HelperScopeViolation)?,
                    )
                    .map_err(|_| AccountError::HelperScopeViolation)?;
                    let amt = i128::try_from_val(
                        env,
                        &c.args.get(1).ok_or(AccountError::HelperScopeViolation)?,
                    )
                    .map_err(|_| AccountError::HelperScopeViolation)?;
                    if acct != self_addr || amt <= 0 {
                        return Err(AccountError::HelperScopeViolation);
                    }
                    let new_alloc = rec
                        .allocated
                        .checked_add(amt)
                        .ok_or(AccountError::CapExceeded)?;
                    let new_total = load_total_strategy_alloc(env)
                        .checked_add(amt)
                        .ok_or(AccountError::CapExceeded)?;
                    if new_alloc > rec.cap || new_total > load_total_strategy_cap(env) {
                        return Err(AccountError::CapExceeded);
                    }
                    root = Some(HelperRoot::StrategyDeposit {
                        strategy: c.contract,
                        max_amt: amt,
                    });
                } else if c.fn_name == symbol_short!("withdraw") {
                    if load_strategy(env, &c.contract).is_none() {
                        return Err(AccountError::StrategyNotAllowed);
                    }
                    if c.args.len() != 2 {
                        return Err(AccountError::HelperScopeViolation);
                    }
                    let acct = Address::try_from_val(
                        env,
                        &c.args.get(0).ok_or(AccountError::HelperScopeViolation)?,
                    )
                    .map_err(|_| AccountError::HelperScopeViolation)?;
                    let amt = i128::try_from_val(
                        env,
                        &c.args.get(1).ok_or(AccountError::HelperScopeViolation)?,
                    )
                    .map_err(|_| AccountError::HelperScopeViolation)?;
                    if acct != self_addr || amt <= 0 {
                        return Err(AccountError::HelperScopeViolation);
                    }
                    root = Some(HelperRoot::StrategyWithdraw);
                } else {
                    return Err(AccountError::HelperScopeViolation);
                }
            }
            Context::CreateContractHostFn(_) | Context::CreateContractWithCtorHostFn(_) => {
                return Err(AccountError::UnsupportedContext);
            }
        }
    }

    let Some(root_kind) = root else {
        return Err(AccountError::HelperScopeViolation);
    };

    match (root_kind, debit_sub) {
        (HelperRoot::RescueRepay { max_amt }, Some((to, amt))) => {
            if to != init.market || amt > max_amt {
                return Err(AccountError::HelperScopeViolation);
            }
            Ok(())
        }
        (HelperRoot::RescueRepay { .. }, None) => Ok(()),
        (HelperRoot::AddCollateral, None) => Ok(()),
        (HelperRoot::StrategyWithdraw, None) => Ok(()),
        (HelperRoot::StrategyDeposit { strategy, max_amt }, Some((to, amt))) => {
            if to != strategy || amt > max_amt {
                return Err(AccountError::HelperScopeViolation);
            }
            let floor = protected_floor(env)?;
            let bal = token::TokenClient::new(env, &init.stablecoin).balance(&self_addr);
            let post_bal = bal.checked_sub(amt).ok_or(AccountError::ProtectedBalance)?;
            if post_bal < floor {
                return Err(AccountError::ProtectedBalance);
            }
            Ok(())
        }
        (HelperRoot::StrategyDeposit { .. }, None) => Ok(()),
        _ => Err(AccountError::HelperScopeViolation),
    }
}
