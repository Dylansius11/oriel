import { Buffer } from "buffer";
import { Address } from "@stellar/stellar-sdk";
import {
  AssembledTransaction,
  Client as ContractClient,
  ClientOptions as ContractClientOptions,
  MethodOptions,
  Result,
  Spec as ContractSpec,
} from "@stellar/stellar-sdk/contract";
import type {
  u32,
  i32,
  u64,
  i64,
  u128,
  i128,
  u256,
  i256,
  Option,
  Timepoint,
  Duration,
} from "@stellar/stellar-sdk/contract";
export * from "@stellar/stellar-sdk";
export * as contract from "@stellar/stellar-sdk/contract";
export * as rpc from "@stellar/stellar-sdk/rpc";

if (typeof window !== "undefined") {
  //@ts-ignore Buffer exists
  window.Buffer = window.Buffer || Buffer;
}


export const networks = {
  testnet: {
    networkPassphrase: "Test SDF Network ; September 2015",
    contractId: "CBM7KFA44IUA7MW7IFTAQZAH5LT5UMKZYLZRCO2GKMP2P5MCWXD3WK4H",
  }
} as const


export interface Loan {
  account: string;
  asset: string;
  close_reason: CloseReason;
  closed_at: Option<u64>;
  debt_units: i128;
  opened_at: u64;
  pledged: i128;
}


export interface Health {
  debt: i128;
  effective: i128;
  liquidation_nav: i128;
  ltv_bps: u32;
  nav: MaybeNavReading;
  pause_reason: Option<u32>;
  pledged: i128;
  state: LoanState;
}


export interface Params {
  base_bps: u32;
  kink_bps: u32;
  origination_bps: u32;
  reserve_bps: u32;
  slope1_bps: u32;
  slope2_bps: u32;
}


export interface PoolView {
  as_of: u64;
  available_cash: i128;
  borrows: i128;
  cash: i128;
  index: i128;
  lp_assets: i128;
  lp_supply: i128;
  rate_bps: u32;
  reserves: i128;
  utilization_bps: u32;
}


export interface LoanQuote {
  liquidation_nav: i128;
  ltv_bps: u32;
  max_draw: i128;
  origination_fee: i128;
  projected_rate_bps: u32;
  refusal: Option<u32>;
}

export type LoanState = {tag: "Open", values: void} | {tag: "AtRisk", values: void} | {tag: "Foreclosable", values: void} | {tag: "Paused", values: void} | {tag: "Closed", values: void};


export interface Repayment {
  closed: boolean;
  debt_remaining: i128;
  paid: i128;
}

export type RepayMode = {tag: "Ordinary", values: void} | {tag: "Rescue", values: void};


export interface MarketInit {
  admin: string;
  asset_code: string;
  collateral: string;
  factory: string;
  issuer: string;
  stablecoin: string;
}


export interface NavReading {
  age: u64;
  price: i128;
  timestamp: u64;
}


export interface AssetConfig {
  code: string;
  decimals: u32;
  discount_bps: u32;
  enabled: boolean;
  foreclosure_fee_bps: u32;
  issuer: string;
  liquidation_bps: u32;
  max_age_secs: u64;
  max_ltv_bps: u32;
  nav_feed: string;
  token: string;
  warning_bps: u32;
}

export type CloseReason = {tag: "None", values: void} | {tag: "Repaid", values: void} | {tag: "Foreclosed", values: void} | {tag: "ForeclosedBadDebt", values: void};

export const MarketError = {
  300: {message:"UnknownIssuer"},
  301: {message:"AssetDisabled"},
  302: {message:"NavStale"},
  303: {message:"OverMaxLtv"},
  304: {message:"PoolCashLow"},
  305: {message:"NotForeclosable"},
  306: {message:"LiquidatorNotAllowed"},
  307: {message:"CollateralFrozen"},
  308: {message:"NotOrielAccount"},
  309: {message:"LoanNotFound"},
  310: {message:"InvalidAmount"},
  311: {message:"LoanAlreadyOpen"},
  312: {message:"LoanClosed"},
  313: {message:"NotAdmin"},
  314: {message:"InvalidConfig"},
  315: {message:"ArithmeticLimit"},
  316: {message:"LpSharesLow"},
  317: {message:"RescueNotAllowed"},
  318: {message:"StrategyNotAllowed"},
  319: {message:"PoolInsolvent"},
  320: {message:"TooFewShares"},
  321: {message:"PayoffChanged"}
}

export type CollateralMode = {tag: "Owner", values: void} | {tag: "Helper", values: void};

export type MaybeNavReading = {tag: "None", values: void} | {tag: "Some", values: readonly [NavReading]};


export interface AccountRepayment {
  asset: string;
  closed: boolean;
  debt_remaining: i128;
  loan_account: string;
  paid: i128;
  released_pledge: i128;
}


export interface ForeclosureReceipt {
  bad_debt: i128;
  debt: i128;
  fee_collected: i128;
  fee_due: i128;
  lp_loss_num: i256;
  price_to_liquidator: i128;
  proceeds: i128;
  reserve_loss_num: i256;
  shares_sold: i128;
  shares_unsold: i128;
}
















export interface Client {
  /**
   * Construct and simulate a bump transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  bump: ({loan_id, lp, liquidator, strategy}: {loan_id: Option<u64>, lp: Option<string>, liquidator: Option<string>, strategy: Option<string>}, options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a repay transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  repay: ({loan_id, payer, amount, mode}: {loan_id: u64, payer: string, amount: i128, mode: RepayMode}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Repayment>>>

  /**
   * Construct and simulate a health transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  health: ({loan_id}: {loan_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Health>>>

  /**
   * Construct and simulate a deposit transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  deposit: ({lp, amount, min_shares}: {lp: string, amount: i128, min_shares: i128}, options?: MethodOptions) => Promise<AssembledTransaction<Result<i128>>>

  /**
   * Construct and simulate a factory transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  factory: (options?: MethodOptions) => Promise<AssembledTransaction<string>>

  /**
   * Construct and simulate a get_loan transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  get_loan: ({loan_id}: {loan_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Loan>>>

  /**
   * Construct and simulate a withdraw transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  withdraw: ({lp, shares, min_amount}: {lp: string, shares: i128, min_amount: i128}, options?: MethodOptions) => Promise<AssembledTransaction<Result<i128>>>

  /**
   * Construct and simulate a foreclose transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  foreclose: ({loan_id, liquidator}: {loan_id: u64, liquidator: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<ForeclosureReceipt>>>

  /**
   * Construct and simulate a loan_debt transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  loan_debt: ({loan_id}: {loan_id: u64}, options?: MethodOptions) => Promise<AssembledTransaction<Result<i128>>>

  /**
   * Construct and simulate a open_loan transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  open_loan: ({account, asset, pledge, draw}: {account: string, asset: string, pledge: i128, draw: i128}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u64>>>

  /**
   * Construct and simulate a set_asset transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  set_asset: ({admin, config}: {admin: string, config: AssetConfig}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a lp_balance transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  lp_balance: ({lp}: {lp: string}, options?: MethodOptions) => Promise<AssembledTransaction<i128>>

  /**
   * Construct and simulate a pool_state transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  pool_state: (options?: MethodOptions) => Promise<AssembledTransaction<Result<PoolView>>>

  /**
   * Construct and simulate a quote_loan transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  quote_loan: ({asset, shares, draw}: {asset: string, shares: i128, draw: i128}, options?: MethodOptions) => Promise<AssembledTransaction<LoanQuote>>

  /**
   * Construct and simulate a set_params transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  set_params: ({admin, params}: {admin: string, params: Params}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a stablecoin transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  stablecoin: (options?: MethodOptions) => Promise<AssembledTransaction<string>>

  /**
   * Construct and simulate a active_loan transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  active_loan: ({account}: {account: string}, options?: MethodOptions) => Promise<AssembledTransaction<Option<u64>>>

  /**
   * Construct and simulate a borrow_more transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  borrow_more: ({loan_id, draw}: {loan_id: u64, draw: i128}, options?: MethodOptions) => Promise<AssembledTransaction<Result<i128>>>

  /**
   * Construct and simulate a asset_config transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  asset_config: ({asset}: {asset: string}, options?: MethodOptions) => Promise<AssembledTransaction<Option<AssetConfig>>>

  /**
   * Construct and simulate a rescue_repay transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  rescue_repay: ({loan_id, max_amount}: {loan_id: u64, max_amount: i128}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Repayment>>>

  /**
   * Construct and simulate a set_strategy transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  set_strategy: ({admin, strategy, allowed}: {admin: string, strategy: string, allowed: boolean}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a add_collateral transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  add_collateral: ({loan_id, amount, mode}: {loan_id: u64, amount: i128, mode: CollateralMode}, options?: MethodOptions) => Promise<AssembledTransaction<Result<i128>>>

  /**
   * Construct and simulate a set_liquidator transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  set_liquidator: ({admin, liquidator, allowed}: {admin: string, liquidator: string, allowed: boolean}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a repay_and_close transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  repay_and_close: ({loan_id, payer, max_amount}: {loan_id: u64, payer: string, max_amount: i128}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Repayment>>>

  /**
   * Construct and simulate a repay_by_account transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  repay_by_account: ({loan_id, payer, amount}: {loan_id: u64, payer: string, amount: i128}, options?: MethodOptions) => Promise<AssembledTransaction<Result<AccountRepayment>>>

  /**
   * Construct and simulate a strategy_allowed transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  strategy_allowed: ({strategy}: {strategy: string}, options?: MethodOptions) => Promise<AssembledTransaction<boolean>>

  /**
   * Construct and simulate a release_collateral transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  release_collateral: ({loan_id, amount}: {loan_id: u64, amount: i128}, options?: MethodOptions) => Promise<AssembledTransaction<Result<i128>>>

  /**
   * Construct and simulate a open_loan_by_account transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  open_loan_by_account: ({account, asset, pledge, draw}: {account: string, asset: string, pledge: i128, draw: i128}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u64>>>

  /**
   * Construct and simulate a add_collateral_by_account transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  add_collateral_by_account: ({loan_id, amount}: {loan_id: u64, amount: i128}, options?: MethodOptions) => Promise<AssembledTransaction<Result<readonly [string, i128]>>>

  /**
   * Construct and simulate a repay_and_close_by_account transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  repay_and_close_by_account: ({loan_id, payer, max_amount}: {loan_id: u64, payer: string, max_amount: i128}, options?: MethodOptions) => Promise<AssembledTransaction<Result<AccountRepayment>>>

  /**
   * Construct and simulate a release_collateral_by_account transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  release_collateral_by_account: ({loan_id, amount}: {loan_id: u64, amount: i128}, options?: MethodOptions) => Promise<AssembledTransaction<Result<readonly [string, i128]>>>

}
export class Client extends ContractClient {
  static async deploy<T = Client>(
        /** Constructor/Initialization Args for the contract's `__constructor` method */
        {init, params}: {init: MarketInit, params: Params},
    /** Options for initializing a Client as well as for calling a method, with extras specific to deploying. */
    options: MethodOptions &
      Omit<ContractClientOptions, "contractId"> & {
        /** The hash of the Wasm blob, which must already be installed on-chain. */
        wasmHash: Buffer | string;
        /** Salt used to generate the contract's ID. Passed through to {@link Operation.createCustomContract}. Default: random. */
        salt?: Buffer | Uint8Array;
        /** The format used to decode `wasmHash`, if it's provided as a string. */
        format?: "hex" | "base64";
      }
  ): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy({init, params}, options)
  }
  constructor(public readonly options: ContractClientOptions) {
    super(
      new ContractSpec([ "AAAAAAAAAAAAAAAEYnVtcAAAAAQAAAAAAAAAB2xvYW5faWQAAAAD6AAAAAYAAAAAAAAAAmxwAAAAAAPoAAAAEwAAAAAAAAAKbGlxdWlkYXRvcgAAAAAD6AAAABMAAAAAAAAACHN0cmF0ZWd5AAAD6AAAABMAAAAA",
        "AAAAAAAAAAAAAAAFcmVwYXkAAAAAAAAEAAAAAAAAAAdsb2FuX2lkAAAAAAYAAAAAAAAABXBheWVyAAAAAAAAEwAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAARtb2RlAAAH0AAAAAlSZXBheU1vZGUAAAAAAAABAAAD6QAAB9AAAAAJUmVwYXltZW50AAAAAAAH0AAAAAtNYXJrZXRFcnJvcgA=",
        "AAAAAAAAAAAAAAAGaGVhbHRoAAAAAAABAAAAAAAAAAdsb2FuX2lkAAAAAAYAAAABAAAD6QAAB9AAAAAGSGVhbHRoAAAAAAfQAAAAC01hcmtldEVycm9yAA==",
        "AAAAAAAAAAAAAAAHZGVwb3NpdAAAAAADAAAAAAAAAAJscAAAAAAAEwAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAAptaW5fc2hhcmVzAAAAAAALAAAAAQAAA+kAAAALAAAH0AAAAAtNYXJrZXRFcnJvcgA=",
        "AAAAAAAAAAAAAAAHZmFjdG9yeQAAAAAAAAAAAQAAABM=",
        "AAAAAAAAAAAAAAAIZ2V0X2xvYW4AAAABAAAAAAAAAAdsb2FuX2lkAAAAAAYAAAABAAAD6QAAB9AAAAAETG9hbgAAB9AAAAALTWFya2V0RXJyb3IA",
        "AAAAAAAAAAAAAAAId2l0aGRyYXcAAAADAAAAAAAAAAJscAAAAAAAEwAAAAAAAAAGc2hhcmVzAAAAAAALAAAAAAAAAAptaW5fYW1vdW50AAAAAAALAAAAAQAAA+kAAAALAAAH0AAAAAtNYXJrZXRFcnJvcgA=",
        "AAAAAAAAAAAAAAAJZm9yZWNsb3NlAAAAAAAAAgAAAAAAAAAHbG9hbl9pZAAAAAAGAAAAAAAAAApsaXF1aWRhdG9yAAAAAAATAAAAAQAAA+kAAAfQAAAAEkZvcmVjbG9zdXJlUmVjZWlwdAAAAAAH0AAAAAtNYXJrZXRFcnJvcgA=",
        "AAAAAAAAAAAAAAAJbG9hbl9kZWJ0AAAAAAAAAQAAAAAAAAAHbG9hbl9pZAAAAAAGAAAAAQAAA+kAAAALAAAH0AAAAAtNYXJrZXRFcnJvcgA=",
        "AAAAAAAAAAAAAAAJb3Blbl9sb2FuAAAAAAAABAAAAAAAAAAHYWNjb3VudAAAAAATAAAAAAAAAAVhc3NldAAAAAAAABMAAAAAAAAABnBsZWRnZQAAAAAACwAAAAAAAAAEZHJhdwAAAAsAAAABAAAD6QAAAAYAAAfQAAAAC01hcmtldEVycm9yAA==",
        "AAAAAAAAAAAAAAAJc2V0X2Fzc2V0AAAAAAAAAgAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAAZjb25maWcAAAAAB9AAAAALQXNzZXRDb25maWcAAAAAAQAAA+kAAAACAAAH0AAAAAtNYXJrZXRFcnJvcgA=",
        "AAAAAAAAAAAAAAAKbHBfYmFsYW5jZQAAAAAAAQAAAAAAAAACbHAAAAAAABMAAAABAAAACw==",
        "AAAAAAAAAAAAAAAKcG9vbF9zdGF0ZQAAAAAAAAAAAAEAAAPpAAAH0AAAAAhQb29sVmlldwAAB9AAAAALTWFya2V0RXJyb3IA",
        "AAAAAAAAAAAAAAAKcXVvdGVfbG9hbgAAAAAAAwAAAAAAAAAFYXNzZXQAAAAAAAATAAAAAAAAAAZzaGFyZXMAAAAAAAsAAAAAAAAABGRyYXcAAAALAAAAAQAAB9AAAAAJTG9hblF1b3RlAAAA",
        "AAAAAAAAAAAAAAAKc2V0X3BhcmFtcwAAAAAAAgAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAAZwYXJhbXMAAAAAB9AAAAAGUGFyYW1zAAAAAAABAAAD6QAAAAIAAAfQAAAAC01hcmtldEVycm9yAA==",
        "AAAAAAAAAAAAAAAKc3RhYmxlY29pbgAAAAAAAAAAAAEAAAAT",
        "AAAAAAAAAAAAAAALYWN0aXZlX2xvYW4AAAAAAQAAAAAAAAAHYWNjb3VudAAAAAATAAAAAQAAA+gAAAAG",
        "AAAAAAAAAAAAAAALYm9ycm93X21vcmUAAAAAAgAAAAAAAAAHbG9hbl9pZAAAAAAGAAAAAAAAAARkcmF3AAAACwAAAAEAAAPpAAAACwAAB9AAAAALTWFya2V0RXJyb3IA",
        "AAAAAAAAAAAAAAAMYXNzZXRfY29uZmlnAAAAAQAAAAAAAAAFYXNzZXQAAAAAAAATAAAAAQAAA+gAAAfQAAAAC0Fzc2V0Q29uZmlnAA==",
        "AAAAAAAAAAAAAAAMcmVzY3VlX3JlcGF5AAAAAgAAAAAAAAAHbG9hbl9pZAAAAAAGAAAAAAAAAAptYXhfYW1vdW50AAAAAAALAAAAAQAAA+kAAAfQAAAACVJlcGF5bWVudAAAAAAAB9AAAAALTWFya2V0RXJyb3IA",
        "AAAAAAAAAAAAAAAMc2V0X3N0cmF0ZWd5AAAAAwAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAAhzdHJhdGVneQAAABMAAAAAAAAAB2FsbG93ZWQAAAAAAQAAAAEAAAPpAAAAAgAAB9AAAAALTWFya2V0RXJyb3IA",
        "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAIAAAAAAAAABGluaXQAAAfQAAAACk1hcmtldEluaXQAAAAAAAAAAAAGcGFyYW1zAAAAAAfQAAAABlBhcmFtcwAAAAAAAA==",
        "AAAAAAAAAAAAAAAOYWRkX2NvbGxhdGVyYWwAAAAAAAMAAAAAAAAAB2xvYW5faWQAAAAABgAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAARtb2RlAAAH0AAAAA5Db2xsYXRlcmFsTW9kZQAAAAAAAQAAA+kAAAALAAAH0AAAAAtNYXJrZXRFcnJvcgA=",
        "AAAAAAAAAAAAAAAOc2V0X2xpcXVpZGF0b3IAAAAAAAMAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAKbGlxdWlkYXRvcgAAAAAAEwAAAAAAAAAHYWxsb3dlZAAAAAABAAAAAQAAA+kAAAACAAAH0AAAAAtNYXJrZXRFcnJvcgA=",
        "AAAAAAAAAAAAAAAPcmVwYXlfYW5kX2Nsb3NlAAAAAAMAAAAAAAAAB2xvYW5faWQAAAAABgAAAAAAAAAFcGF5ZXIAAAAAAAATAAAAAAAAAAptYXhfYW1vdW50AAAAAAALAAAAAQAAA+kAAAfQAAAACVJlcGF5bWVudAAAAAAAB9AAAAALTWFya2V0RXJyb3IA",
        "AAAAAAAAAAAAAAAQcmVwYXlfYnlfYWNjb3VudAAAAAMAAAAAAAAAB2xvYW5faWQAAAAABgAAAAAAAAAFcGF5ZXIAAAAAAAATAAAAAAAAAAZhbW91bnQAAAAAAAsAAAABAAAD6QAAB9AAAAAQQWNjb3VudFJlcGF5bWVudAAAB9AAAAALTWFya2V0RXJyb3IA",
        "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",
        "AAAABQAAAAAAAAAAAAAACkxwV2l0aGRyYXcAAAAAAAEAAAAKTHBXaXRoZHJhdwAAAAAAAwAAAAAAAAACbHAAAAAAABMAAAABAAAAAAAAAAZidXJuZWQAAAAAAAsAAAAAAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAQ==",
        "AAAABQAAAAAAAAAAAAAAC1N0cmF0ZWd5U2V0AAAAAAEAAAALU3RyYXRlZ3lTZXQAAAAAAgAAAAAAAAAIc3RyYXRlZ3kAAAATAAAAAQAAAAAAAAAHYWxsb3dlZAAAAAABAAAAAAAAAAE=",
        "AAAABQAAAAAAAAAAAAAADFJlc2N1ZVJlcGFpZAAAAAEAAAAMUmVzY3VlUmVwYWlkAAAABAAAAAAAAAAHbG9hbl9pZAAAAAAGAAAAAQAAAAAAAAAHYWNjb3VudAAAAAATAAAAAQAAAAAAAAAEcGFpZAAAAAsAAAAAAAAAAAAAABBidWZmZXJfcmVtYWluaW5nAAAACwAAAAAAAAAB",
        "AAAABQAAAAAAAAAAAAAADUxpcXVpZGF0b3JTZXQAAAAAAAABAAAADUxpcXVpZGF0b3JTZXQAAAAAAAACAAAAAAAAAApsaXF1aWRhdG9yAAAAAAATAAAAAQAAAAAAAAAHYWxsb3dlZAAAAAABAAAAAAAAAAE=",
        "AAAABQAAAAAAAAAAAAAAD0NvbGxhdGVyYWxBZGRlZAAAAAABAAAAD0NvbGxhdGVyYWxBZGRlZAAAAAAEAAAAAAAAAAdsb2FuX2lkAAAAAAYAAAABAAAAAAAAAAdhY2NvdW50AAAAABMAAAABAAAAAAAAAAVhZGRlZAAAAAAAAAsAAAAAAAAAAAAAAA10b3RhbF9wbGVkZ2VkAAAAAAAACwAAAAAAAAAB",
        "AAAABQAAAAAAAAAAAAAAEkNvbGxhdGVyYWxSZWxlYXNlZAAAAAAAAQAAABJDb2xsYXRlcmFsUmVsZWFzZWQAAAAAAAQAAAAAAAAAB2xvYW5faWQAAAAABgAAAAEAAAAAAAAAB2FjY291bnQAAAAAEwAAAAEAAAAAAAAACHJlbGVhc2VkAAAACwAAAAAAAAAAAAAADXRvdGFsX3BsZWRnZWQAAAAAAAALAAAAAAAAAAE=" ]),
      options
    )
  }
  public readonly fromJSON = {
    bump: this.txFromJSON<null>,
        repay: this.txFromJSON<Result<Repayment>>,
        health: this.txFromJSON<Result<Health>>,
        deposit: this.txFromJSON<Result<i128>>,
        factory: this.txFromJSON<string>,
        get_loan: this.txFromJSON<Result<Loan>>,
        withdraw: this.txFromJSON<Result<i128>>,
        foreclose: this.txFromJSON<Result<ForeclosureReceipt>>,
        loan_debt: this.txFromJSON<Result<i128>>,
        open_loan: this.txFromJSON<Result<u64>>,
        set_asset: this.txFromJSON<Result<void>>,
        lp_balance: this.txFromJSON<i128>,
        pool_state: this.txFromJSON<Result<PoolView>>,
        quote_loan: this.txFromJSON<LoanQuote>,
        set_params: this.txFromJSON<Result<void>>,
        stablecoin: this.txFromJSON<string>,
        active_loan: this.txFromJSON<Option<u64>>,
        borrow_more: this.txFromJSON<Result<i128>>,
        asset_config: this.txFromJSON<Option<AssetConfig>>,
        rescue_repay: this.txFromJSON<Result<Repayment>>,
        set_strategy: this.txFromJSON<Result<void>>,
        add_collateral: this.txFromJSON<Result<i128>>,
        set_liquidator: this.txFromJSON<Result<void>>,
        repay_and_close: this.txFromJSON<Result<Repayment>>,
        repay_by_account: this.txFromJSON<Result<AccountRepayment>>,
        strategy_allowed: this.txFromJSON<boolean>,
        release_collateral: this.txFromJSON<Result<i128>>,
        open_loan_by_account: this.txFromJSON<Result<u64>>,
        add_collateral_by_account: this.txFromJSON<Result<readonly [string, i128]>>,
        repay_and_close_by_account: this.txFromJSON<Result<AccountRepayment>>,
        release_collateral_by_account: this.txFromJSON<Result<readonly [string, i128]>>
  }
}