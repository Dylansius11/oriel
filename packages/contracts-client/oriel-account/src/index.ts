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





export interface Lien {
  loan_id: u64;
  pledged: i128;
}

export type AccountAuth = {tag: "Delegated", values: void} | {tag: "Passkey", values: readonly [PasskeyAssertion]} | {tag: "Helper", values: void};

export const AccountError = {
  100: {message:"LienActive"},
  101: {message:"AccountLocked"},
  102: {message:"ApprovalDisabled"},
  103: {message:"NotMarket"},
  104: {message:"LienExceedsBalance"},
  105: {message:"UnknownDelegate"},
  106: {message:"NoDelegates"},
  107: {message:"InvalidLien"},
  108: {message:"InvalidAmount"},
  109: {message:"RescueNotAllowed"},
  110: {message:"HelperScopeViolation"},
  111: {message:"StrategyNotAllowed"},
  112: {message:"CapExceeded"},
  113: {message:"GuardianRefused"},
  114: {message:"QueueNotReady"},
  115: {message:"ProtectedBalance"},
  116: {message:"UnsupportedContext"},
  117: {message:"CollateralFrozen"},
  118: {message:"InvalidAccountConfig"}
}





export interface PasskeyAssertion {
  authenticator_data: Buffer;
  client_data_json: Buffer;
  signature: Buffer;
}

/**
 * Contract executable used for creating a new contract and used in
 * `CreateContractHostFnContext`.
 */
export type ContractExecutable = {tag: "Wasm", values: readonly [Buffer]} | {tag: "ExternalRef", values: readonly [ContractExecutableRef]};


/**
 * Executable referenced via a persistent storage entry owned by a contract,
 * either this contract or another contract.
 * 
 * The persistent storage entry owned by the `owner` has the `tag` as its key.
 */
export interface ContractExecutableRef {
  owner: string;
  tag: string;
}

/**
 * Context of a single authorized call performed by an address.
 * 
 * Custom account contracts that implement `__check_auth` special function
 * receive a list of `Context` values corresponding to all the calls that
 * need to be authorized.
 */
export type Context = {tag: "Contract", values: readonly [ContractContext]} | {tag: "CreateContractHostFn", values: readonly [CreateContractHostFnContext]} | {tag: "CreateContractWithCtorHostFn", values: readonly [CreateContractWithConstructorHostFnContext]};


/**
 * Authorization context of a single contract call.
 * 
 * This struct corresponds to a `require_auth_for_args` call for an address
 * from `contract` function with `fn_name` name and `args` arguments.
 */
export interface ContractContext {
  args: Array<any>;
  contract: string;
  fn_name: string;
}


/**
 * Authorization context for `create_contract` host function that creates a
 * new contract on behalf of authorizer address.
 */
export interface CreateContractHostFnContext {
  executable: ContractExecutable;
  salt: Buffer;
}


/**
 * Authorization context for `create_contract` host function that creates a
 * new contract on behalf of authorizer address.
 * This is the same as `CreateContractHostFnContext`, but also has
 * contract constructor arguments.
 */
export interface CreateContractWithConstructorHostFnContext {
  constructor_args: Array<any>;
  executable: ContractExecutable;
  salt: Buffer;
}

export interface Client {
  /**
   * Construct and simulate a bump transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  bump: ({asset, strategy, queue_id}: {asset: string, strategy: Option<string>, queue_id: Option<u64>}, options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a liens transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  liens: ({asset}: {asset: string}, options?: MethodOptions) => Promise<AssembledTransaction<Option<Lien>>>

  /**
   * Construct and simulate a owner transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  owner: (options?: MethodOptions) => Promise<AssembledTransaction<string>>

  /**
   * Construct and simulate a market transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  market: (options?: MethodOptions) => Promise<AssembledTransaction<string>>

  /**
   * Construct and simulate a release_lien transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  release_lien: ({market, asset, loan_id, amount}: {market: string, asset: string, loan_id: u64, amount: i128}, options?: MethodOptions) => Promise<AssembledTransaction<Result<i128>>>

  /**
   * Construct and simulate a register_lien transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  register_lien: ({market, asset, loan_id, amount}: {market: string, asset: string, loan_id: u64, amount: i128}, options?: MethodOptions) => Promise<AssembledTransaction<Result<Lien>>>

  /**
   * Construct and simulate a release_to_liquidator transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  release_to_liquidator: ({market, asset, loan_id, amount, liquidator}: {market: string, asset: string, loan_id: u64, amount: i128, liquidator: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<i128>>>

}
export class Client extends ContractClient {
  static async deploy<T = Client>(
        /** Constructor/Initialization Args for the contract's `__constructor` method */
        {owner, market, stablecoin}: {owner: string, market: string, stablecoin: string},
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
    return ContractClient.deploy({owner, market, stablecoin}, options)
  }
  constructor(public readonly options: ContractClientOptions) {
    super(
      new ContractSpec([ "AAAAAQAAAAAAAAAAAAAABExpZW4AAAACAAAAAAAAAAdsb2FuX2lkAAAAAAYAAAAAAAAAB3BsZWRnZWQAAAAACw==",
        "AAAAAgAAAAAAAAAAAAAAC0FjY291bnRBdXRoAAAAAAMAAAAAAAAAAAAAAAlEZWxlZ2F0ZWQAAAAAAAABAAAAAAAAAAdQYXNza2V5AAAAAAEAAAfQAAAAEFBhc3NrZXlBc3NlcnRpb24AAAAAAAAAAAAAAAZIZWxwZXIAAA==",
        "AAAABAAAAAAAAAAAAAAADEFjY291bnRFcnJvcgAAABMAAAAAAAAACkxpZW5BY3RpdmUAAAAAAGQAAAAAAAAADUFjY291bnRMb2NrZWQAAAAAAABlAAAAAAAAABBBcHByb3ZhbERpc2FibGVkAAAAZgAAAAAAAAAJTm90TWFya2V0AAAAAAAAZwAAAAAAAAASTGllbkV4Y2VlZHNCYWxhbmNlAAAAAABoAAAAAAAAAA9Vbmtub3duRGVsZWdhdGUAAAAAaQAAAAAAAAALTm9EZWxlZ2F0ZXMAAAAAagAAAAAAAAALSW52YWxpZExpZW4AAAAAawAAAAAAAAANSW52YWxpZEFtb3VudAAAAAAAAGwAAAAAAAAAEFJlc2N1ZU5vdEFsbG93ZWQAAABtAAAAAAAAABRIZWxwZXJTY29wZVZpb2xhdGlvbgAAAG4AAAAAAAAAElN0cmF0ZWd5Tm90QWxsb3dlZAAAAAAAbwAAAAAAAAALQ2FwRXhjZWVkZWQAAAAAcAAAAAAAAAAPR3VhcmRpYW5SZWZ1c2VkAAAAAHEAAAAAAAAADVF1ZXVlTm90UmVhZHkAAAAAAAByAAAAAAAAABBQcm90ZWN0ZWRCYWxhbmNlAAAAcwAAAAAAAAASVW5zdXBwb3J0ZWRDb250ZXh0AAAAAAB0AAAAAAAAABBDb2xsYXRlcmFsRnJvemVuAAAAdQAAAAAAAAAUSW52YWxpZEFjY291bnRDb25maWcAAAB2",
        "AAAABQAAAAAAAAAAAAAADExpZW5SZWxlYXNlZAAAAAEAAAAMTGllblJlbGVhc2VkAAAABAAAAAAAAAAFYXNzZXQAAAAAAAATAAAAAQAAAAAAAAAHbG9hbl9pZAAAAAAGAAAAAQAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAAAAAAAIcmVzaWR1YWwAAAALAAAAAAAAAAE=",
        "AAAABQAAAAAAAAAAAAAADkxpZW5Gb3JlY2xvc2VkAAAAAAABAAAADkxpZW5Gb3JlY2xvc2VkAAAAAAAFAAAAAAAAAAVhc3NldAAAAAAAABMAAAABAAAAAAAAAAdsb2FuX2lkAAAAAAYAAAABAAAAAAAAAApsaXF1aWRhdG9yAAAAAAATAAAAAAAAAAAAAAAEc29sZAAAAAsAAAAAAAAAAAAAAA5jbGVhcmVkX3BsZWRnZQAAAAAACwAAAAAAAAAB",
        "AAAABQAAAAAAAAAAAAAADkxpZW5SZWdpc3RlcmVkAAAAAAABAAAADkxpZW5SZWdpc3RlcmVkAAAAAAAEAAAAAAAAAAVhc3NldAAAAAAAABMAAAABAAAAAAAAAAdsb2FuX2lkAAAAAAYAAAABAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAAAAAA10b3RhbF9wbGVkZ2VkAAAAAAAACwAAAAAAAAAB",
        "AAAAAQAAAAAAAAAAAAAAEFBhc3NrZXlBc3NlcnRpb24AAAADAAAAAAAAABJhdXRoZW50aWNhdG9yX2RhdGEAAAAAAA4AAAAAAAAAEGNsaWVudF9kYXRhX2pzb24AAAAOAAAAAAAAAAlzaWduYXR1cmUAAAAAAAPuAAAAQA==",
        "AAAAAAAAAAAAAAAEYnVtcAAAAAMAAAAAAAAABWFzc2V0AAAAAAAAEwAAAAAAAAAIc3RyYXRlZ3kAAAPoAAAAEwAAAAAAAAAIcXVldWVfaWQAAAPoAAAABgAAAAA=",
        "AAAAAAAAAAAAAAAFbGllbnMAAAAAAAABAAAAAAAAAAVhc3NldAAAAAAAABMAAAABAAAD6AAAB9AAAAAETGllbg==",
        "AAAAAAAAAAAAAAAFb3duZXIAAAAAAAAAAAAAAQAAABM=",
        "AAAAAAAAAAAAAAAGbWFya2V0AAAAAAAAAAAAAQAAABM=",
        "AAAAAAAAAAAAAAAMX19jaGVja19hdXRoAAAAAwAAAAAAAAARc2lnbmF0dXJlX3BheWxvYWQAAAAAAAPuAAAAIAAAAAAAAAAKc2lnbmF0dXJlcwAAAAAH0AAAAAtBY2NvdW50QXV0aAAAAAAAAAAADWF1dGhfY29udGV4dHMAAAAAAAPqAAAH0AAAAAdDb250ZXh0AAAAAAEAAAPpAAAAAgAAB9AAAAAMQWNjb3VudEVycm9y",
        "AAAAAAAAAAAAAAAMcmVsZWFzZV9saWVuAAAABAAAAAAAAAAGbWFya2V0AAAAAAATAAAAAAAAAAVhc3NldAAAAAAAABMAAAAAAAAAB2xvYW5faWQAAAAABgAAAAAAAAAGYW1vdW50AAAAAAALAAAAAQAAA+kAAAALAAAH0AAAAAxBY2NvdW50RXJyb3I=",
        "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAMAAAAAAAAABW93bmVyAAAAAAAAEwAAAAAAAAAGbWFya2V0AAAAAAATAAAAAAAAAApzdGFibGVjb2luAAAAAAATAAAAAA==",
        "AAAAAAAAAAAAAAANcmVnaXN0ZXJfbGllbgAAAAAAAAQAAAAAAAAABm1hcmtldAAAAAAAEwAAAAAAAAAFYXNzZXQAAAAAAAATAAAAAAAAAAdsb2FuX2lkAAAAAAYAAAAAAAAABmFtb3VudAAAAAAACwAAAAEAAAPpAAAH0AAAAARMaWVuAAAH0AAAAAxBY2NvdW50RXJyb3I=",
        "AAAAAAAAAAAAAAAVcmVsZWFzZV90b19saXF1aWRhdG9yAAAAAAAABQAAAAAAAAAGbWFya2V0AAAAAAATAAAAAAAAAAVhc3NldAAAAAAAABMAAAAAAAAAB2xvYW5faWQAAAAABgAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAApsaXF1aWRhdG9yAAAAAAATAAAAAQAAA+kAAAALAAAH0AAAAAxBY2NvdW50RXJyb3I=",
        "AAAAAgAAAF9Db250cmFjdCBleGVjdXRhYmxlIHVzZWQgZm9yIGNyZWF0aW5nIGEgbmV3IGNvbnRyYWN0IGFuZCB1c2VkIGluCmBDcmVhdGVDb250cmFjdEhvc3RGbkNvbnRleHRgLgAAAAAAAAAAEkNvbnRyYWN0RXhlY3V0YWJsZQAAAAAAAgAAAAEAAAB4RXhlY3V0YWJsZSBzcGVjaWZpZWQgYnkgdGhlIGNvbnRyYWN0IGluc3RhbmNlIGFzIGEgc3BlY2lmaWMgV2FzbSBjb250cmFjdCBjb2RlIGVudHJ5IGlkZW50aWZpZWQgYnkgaXRzIFdhc20gc2hhMjU2IGhhc2guAAAABFdhc20AAAABAAAD7gAAACAAAAABAAAAX0V4ZWN1dGFibGUgcmVmZXJlbmNlIHZpYSBhIHBlcnNpc3RlbnQgc3RvcmFnZSBlbnRyeSBvd25lZCBieSB0aGlzIGNvbnRyYWN0IG9yIGFub3RoZXIgY29udHJhY3QuAAAAAAtFeHRlcm5hbFJlZgAAAAABAAAH0AAAABVDb250cmFjdEV4ZWN1dGFibGVSZWYAAAA=",
        "AAAAAQAAAMBFeGVjdXRhYmxlIHJlZmVyZW5jZWQgdmlhIGEgcGVyc2lzdGVudCBzdG9yYWdlIGVudHJ5IG93bmVkIGJ5IGEgY29udHJhY3QsCmVpdGhlciB0aGlzIGNvbnRyYWN0IG9yIGFub3RoZXIgY29udHJhY3QuCgpUaGUgcGVyc2lzdGVudCBzdG9yYWdlIGVudHJ5IG93bmVkIGJ5IHRoZSBgb3duZXJgIGhhcyB0aGUgYHRhZ2AgYXMgaXRzIGtleS4AAAAAAAAAFUNvbnRyYWN0RXhlY3V0YWJsZVJlZgAAAAAAAAIAAAAAAAAABW93bmVyAAAAAAAAEwAAAAAAAAADdGFnAAAAABA=",
        "AAAAAgAAAONDb250ZXh0IG9mIGEgc2luZ2xlIGF1dGhvcml6ZWQgY2FsbCBwZXJmb3JtZWQgYnkgYW4gYWRkcmVzcy4KCkN1c3RvbSBhY2NvdW50IGNvbnRyYWN0cyB0aGF0IGltcGxlbWVudCBgX19jaGVja19hdXRoYCBzcGVjaWFsIGZ1bmN0aW9uCnJlY2VpdmUgYSBsaXN0IG9mIGBDb250ZXh0YCB2YWx1ZXMgY29ycmVzcG9uZGluZyB0byBhbGwgdGhlIGNhbGxzIHRoYXQKbmVlZCB0byBiZSBhdXRob3JpemVkLgAAAAAAAAAAB0NvbnRleHQAAAAAAwAAAAEAAAAUQ29udHJhY3QgaW52b2NhdGlvbi4AAAAIQ29udHJhY3QAAAABAAAH0AAAAA9Db250cmFjdENvbnRleHQAAAAAAQAAAD1Db250cmFjdCB0aGF0IGhhcyBhIGNvbnN0cnVjdG9yIHdpdGggbm8gYXJndW1lbnRzIGlzIGNyZWF0ZWQuAAAAAAAAFENyZWF0ZUNvbnRyYWN0SG9zdEZuAAAAAQAAB9AAAAAbQ3JlYXRlQ29udHJhY3RIb3N0Rm5Db250ZXh0AAAAAAEAAABEQ29udHJhY3QgdGhhdCBoYXMgYSBjb25zdHJ1Y3RvciB3aXRoIDEgb3IgbW9yZSBhcmd1bWVudHMgaXMgY3JlYXRlZC4AAAAcQ3JlYXRlQ29udHJhY3RXaXRoQ3Rvckhvc3RGbgAAAAEAAAfQAAAAKkNyZWF0ZUNvbnRyYWN0V2l0aENvbnN0cnVjdG9ySG9zdEZuQ29udGV4dAAA",
        "AAAAAQAAAL1BdXRob3JpemF0aW9uIGNvbnRleHQgb2YgYSBzaW5nbGUgY29udHJhY3QgY2FsbC4KClRoaXMgc3RydWN0IGNvcnJlc3BvbmRzIHRvIGEgYHJlcXVpcmVfYXV0aF9mb3JfYXJnc2AgY2FsbCBmb3IgYW4gYWRkcmVzcwpmcm9tIGBjb250cmFjdGAgZnVuY3Rpb24gd2l0aCBgZm5fbmFtZWAgbmFtZSBhbmQgYGFyZ3NgIGFyZ3VtZW50cy4AAAAAAAAAAAAAD0NvbnRyYWN0Q29udGV4dAAAAAADAAAAAAAAAARhcmdzAAAD6gAAAAAAAAAAAAAACGNvbnRyYWN0AAAAEwAAAAAAAAAHZm5fbmFtZQAAAAAR",
        "AAAAAQAAAHZBdXRob3JpemF0aW9uIGNvbnRleHQgZm9yIGBjcmVhdGVfY29udHJhY3RgIGhvc3QgZnVuY3Rpb24gdGhhdCBjcmVhdGVzIGEKbmV3IGNvbnRyYWN0IG9uIGJlaGFsZiBvZiBhdXRob3JpemVyIGFkZHJlc3MuAAAAAAAAAAAAG0NyZWF0ZUNvbnRyYWN0SG9zdEZuQ29udGV4dAAAAAACAAAAAAAAAApleGVjdXRhYmxlAAAAAAfQAAAAEkNvbnRyYWN0RXhlY3V0YWJsZQAAAAAAAAAAAARzYWx0AAAD7gAAACA=",
        "AAAAAQAAANZBdXRob3JpemF0aW9uIGNvbnRleHQgZm9yIGBjcmVhdGVfY29udHJhY3RgIGhvc3QgZnVuY3Rpb24gdGhhdCBjcmVhdGVzIGEKbmV3IGNvbnRyYWN0IG9uIGJlaGFsZiBvZiBhdXRob3JpemVyIGFkZHJlc3MuClRoaXMgaXMgdGhlIHNhbWUgYXMgYENyZWF0ZUNvbnRyYWN0SG9zdEZuQ29udGV4dGAsIGJ1dCBhbHNvIGhhcwpjb250cmFjdCBjb25zdHJ1Y3RvciBhcmd1bWVudHMuAAAAAAAAAAAAKkNyZWF0ZUNvbnRyYWN0V2l0aENvbnN0cnVjdG9ySG9zdEZuQ29udGV4dAAAAAAAAwAAAAAAAAAQY29uc3RydWN0b3JfYXJncwAAA+oAAAAAAAAAAAAAAApleGVjdXRhYmxlAAAAAAfQAAAAEkNvbnRyYWN0RXhlY3V0YWJsZQAAAAAAAAAAAARzYWx0AAAD7gAAACA=" ]),
      options
    )
  }
  public readonly fromJSON = {
    bump: this.txFromJSON<null>,
        liens: this.txFromJSON<Option<Lien>>,
        owner: this.txFromJSON<string>,
        market: this.txFromJSON<string>,
        release_lien: this.txFromJSON<Result<i128>>,
        register_lien: this.txFromJSON<Result<Lien>>,
        release_to_liquidator: this.txFromJSON<Result<i128>>
  }
}