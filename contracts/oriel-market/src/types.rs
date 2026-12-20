use soroban_sdk::{contractclient, contracterror, contracttype, Address, Env, String, I256};

pub const T_SCALE: i128 = 10_000_000; // 10^7 token/NAV base units
pub const BPS_DENOM: i128 = 10_000; // 100.00%
pub const YEAR_SECS: i128 = 31_536_000; // 365 days
pub const R_SCALE: i128 = 1_000_000_000_000_000_000; // 10^18 borrow index scale
pub const MAX_AMOUNT: i128 = 1_000_000_000_000_000_000; // 10^18
pub const MAX_INDEX: i128 = 1_000_000_000_000_000_000_000; // 10^21
pub const MAX_DEBT_UNITS: i128 = 1_000_000_000_000_000_000_000_000_000_000_000_000; // 10^36

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum MarketError {
    UnknownIssuer = 300,
    AssetDisabled = 301,
    NavStale = 302,
    OverMaxLtv = 303,
    PoolCashLow = 304,
    NotForeclosable = 305,
    LiquidatorNotAllowed = 306,
    CollateralFrozen = 307,
    NotOrielAccount = 308,
    LoanNotFound = 309,
    InvalidAmount = 310,
    LoanAlreadyOpen = 311,
    LoanClosed = 312,
    NotAdmin = 313,
    InvalidConfig = 314,
    ArithmeticLimit = 315,
    LpSharesLow = 316,
    RescueNotAllowed = 317,
    StrategyNotAllowed = 318,
    PoolInsolvent = 319,
    TooFewShares = 320,
    PayoffChanged = 321,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MarketInit {
    pub admin: Address,
    pub factory: Address,
    pub stablecoin: Address,
    pub collateral: Address,
    pub issuer: Address,
    pub asset_code: String,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Params {
    pub origination_bps: u32,
    pub reserve_bps: u32,
    pub base_bps: u32,
    pub slope1_bps: u32,
    pub kink_bps: u32,
    pub slope2_bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AssetConfig {
    pub token: Address,
    pub issuer: Address,
    pub nav_feed: Address,
    pub code: String,
    pub decimals: u32,
    pub max_ltv_bps: u32,
    pub warning_bps: u32,
    pub liquidation_bps: u32,
    pub discount_bps: u32,
    pub foreclosure_fee_bps: u32,
    pub max_age_secs: u64,
    pub enabled: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pool {
    pub cash: i128,
    pub debt_units: i128,
    pub index: i128,
    pub reserve_num: I256,
    pub lp_supply: i128,
    pub last_accrual: u64,
    pub rate_bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PoolView {
    pub cash: i128,
    pub available_cash: i128,
    pub borrows: i128,
    pub reserves: i128,
    pub lp_assets: i128,
    pub lp_supply: i128,
    pub index: i128,
    pub utilization_bps: u32,
    pub rate_bps: u32,
    pub as_of: u64,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum CloseReason {
    None,
    Repaid,
    Foreclosed,
    ForeclosedBadDebt,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum LoanState {
    Open,
    AtRisk,
    Foreclosable,
    Paused,
    Closed,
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
pub struct Loan {
    pub account: Address,
    pub asset: Address,
    pub pledged: i128,
    pub debt_units: i128,
    pub opened_at: u64,
    pub closed_at: Option<u64>,
    pub close_reason: CloseReason,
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
pub struct ForeclosureReceipt {
    pub debt: i128,
    pub fee_due: i128,
    pub fee_collected: i128,
    pub price_to_liquidator: i128,
    pub shares_sold: i128,
    pub shares_unsold: i128,
    pub proceeds: i128,
    pub bad_debt: i128,
    pub reserve_loss_num: I256,
    pub lp_loss_num: I256,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LoanQuote {
    pub projected_rate_bps: u32,
    pub ltv_bps: u32,
    pub liquidation_nav: i128,
    pub origination_fee: i128,
    pub max_draw: i128,
    pub refusal: Option<u32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavReading {
    pub price: i128,
    pub timestamp: u64,
    pub age: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum MaybeNavReading {
    None,
    Some(NavReading),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Health {
    pub state: LoanState,
    pub debt: i128,
    pub pledged: i128,
    pub effective: i128,
    pub liquidation_nav: i128,
    pub ltv_bps: u32,
    pub nav: MaybeNavReading,
    pub pause_reason: Option<u32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Lien {
    pub loan_id: u64,
    pub pledged: i128,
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

pub const DAY_SECS: u64 = 86_400;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum MarketKey {
    Init,
    Params,
    Pool,
    NextLoan,
    OpenCount,
    Asset(Address),
    Liquidator(Address),
    Loan(u64),
    Active(Address),
    Lp(Address),
    Strategy(Address),
}

#[contractclient(name = "FactoryClient")]
pub trait FactoryInterface {
    fn is_oriel_account(env: Env, account: Address) -> bool;
}

#[contractclient(name = "AccountClient")]
pub trait AccountInterface {
    fn register_lien(env: Env, market: Address, asset: Address, loan_id: u64, amount: i128)
        -> Lien;
    fn release_lien(env: Env, market: Address, asset: Address, loan_id: u64, amount: i128) -> i128;
    fn release_to_liquidator(
        env: Env,
        market: Address,
        asset: Address,
        loan_id: u64,
        amount: i128,
        liquidator: Address,
    ) -> i128;
    fn liens(env: Env, asset: Address) -> Option<Lien>;
    fn autopilot_status(env: Env) -> Option<RescuePolicy>;
    fn consume_rescue(env: Env, market: Address, amount: i128) -> i128;
}

#[contractclient(name = "NavFeedClient")]
pub trait NavFeedInterface {
    fn get_nav(env: Env, asset: Address) -> NavReading;
}
