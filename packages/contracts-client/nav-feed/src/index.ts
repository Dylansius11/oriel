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
    contractId: "CBKK3EJOCU4URNG7XVEZWAOX7YFW6OUPA6MAZFQJNJPH4LQZ2TY42EMC",
  }
} as const


export const NavError = {
  400: {message:"NotPublisher"},
  401: {message:"StepTooLarge"},
  402: {message:"NavMissing"},
  403: {message:"InvalidNav"},
  404: {message:"NotAdmin"},
  405: {message:"InvalidConfig"}
}


export interface NavReading {
  age: u64;
  price: i128;
  timestamp: u64;
}


export interface Client {
  /**
   * Construct and simulate a bump transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  bump: ({asset}: {asset: string}, options?: MethodOptions) => Promise<AssembledTransaction<null>>

  /**
   * Construct and simulate a get_nav transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  get_nav: ({asset}: {asset: string}, options?: MethodOptions) => Promise<AssembledTransaction<Result<NavReading>>>

  /**
   * Construct and simulate a set_nav transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  set_nav: ({publisher, asset, price, override_step}: {publisher: string, asset: string, price: i128, override_step: boolean}, options?: MethodOptions) => Promise<AssembledTransaction<Result<NavReading>>>

  /**
   * Construct and simulate a set_publisher transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  set_publisher: ({admin, asset, publisher, step_bps}: {admin: string, asset: string, publisher: string, step_bps: u32}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

}
export class Client extends ContractClient {
  static async deploy<T = Client>(
        /** Constructor/Initialization Args for the contract's `__constructor` method */
        {admin}: {admin: string},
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
    return ContractClient.deploy({admin}, options)
  }
  constructor(public readonly options: ContractClientOptions) {
    super(
      new ContractSpec([ "AAAABQAAAAAAAAAAAAAABk5hdlNldAAAAAAAAQAAAAZOYXZTZXQAAAAAAAYAAAAAAAAABWFzc2V0AAAAAAAAEwAAAAEAAAAAAAAACXB1Ymxpc2hlcgAAAAAAABMAAAABAAAAAAAAAAlvbGRfcHJpY2UAAAAAAAPoAAAACwAAAAAAAAAAAAAABXByaWNlAAAAAAAACwAAAAAAAAAAAAAACXRpbWVzdGFtcAAAAAAAAAYAAAAAAAAAAAAAAA1vdmVycmlkZV9zdGVwAAAAAAAAAQAAAAAAAAAB",
        "AAAABAAAAAAAAAAAAAAACE5hdkVycm9yAAAABgAAAAAAAAAMTm90UHVibGlzaGVyAAABkAAAAAAAAAAMU3RlcFRvb0xhcmdlAAABkQAAAAAAAAAKTmF2TWlzc2luZwAAAAABkgAAAAAAAAAKSW52YWxpZE5hdgAAAAABkwAAAAAAAAAITm90QWRtaW4AAAGUAAAAAAAAAA1JbnZhbGlkQ29uZmlnAAAAAAABlQ==",
        "AAAAAQAAAAAAAAAAAAAACk5hdlJlYWRpbmcAAAAAAAMAAAAAAAAAA2FnZQAAAAAGAAAAAAAAAAVwcmljZQAAAAAAAAsAAAAAAAAACXRpbWVzdGFtcAAAAAAAAAY=",
        "AAAABQAAAAAAAAAAAAAADFB1Ymxpc2hlclNldAAAAAEAAAAMUHVibGlzaGVyU2V0AAAAAwAAAAAAAAAFYXNzZXQAAAAAAAATAAAAAQAAAAAAAAAJcHVibGlzaGVyAAAAAAAAEwAAAAEAAAAAAAAACHN0ZXBfYnBzAAAABAAAAAAAAAAB",
        "AAAAAAAAAAAAAAAEYnVtcAAAAAEAAAAAAAAABWFzc2V0AAAAAAAAEwAAAAA=",
        "AAAAAAAAAAAAAAAHZ2V0X25hdgAAAAABAAAAAAAAAAVhc3NldAAAAAAAABMAAAABAAAD6QAAB9AAAAAKTmF2UmVhZGluZwAAAAAH0AAAAAhOYXZFcnJvcg==",
        "AAAAAAAAAAAAAAAHc2V0X25hdgAAAAAEAAAAAAAAAAlwdWJsaXNoZXIAAAAAAAATAAAAAAAAAAVhc3NldAAAAAAAABMAAAAAAAAABXByaWNlAAAAAAAACwAAAAAAAAANb3ZlcnJpZGVfc3RlcAAAAAAAAAEAAAABAAAD6QAAB9AAAAAKTmF2UmVhZGluZwAAAAAH0AAAAAhOYXZFcnJvcg==",
        "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAEAAAAAAAAABWFkbWluAAAAAAAAEwAAAAA=",
        "AAAAAAAAAAAAAAANc2V0X3B1Ymxpc2hlcgAAAAAAAAQAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAFYXNzZXQAAAAAAAATAAAAAAAAAAlwdWJsaXNoZXIAAAAAAAATAAAAAAAAAAhzdGVwX2JwcwAAAAQAAAABAAAD6QAAAAIAAAfQAAAACE5hdkVycm9y" ]),
      options
    )
  }
  public readonly fromJSON = {
    bump: this.txFromJSON<null>,
        get_nav: this.txFromJSON<Result<NavReading>>,
        set_nav: this.txFromJSON<Result<NavReading>>,
        set_publisher: this.txFromJSON<Result<void>>
  }
}