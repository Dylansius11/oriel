use crate::types::{CloseReason, ForeclosureReceipt, Params};
use soroban_sdk::{contractevent, Address, String, I256};

#[contractevent(topics = ["AssetSet"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AssetSet {
    #[topic]
    pub token: Address,
    pub issuer: Address,
    pub code: String,
    pub enabled: bool,
}

#[contractevent(topics = ["LiquidatorSet"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LiquidatorSet {
    #[topic]
    pub liquidator: Address,
    pub allowed: bool,
}

#[contractevent(topics = ["ParamsSet"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ParamsSet {
    pub params: Params,
}

#[contractevent(topics = ["StrategySet"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StrategySet {
    #[topic]
    pub strategy: Address,
    pub allowed: bool,
}

#[contractevent(topics = ["LpDeposit"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LpDeposit {
    #[topic]
    pub lp: Address,
    pub amount: i128,
    pub minted: i128,
}

#[contractevent(topics = ["LpWithdraw"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LpWithdraw {
    #[topic]
    pub lp: Address,
    pub burned: i128,
    pub amount: i128,
}

#[contractevent(topics = ["LoanOpened"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LoanOpened {
    #[topic]
    pub loan_id: u64,
    #[topic]
    pub account: Address,
    pub asset: Address,
    pub pledged: i128,
    pub draw: i128,
    pub origination_fee: i128,
    pub debt: i128,
    pub nav: i128,
    pub ltv_bps: u32,
}

#[contractevent(topics = ["LoanDrawn"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LoanDrawn {
    #[topic]
    pub loan_id: u64,
    #[topic]
    pub account: Address,
    pub draw: i128,
    pub origination_fee: i128,
    pub debt_after: i128,
}

#[contractevent(topics = ["CollateralAdded"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CollateralAdded {
    #[topic]
    pub loan_id: u64,
    #[topic]
    pub account: Address,
    pub added: i128,
    pub total_pledged: i128,
}

#[contractevent(topics = ["CollateralReleased"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CollateralReleased {
    #[topic]
    pub loan_id: u64,
    #[topic]
    pub account: Address,
    pub released: i128,
    pub total_pledged: i128,
}

#[contractevent(topics = ["LoanRepaid"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LoanRepaid {
    #[topic]
    pub loan_id: u64,
    #[topic]
    pub payer: Address,
    pub paid: i128,
    pub debt_remaining: i128,
}

#[contractevent(topics = ["RescueRepaid"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RescueRepaid {
    #[topic]
    pub loan_id: u64,
    #[topic]
    pub account: Address,
    pub paid: i128,
    pub buffer_remaining: i128,
}

#[contractevent(topics = ["LoanClosed"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LoanClosed {
    #[topic]
    pub loan_id: u64,
    #[topic]
    pub account: Address,
    pub close_reason: CloseReason,
    pub timestamp: u64,
}

#[contractevent(topics = ["Foreclosed"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Foreclosed {
    #[topic]
    pub loan_id: u64,
    #[topic]
    pub liquidator: Address,
    pub account: Address,
    pub receipt: ForeclosureReceipt,
}

#[contractevent(topics = ["BadDebt"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BadDebt {
    #[topic]
    pub loan_id: u64,
    #[topic]
    pub account: Address,
    pub unpaid: i128,
    pub reserve_loss_num: I256,
    pub lp_loss_num: I256,
}
