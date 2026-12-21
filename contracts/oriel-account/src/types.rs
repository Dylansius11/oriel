use soroban_sdk::{contractclient, contracterror, contracttype, Address, Bytes, BytesN, Env};

pub const DAY_SECS: u64 = 86_400;
pub const BPS_DENOM: u32 = 10_000;
pub const MAX_AMOUNT: i128 = 1_000_000_000_000_000_000; // 10^18

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum AccountError {
    LienActive = 100,
    AccountLocked = 101,
    ApprovalDisabled = 102,
    NotMarket = 103,
    LienExceedsBalance = 104,
    UnknownDelegate = 105,
    NoDelegates = 106,
    InvalidLien = 107,
    InvalidAmount = 108,
    RescueNotAllowed = 109,
    HelperScopeViolation = 110,
    StrategyNotAllowed = 111,
    CapExceeded = 112,
    GuardianRefused = 113,
    QueueNotReady = 114,
    ProtectedBalance = 115,
    UnsupportedContext = 116,
    CollateralFrozen = 117,
    InvalidAccountConfig = 118,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AccountInit {
    pub owner: Address,
    pub market: Address,
    pub stablecoin: Address,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Lien {
    pub loan_id: u64,
    pub pledged: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PasskeyAssertion {
    pub authenticator_data: Bytes,
    pub client_data_json: Bytes,
    pub signature: BytesN<64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PasskeyConfig {
    pub public_key: BytesN<65>,
    pub rp_id_hash: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RescuePolicy {
    pub helper: Address,
    pub enabled: bool,
    pub warning_bps: u32,
    pub buffer: i128,
    pub per_call: i128,
    pub daily_cap: i128,
    pub day_spent: i128,
    pub day_index: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StrategyRecord {
    pub cap: i128,
    pub allocated: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GuardianConfig {
    pub public_key: BytesN<1312>,
    pub threshold: i128,
    pub delay_secs: u64,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum QueueStatus {
    Pending,
    Executed,
    Cancelled,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct QueuedPayment {
    pub recipient: Address,
    pub amount: i128,
    pub execute_after: u64,
    pub status: QueueStatus,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum AccountAuth {
    Delegated,
    Passkey(PasskeyAssertion),
    Helper,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum AccountKey {
    Init,
    LienCount,
    Lien(Address),
    RescuePolicy,
    Strategy(Address),
    TotalStrategyCap,
    TotalStrategyAlloc,
    Passkey,
    Guardian,
    NextQueue,
    QueuedTotal,
    Queue(u64),
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum CollateralMode {
    Owner,
    Helper,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum RepayMode {
    Ordinary,
    Rescue,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Repayment {
    pub paid: i128,
    pub debt_remaining: i128,
    pub closed: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AccountRepayment {
    pub paid: i128,
    pub debt_remaining: i128,
    pub closed: bool,
    pub loan_account: Address,
    pub asset: Address,
    pub released_pledge: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum OwnerCall {
    OpenLoan(Address, i128, i128),
    BorrowMore(u64, i128),
    AddCollateral(u64, i128),
    ReleaseCollateral(u64, i128),
    Repay(u64, i128),
    RepayAndClose(u64, i128),
    TransferAsset(Address, Address, i128),
    ApproveAsset(Address, Address, i128, u32),
    WithdrawFree(Address, i128),
    SendStable(Address, i128),
    SetAutopilotPolicy(RescuePolicy),
    SetStrategyCap(Address, i128, i128),
    SetPasskey(PasskeyConfig),
    ClearPasskey,
    SetGuardian(GuardianConfig),
    ClearGuardian,
    QueuePayment(Address, i128),
    StrategyDeposit(Address, i128),
    StrategyWithdraw(Address, i128),
}

#[contractclient(name = "MarketClient")]
pub trait MarketInterface {
    fn strategy_allowed(env: Env, strategy: Address) -> bool;
    fn open_loan_by_account(
        env: Env,
        account: Address,
        asset: Address,
        pledge: i128,
        draw: i128,
    ) -> u64;
    fn borrow_more(env: Env, loan_id: u64, draw: i128) -> i128;
    fn add_collateral_by_account(env: Env, loan_id: u64, amount: i128) -> (Address, i128);
    fn release_collateral_by_account(env: Env, loan_id: u64, amount: i128) -> (Address, i128);
    fn repay_by_account(env: Env, loan_id: u64, payer: Address, amount: i128) -> AccountRepayment;
    fn repay_and_close_by_account(
        env: Env,
        loan_id: u64,
        payer: Address,
        max_amount: i128,
    ) -> AccountRepayment;
    fn loan_debt(env: Env, loan_id: u64) -> i128;
}

#[contractclient(name = "StrategyClient")]
pub trait StrategyInterface {
    fn deposit_by_account(env: Env, account: Address, amount: i128) -> i128;
    fn withdraw_by_account(env: Env, account: Address, amount: i128) -> (i128, bool);
}
