/**
 * Historical CAP-71 reference (D-15 in docs/OPEN-DECISIONS.md).
 * Freighter/Varial refuses Oriel contract-bound auth entries. Product actions
 * use owner_call with ordinary transaction signing via @oriel/sdk/owner-call.
 */
import {
  Account,
  Address,
  authorizeEntry,
  BASE_FEE,
  buildWithDelegatesEntry,
  nativeToScVal,
  Operation,
  rpc,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
/** S4a spike market (`deployments/spike-s1-s4.json` `s1.spikeMarketId`; that file starts with a BOM, so bundlers cannot import it). */
const SPIKE_MARKET_ID = "CAUNHUXOQJHVFCVU5GTAIGY6HZ6CNT22EPDQB7NCPUH7Z5G2MSTRT5TV";
import testnetDeployment from "../../../deployments/testnet.json" with { type: "json" };
import { deriveOrielAddress } from "./address.js";
import type { WalletSession } from "./domain.js";
import { loadManifest } from "./manifest.js";
import { decodeSimulationRefusal, type Refusal } from "./refusals.js";
import type { WalletAdapter } from "./wallet.js";

const manifest = loadManifest(testnetDeployment);
const expirationWindow = 60;

type RawSimulation = rpc.Api.RawSimulateTransactionResponse;
type Signer = Pick<WalletAdapter, "signAuthEntry">;

export interface DelegatedInvocation {
  contract: string;
  method: string;
  args: xdr.ScVal[];
}

export interface DelegatedSimulationOptions {
  wallet: Signer;
  session: WalletSession;
  invocation: DelegatedInvocation;
  /** Raw transport so the operator can inspect the original RPC diagnostics. */
  server?: Pick<rpc.Server, "_simulateTransaction">;
}

export type DelegatedSimulationResult =
  | { kind: "success"; stage: "enforce"; simulation: RawSimulation; refusal: null }
  | { kind: "refused"; stage: "record" | "enforce"; simulation: RawSimulation; refusal: Refusal }
  | { kind: "failed"; stage: "record" | "sign" | "enforce"; simulation: RawSimulation | null; refusal: null; message: string };

function recordedEntry(simulation: RawSimulation, account: string, expectedCall: xdr.InvokeContractArgs) {
  const entries = simulation.results?.[0]?.auth;
  if (entries?.length !== 1) throw new Error("Expected exactly one recorded Oriel account authorization");
  const entry = xdr.SorobanAuthorizationEntry.fromXdr(entries[0], "base64");
  const { credentials, rootInvocation } = entry;
  // Some RPC nodes still record legacy ADDRESS. Promote either to CAP-71.
  const addressCredentials = credentials.type === "sorobanCredentialsAddressV2" ? credentials.addressV2
    : credentials.type === "sorobanCredentialsAddress" ? credentials.address : null;
  if (!addressCredentials || Address.fromScAddress(addressCredentials.address).toString() !== account) {
    throw new Error("RPC did not record authorization for the connected owner's Oriel account");
  }
  const root = rootInvocation.function;
  if (root.type !== "sorobanAuthorizedFunctionTypeContractFn" || root.contractFn.toXdr("base64") !== expectedCall.toXdr("base64")) {
    throw new Error("Recorded authorization does not match the requested contract call");
  }
  return entry;
}

/**
 * CAP-71 delegated path: records one root invocation and enforces it in testnet RPC
 * with a compatible wallet. Never submits. Freighter/Varial 5.41.1 and later
 * (verified through 5.54.0) cannot sign this contract-bound authorization.
 */
export async function simulateDelegatedInvocation({
  wallet,
  session,
  invocation,
  server = new rpc.Server(manifest.rpcUrl, { timeout: 15000 }),
}: DelegatedSimulationOptions): Promise<DelegatedSimulationResult> {
  let stage: "record" | "sign" | "enforce" = "record";
  let simulation: RawSimulation | null = null;
  const failed = (message: string): DelegatedSimulationResult => ({ kind: "failed", stage, simulation, refusal: null, message });
  const { owner } = session;
  const { networkPassphrase } = manifest;
  try {
    const account = deriveOrielAddress(owner, manifest);
    const { contract, method, args } = invocation;
    const call = new xdr.InvokeContractArgs({ contractAddress: new Address(contract).toScAddress(), functionName: method, args });
    const func = xdr.HostFunction.hostFunctionTypeInvokeContract(call);
    // Sequence lookup and envelope signatures are not needed for simulateTransaction.
    const build = (auth?: xdr.SorobanAuthorizationEntry[]) => new TransactionBuilder(new Account(owner, "0"), {
      fee: BASE_FEE,
      networkPassphrase,
    }).addOperation(Operation.invokeHostFunction({ func, auth })).setTimeout(0).build();

    simulation = await server._simulateTransaction(build(), undefined, "record", true);
    if (simulation.error) {
      const refusal = decodeSimulationRefusal(simulation);
      return refusal ? { kind: "refused", stage, simulation, refusal } : failed(simulation.error);
    }
    if (simulation.restorePreamble) return failed("The invocation requires ledger restoration before it can be tested");
    const entry = recordedEntry(simulation, account, call);
    const validUntilLedgerSeq = simulation.latestLedger + expirationWindow;
    const withDelegates = buildWithDelegatesEntry({
      entry,
      validUntilLedgerSeq,
      delegates: [{ address: owner }],
      signature: xdr.ScVal.scvVec([nativeToScVal("Delegated", { type: "symbol" })]),
    });

    stage = "sign";
    const signed = await authorizeEntry(withDelegates, async (preimage) => {
      // Freighter returns the raw signature, not a signed authorization entry.
      const base64 = await wallet.signAuthEntry(preimage.toXdr("base64"), session);
      const signature = Uint8Array.from(atob(base64), (byte) => byte.charCodeAt(0));
      if (signature.length !== 64) throw new Error("Wallet did not return a 64-byte Ed25519 authorization signature");
      return signature;
    }, validUntilLedgerSeq, networkPassphrase, owner);

    stage = "enforce";
    simulation = null;
    simulation = await server._simulateTransaction(build([signed]), undefined, "enforce", true);
    if (simulation.error) {
      const refusal = decodeSimulationRefusal(simulation);
      return refusal ? { kind: "refused", stage, simulation, refusal } : failed(simulation.error);
    }
    if (simulation.restorePreamble || !simulation.results?.[0]?.xdr) {
      return failed("Enforcing simulation requires ledger restoration or returned no invocation result");
    }
    return { kind: "success", stage, simulation, refusal: null };
  } catch (error) {
    return failed(error instanceof Error ? error.message : String(error));
  }
}

/** Simulate moving one raw unit of test ORSH back to the issuer, which does not need a trustline. */
export function simulateOrielShareTransfer(wallet: Signer, session: WalletSession) {
  const { contractId, issuer } = manifest.assets.fundShare;
  return simulateDelegatedInvocation({ wallet, session, invocation: {
    contract: contractId,
    method: "transfer",
    args: [new Address(deriveOrielAddress(session.owner, manifest)).toScVal(), new Address(issuer).toScVal(), nativeToScVal(1n, { type: "i128" })],
  } });
}

/** The S4a spike's permission check: requires the account's authorization and just returns tag 42. */
export function simulateS4OwnerGated(wallet: Signer, session: WalletSession) {
  return simulateDelegatedInvocation({ wallet, session, invocation: {
    contract: SPIKE_MARKET_ID,
    method: "spike_owner_gated",
    args: [new Address(deriveOrielAddress(session.owner, manifest)).toScVal(), nativeToScVal(42n, { type: "u64" })],
  } });
}
