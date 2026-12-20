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
    contractId: "CBYJTMF4UEM7UQVMYAOHAD6KPHW77TWJXKRPDEIQBXQOGI7KFKAZATIE",
  }
} as const


export const FactoryError = {
  200: {message:"InvalidOwner"},
  201: {message:"MarketNotBound"},
  202: {message:"AlreadyBound"},
  203: {message:"NotAdmin"},
  204: {message:"InvalidMarket"}
}


export interface Client {
  /**
   * Construct and simulate a bump transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  bump: ({account}: {account: Option<string>}, options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a address_of transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  address_of: ({owner}: {owner: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<string>>>

  /**
   * Construct and simulate a bind_market transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  bind_market: ({admin, market}: {admin: string, market: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a get_or_deploy transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  get_or_deploy: ({owner}: {owner: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<string>>>

  /**
   * Construct and simulate a is_oriel_account transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  is_oriel_account: ({account}: {account: string}, options?: MethodOptions) => Promise<AssembledTransaction<boolean>>

}
export class Client extends ContractClient {
  static async deploy<T = Client>(
        /** Constructor/Initialization Args for the contract's `__constructor` method */
        {admin, account_wasm_hash, stablecoin}: {admin: string, account_wasm_hash: Buffer, stablecoin: string},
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
    return ContractClient.deploy({admin, account_wasm_hash, stablecoin}, options)
  }
  constructor(public readonly options: ContractClientOptions) {
    super(
      new ContractSpec([ "AAAABQAAAAAAAAAAAAAAC01hcmtldEJvdW5kAAAAAAEAAAALTWFya2V0Qm91bmQAAAAAAQAAAAAAAAAGbWFya2V0AAAAAAATAAAAAQAAAAE=",
        "AAAABAAAAAAAAAAAAAAADEZhY3RvcnlFcnJvcgAAAAUAAAAAAAAADEludmFsaWRPd25lcgAAAMgAAAAAAAAADk1hcmtldE5vdEJvdW5kAAAAAADJAAAAAAAAAAxBbHJlYWR5Qm91bmQAAADKAAAAAAAAAAhOb3RBZG1pbgAAAMsAAAAAAAAADUludmFsaWRNYXJrZXQAAAAAAADM",
        "AAAABQAAAAAAAAAAAAAAD0FjY291bnREZXBsb3llZAAAAAABAAAAD0FjY291bnREZXBsb3llZAAAAAACAAAAAAAAAAVvd25lcgAAAAAAABMAAAABAAAAAAAAAAdhY2NvdW50AAAAABMAAAABAAAAAQ==",
        "AAAAAAAAAAAAAAAEYnVtcAAAAAEAAAAAAAAAB2FjY291bnQAAAAD6AAAABMAAAAA",
        "AAAAAAAAAAAAAAAKYWRkcmVzc19vZgAAAAAAAQAAAAAAAAAFb3duZXIAAAAAAAATAAAAAQAAA+kAAAATAAAH0AAAAAxGYWN0b3J5RXJyb3I=",
        "AAAAAAAAAAAAAAALYmluZF9tYXJrZXQAAAAAAgAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAAZtYXJrZXQAAAAAABMAAAABAAAD6QAAAAIAAAfQAAAADEZhY3RvcnlFcnJvcg==",
        "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAMAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAARYWNjb3VudF93YXNtX2hhc2gAAAAAAAPuAAAAIAAAAAAAAAAKc3RhYmxlY29pbgAAAAAAEwAAAAA=",
        "AAAAAAAAAAAAAAANZ2V0X29yX2RlcGxveQAAAAAAAAEAAAAAAAAABW93bmVyAAAAAAAAEwAAAAEAAAPpAAAAEwAAB9AAAAAMRmFjdG9yeUVycm9y",
        "AAAAAAAAAAAAAAAQaXNfb3JpZWxfYWNjb3VudAAAAAEAAAAAAAAAB2FjY291bnQAAAAAEwAAAAEAAAAB" ]),
      options
    )
  }
  public readonly fromJSON = {
    bump: this.txFromJSON<null>,
        address_of: this.txFromJSON<Result<string>>,
        bind_market: this.txFromJSON<Result<void>>,
        get_or_deploy: this.txFromJSON<Result<string>>,
        is_oriel_account: this.txFromJSON<boolean>
  }
}