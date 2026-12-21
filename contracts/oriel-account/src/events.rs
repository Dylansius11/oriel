use soroban_sdk::{contractevent, Address, Symbol};

#[contractevent(topics = ["LienRegistered"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LienRegistered {
    #[topic]
    pub asset: Address,
    #[topic]
    pub loan_id: u64,
    pub amount: i128,
    pub total_pledged: i128,
}

#[contractevent(topics = ["LienReleased"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LienReleased {
    #[topic]
    pub asset: Address,
    #[topic]
    pub loan_id: u64,
    pub amount: i128,
    pub residual: i128,
}

#[contractevent(topics = ["LienForeclosed"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LienForeclosed {
    #[topic]
    pub asset: Address,
    #[topic]
    pub loan_id: u64,
    pub liquidator: Address,
    pub sold: i128,
    pub cleared_pledge: i128,
}

#[contractevent(topics = ["RescuePolicySet"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RescuePolicySet {
    #[topic]
    pub helper: Address,
    pub enabled: bool,
    pub warning_bps: u32,
    pub buffer: i128,
    pub per_call: i128,
    pub daily_cap: i128,
}

#[contractevent(topics = ["RescueBufferUsed"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RescueBufferUsed {
    pub amount: i128,
    pub remaining: i128,
    pub day_spent: i128,
}

#[contractevent(topics = ["StrategyCapSet"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StrategyCapSet {
    #[topic]
    pub strategy: Address,
    pub cap: i128,
    pub total_cap: i128,
}

#[contractevent(topics = ["StrategyAllocation"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StrategyAllocation {
    #[topic]
    pub strategy: Address,
    pub allocated: i128,
    pub total_allocated: i128,
}

#[contractevent(topics = ["FreeCollateralMoved"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FreeCollateralMoved {
    #[topic]
    pub asset: Address,
    pub owner: Address,
    pub amount: i128,
}

#[contractevent(topics = ["PasskeySet"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PasskeySet {
    pub enabled: bool,
}

#[contractevent(topics = ["GuardianSet"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GuardianSet {
    pub enabled: bool,
}

#[contractevent(topics = ["PaymentQueued"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PaymentQueued {
    #[topic]
    pub id: u64,
    pub recipient: Address,
    pub amount: i128,
    pub execute_after: u64,
}

#[contractevent(topics = ["PaymentCancelled"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PaymentCancelled {
    #[topic]
    pub id: u64,
    pub amount: i128,
}

#[contractevent(topics = ["PaymentExecuted"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PaymentExecuted {
    #[topic]
    pub id: u64,
    pub recipient: Address,
    pub amount: i128,
}

#[contractevent(topics = ["StablecoinSent"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StablecoinSent {
    #[topic]
    pub recipient: Address,
    pub amount: i128,
}

#[contractevent(topics = ["OwnerCallExecuted"], data_format = "vec")]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OwnerCallExecuted {
    #[topic]
    pub action: Symbol,
}
