import type { Refusal } from "./refusals.js";

/** Fixture mode replays the historical G2 deployment; testnet reads the live deployment. */
export type Mode = "fixture" | "testnet";
export type Amount7 = bigint;
export type Nav7 = bigint;
export type LedgerSeconds = bigint;
export type BasisPoints = number;
export type OwnerAddress = string;
export type ContractAddress = string;
export type LoanId = string;

export interface AssetId {
  token: ContractAddress;
  code: string;
  issuer: OwnerAddress;
}

export interface AccountView<M extends Mode = Mode> {
  source: M;
  address: ContractAddress;
  deployed: boolean;
  /** Ledger of the testnet account registration view. */
  asOfLedger?: number;
}

export interface NavReading<M extends Mode = Mode> {
  source: M;
  price: Nav7;
  timestamp: LedgerSeconds;
  /** The fixture receipts do not record NAV age at each snapshot. */
  age: M extends "testnet" ? LedgerSeconds : LedgerSeconds | undefined;
  stale: boolean | undefined;
  /** Ledger at which the testnet NAV and its age were read. */
  asOfLedger?: number;
}
export type CloseReason = "Repaid" | "Foreclosed" | "ForeclosedBadDebt";
export type PositionStatus = "Active" | "AtRisk" | "Foreclosable" | "Paused" | CloseReason;

export interface Loan<M extends Mode = Mode> {
  source: M;
  id: LoanId;
  account: ContractAddress;
  asset: ContractAddress;
  pledgedShares: Amount7;
  closeReason: CloseReason | null;
  asOfLedger: number;
}

export interface Health<M extends Mode = Mode> {
  source: M;
  pledgedShares: Amount7;
  effectiveShares: Amount7 | undefined;
  debt: Amount7;
  ltvBps: BasisPoints | null;
  status: "Active" | "AtRisk" | "Foreclosable" | "Paused" | "Closed";
  nav: NavReading<M> | undefined;
  liquidationNav: Nav7 | null;
  pauseReason: Refusal | null;
  asOfLedger: number;
}

export interface Position<M extends Mode = Mode> {
  source: M;
  id: LoanId;
  account: ContractAddress;
  asset: ContractAddress;
  pledgedShares: Amount7;
  effectiveShares: Amount7 | undefined;
  debt: Amount7;
  ltvBps: BasisPoints | null;
  status: PositionStatus;
  closeReason: CloseReason | null;
  nav: NavReading<M> | undefined;
  liquidationNav: Nav7 | null;
  pauseReason: Refusal | null;
  asOfLedger: number;
}

export interface Pool<M extends Mode = Mode> {
  source: M;
  cash: Amount7;
  availableCash: Amount7;
  borrows: Amount7;
  reserves: Amount7;
  lpShareSupply: Amount7;
  utilizationBps: BasisPoints;
  aprBps: BasisPoints;
  asOfLedger: number;
}

export interface Balances<M extends Mode = Mode> {
  source: M;
  holder: OwnerAddress | ContractAddress;
  shares: Amount7 | null;
  usdc: Amount7 | null;
  sharesAuthorized: boolean;
  asOfLedger: number;
}

export interface ActiveLoan {
  loanId: LoanId;
  pledged: Amount7;
}

export interface Autopilot {
  enabled: boolean;
  helper: OwnerAddress | ContractAddress;
  warningBps: BasisPoints;
  buffer: Amount7;
  perCall: Amount7;
  dailyCap: Amount7;
  daySpent: Amount7;
}

export interface LenderPosition {
  lpShares: Amount7;
  value: Amount7;
  asOfLedger: number;
}

export type Result<T, M extends Mode = Mode> = { mode: M; source: M } & (
  | { kind: "success"; value: T }
  | { kind: "refused"; reason: Refusal; errorNumber: number; stage: "read" | "simulate" }
  | {
      kind: "failed";
      reason: "invalid-input" | "rpc-unavailable" | "simulation-failed" | "not-in-fixture";
      stage: "read" | "simulate";
      message: string;
    }
);
export interface WalletSession {
  owner: OwnerAddress;
  /** Null means the wallet cannot report its network; it does not mean mainnet. */
  networkPassphrase: string | null;
  walletId: string;
}

/** Read-only part of the public SDK seam. Write and proof flows are separate. */
export interface OrielSdk<M extends Mode = Mode> {
  readonly mode: M;
  readonly source: M;
  getLoan(loanId: LoanId | bigint): Promise<Result<Loan<M>, M>>;
  getHealth(loanId: LoanId | bigint): Promise<Result<Health<M>, M>>;
  getNav(asset?: AssetId | ContractAddress): Promise<Result<NavReading<M>, M>>;
  getOrielAddress(owner: OwnerAddress): ContractAddress;
  getAccount(owner: OwnerAddress): Promise<Result<AccountView<M>, M>>;
  getBalances(holder: OwnerAddress | ContractAddress): Promise<Result<Balances<M>, M>>;
  getActiveLoan(account: ContractAddress): Promise<Result<ActiveLoan | null, M>>;
  getAutopilot(account: ContractAddress): Promise<Result<Autopilot | null, M>>;
  getLenderPosition(lp: OwnerAddress | ContractAddress): Promise<Result<LenderPosition, M>>;
  getPosition(loanId: LoanId | bigint): Promise<Result<Position<M>, M>>;
  poolState(): Promise<Result<Pool<M>, M>>;
  decodeRefusal(errorNumber: number): Refusal;
}
