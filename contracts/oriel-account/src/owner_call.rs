use crate::events::OwnerCallExecuted;
use crate::storage::{
    bump_instance, is_contract_address, load_guardian, load_init, load_strategy, protected_floor,
};
use crate::types::{
    AccountError, AccountKey, MarketClient, OwnerCall, Repayment, StrategyClient, MAX_AMOUNT,
};
use crate::{register_lien_inner, release_lien_inner, tier1};
use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    symbol_short, token, vec, Address, Env, IntoVal, Symbol, Val,
};

fn authorize_exact_stable_transfer(
    env: &Env,
    stablecoin: &Address,
    from: &Address,
    to: &Address,
    amount: i128,
) {
    let args = (from.clone(), to.clone(), amount).into_val(env);
    let entry = InvokerContractAuthEntry::Contract(SubContractInvocation {
        context: ContractContext {
            contract: stablecoin.clone(),
            fn_name: symbol_short!("transfer"),
            args,
        },
        sub_invocations: vec![env],
    });
    env.authorize_as_current_contract(vec![env, entry]);
}

fn check_protected_floor(
    env: &Env,
    stablecoin: &Address,
    self_addr: &Address,
    debit: i128,
) -> Result<(), AccountError> {
    let floor = protected_floor(env)?;
    if floor > 0 {
        let bal = token::TokenClient::new(env, stablecoin).balance(self_addr);
        let post_bal = bal
            .checked_sub(debit)
            .ok_or(AccountError::ProtectedBalance)?;
        if post_bal < floor {
            return Err(AccountError::ProtectedBalance);
        }
    }
    Ok(())
}

pub fn execute_owner_call(env: &Env, call: OwnerCall) -> Result<Val, AccountError> {
    let init = load_init(env)?;
    // R1: Always authenticate the immutable classic G-address owner first.
    init.owner.require_auth();
    bump_instance(env);

    let self_addr = env.current_contract_address();

    let (action, result): (Symbol, Val) = match call {
        OwnerCall::OpenLoan(asset, pledge, draw) => {
            if !is_contract_address(env, &asset) || asset == init.stablecoin {
                return Err(AccountError::InvalidAccountConfig);
            }
            if !(1..=MAX_AMOUNT).contains(&pledge) {
                return Err(AccountError::InvalidAmount);
            }
            let bal = token::TokenClient::new(env, &asset).balance(&self_addr);
            if bal < pledge {
                return Err(AccountError::LienExceedsBalance);
            }
            // Non-reentrant call into market; lien is registered atomically in this frame.
            let loan_id = MarketClient::new(env, &init.market)
                .open_loan_by_account(&self_addr, &asset, &pledge, &draw);
            register_lien_inner(env, &init, asset, loan_id, pledge)?;
            (Symbol::new(env, "open_loan"), loan_id.into_val(env))
        }
        OwnerCall::BorrowMore(loan_id, draw) => {
            let debt_after = MarketClient::new(env, &init.market).borrow_more(&loan_id, &draw);
            (Symbol::new(env, "borrow_more"), debt_after.into_val(env))
        }
        OwnerCall::AddCollateral(loan_id, amount) => {
            let (asset, total_pledged) =
                MarketClient::new(env, &init.market).add_collateral_by_account(&loan_id, &amount);
            register_lien_inner(env, &init, asset, loan_id, amount)?;
            (
                Symbol::new(env, "add_collateral"),
                total_pledged.into_val(env),
            )
        }
        OwnerCall::ReleaseCollateral(loan_id, amount) => {
            let (asset, total_pledged) = MarketClient::new(env, &init.market)
                .release_collateral_by_account(&loan_id, &amount);
            release_lien_inner(env, asset, loan_id, amount)?;
            (
                Symbol::new(env, "release_collateral"),
                total_pledged.into_val(env),
            )
        }
        OwnerCall::Repay(loan_id, amount) => {
            if !(1..=MAX_AMOUNT).contains(&amount) {
                return Err(AccountError::InvalidAmount);
            }
            let market = MarketClient::new(env, &init.market);
            let debt = market.loan_debt(&loan_id);
            let paid = amount.min(debt);
            if paid > 0 {
                check_protected_floor(env, &init.stablecoin, &self_addr, paid)?;
                let stable = token::TokenClient::new(env, &init.stablecoin);
                if stable.allowance(&self_addr, &init.market) < paid {
                    authorize_exact_stable_transfer(
                        env,
                        &init.stablecoin,
                        &self_addr,
                        &init.market,
                        paid,
                    );
                }
            }
            let raw = market.repay_by_account(&loan_id, &self_addr, &amount);
            if raw.closed && raw.released_pledge > 0 && raw.loan_account == self_addr {
                release_lien_inner(env, raw.asset, loan_id, raw.released_pledge)?;
            }
            let rep = Repayment {
                paid: raw.paid,
                debt_remaining: raw.debt_remaining,
                closed: raw.closed,
            };
            (Symbol::new(env, "repay"), rep.into_val(env))
        }
        OwnerCall::RepayAndClose(loan_id, max_amount) => {
            if !(1..=MAX_AMOUNT).contains(&max_amount) {
                return Err(AccountError::InvalidAmount);
            }
            let market = MarketClient::new(env, &init.market);
            let debt = market.loan_debt(&loan_id);
            if debt > 0 && debt <= max_amount {
                check_protected_floor(env, &init.stablecoin, &self_addr, debt)?;
                let stable = token::TokenClient::new(env, &init.stablecoin);
                if stable.allowance(&self_addr, &init.market) < debt {
                    authorize_exact_stable_transfer(
                        env,
                        &init.stablecoin,
                        &self_addr,
                        &init.market,
                        debt,
                    );
                }
            }
            let raw = market.repay_and_close_by_account(&loan_id, &self_addr, &max_amount);
            if raw.closed && raw.released_pledge > 0 && raw.loan_account == self_addr {
                release_lien_inner(env, raw.asset, loan_id, raw.released_pledge)?;
            }
            let rep = Repayment {
                paid: raw.paid,
                debt_remaining: raw.debt_remaining,
                closed: raw.closed,
            };
            (Symbol::new(env, "repay_and_close"), rep.into_val(env))
        }
        OwnerCall::TransferAsset(asset, to, amount) => {
            if !is_contract_address(env, &asset) || asset == self_addr {
                return Err(AccountError::InvalidAccountConfig);
            }
            if asset == init.market {
                return Err(AccountError::UnsupportedContext);
            }
            // R4: Any asset with an active lien is refused with LienActive (#100).
            // Free surplus above the lien must exit via WithdrawFree to the immutable owner.
            if env
                .storage()
                .persistent()
                .has(&AccountKey::Lien(asset.clone()))
            {
                return Err(AccountError::LienActive);
            }
            if !(1..=MAX_AMOUNT).contains(&amount) || to == self_addr {
                return Err(AccountError::InvalidAmount);
            }
            if asset == init.stablecoin {
                if load_guardian(env).is_some() {
                    return Err(AccountError::ProtectedBalance);
                }
                check_protected_floor(env, &init.stablecoin, &self_addr, amount)?;
            }
            token::TokenClient::new(env, &asset).transfer(&self_addr, &to, &amount);
            (Symbol::new(env, "transfer_asset"), ().into_val(env))
        }
        OwnerCall::ApproveAsset(asset, spender, amount, live_until) => {
            if !is_contract_address(env, &asset) || asset == self_addr {
                return Err(AccountError::InvalidAccountConfig);
            }
            if env
                .storage()
                .persistent()
                .has(&AccountKey::Lien(asset.clone()))
            {
                return Err(AccountError::LienActive);
            }
            if asset != init.stablecoin {
                return Err(AccountError::ApprovalDisabled);
            }
            if !(0..=MAX_AMOUNT).contains(&amount) {
                return Err(AccountError::InvalidAmount);
            }
            let is_protected = protected_floor(env)? > 0 || load_guardian(env).is_some();
            if is_protected && amount > 0 {
                return Err(AccountError::ApprovalDisabled);
            }
            token::TokenClient::new(env, &asset).approve(
                &self_addr,
                &spender,
                &amount,
                &live_until,
            );
            (Symbol::new(env, "approve_asset"), ().into_val(env))
        }
        OwnerCall::WithdrawFree(asset, amount) => {
            let moved = tier1::withdraw_free_inner(env, asset, amount)?;
            (Symbol::new(env, "withdraw_free"), moved.into_val(env))
        }
        OwnerCall::SendStable(recipient, amount) => {
            let sent = tier1::send_stable_inner(env, recipient, amount)?;
            (Symbol::new(env, "send_stable"), sent.into_val(env))
        }
        OwnerCall::SetAutopilotPolicy(policy) => {
            tier1::set_autopilot_policy_inner(env, policy)?;
            (Symbol::new(env, "set_autopilot_policy"), ().into_val(env))
        }
        OwnerCall::SetStrategyCap(strategy, cap, total_cap) => {
            tier1::set_strategy_cap_inner(env, strategy, cap, total_cap)?;
            (Symbol::new(env, "set_strategy_cap"), ().into_val(env))
        }
        OwnerCall::SetPasskey(config) => {
            tier1::set_passkey_inner(env, Some(config))?;
            (Symbol::new(env, "set_passkey"), ().into_val(env))
        }
        OwnerCall::ClearPasskey => {
            tier1::set_passkey_inner(env, None)?;
            (Symbol::new(env, "clear_passkey"), ().into_val(env))
        }
        OwnerCall::SetGuardian(config) => {
            tier1::set_guardian_inner(env, Some(config))?;
            (Symbol::new(env, "set_guardian"), ().into_val(env))
        }
        OwnerCall::ClearGuardian => {
            tier1::set_guardian_inner(env, None)?;
            (Symbol::new(env, "clear_guardian"), ().into_val(env))
        }
        OwnerCall::QueuePayment(recipient, amount) => {
            let id = tier1::queue_payment_inner(env, recipient, amount)?;
            (Symbol::new(env, "queue_payment"), id.into_val(env))
        }
        OwnerCall::StrategyDeposit(strategy, amount) => {
            // Reserve cap atomically before non-reentrant strategy deposit; rolls back on failure.
            tier1::reserve_strategy_inner(env, strategy.clone(), amount)?;
            check_protected_floor(env, &init.stablecoin, &self_addr, amount)?;
            authorize_exact_stable_transfer(env, &init.stablecoin, &self_addr, &strategy, amount);
            let minted =
                StrategyClient::new(env, &strategy).deposit_by_account(&self_addr, &amount);
            (Symbol::new(env, "strategy_deposit"), minted.into_val(env))
        }
        OwnerCall::StrategyWithdraw(strategy, amount) => {
            if load_strategy(env, &strategy).is_none() {
                return Err(AccountError::StrategyNotAllowed);
            }
            if !(1..=MAX_AMOUNT).contains(&amount) {
                return Err(AccountError::InvalidAmount);
            }
            let (out, cleared) =
                StrategyClient::new(env, &strategy).withdraw_by_account(&self_addr, &amount);
            if cleared {
                tier1::clear_strategy_inner(env, strategy)?;
            }
            (Symbol::new(env, "strategy_withdraw"), out.into_val(env))
        }
    };

    OwnerCallExecuted { action }.publish(env);
    Ok(result)
}
