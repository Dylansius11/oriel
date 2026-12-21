import { Address, hash, Keypair, nativeToScVal, Networks, type rpc, Transaction, xdr } from "@stellar/stellar-sdk";
import { expect, it, vi } from "vitest";
import spike from "../../../deployments/spike-s1-s4.json" with { type: "json" };
import deployment from "../../../deployments/testnet.json" with { type: "json" };
import { type DelegatedInvocation, simulateDelegatedInvocation } from "../src/delegated.js";
import { createOrielClient } from "../src/index.js";
import lien from "./fixtures/lien-active-2026-12-19.json" with { type: "json" };

const session = { owner: deployment.roles.alice, walletId: "varial", networkPassphrase: Networks.TESTNET };
const account = createOrielClient({ mode: "testnet", manifest: deployment }).getOrielAddress(session.owner);
const address = new Address(account);
const tag = nativeToScVal(42n, { type: "u64" });
const nonce = 1_020_304_050_607n;
const control = { contract: spike.s1.spikeMarketId, method: "spike_owner_gated", args: [address.toScVal(), tag] };
const latestLedger = spike.s4.ownerDelegatedCall.ledger;
const mockSignature = new Uint8Array(64).fill(42);
const mockBase64 = btoa(String.fromCharCode(...mockSignature));
type RawSimulator = rpc.Server["_simulateTransaction"];

function recorded(invocation: DelegatedInvocation, v2 = true) {
  const credentials = new xdr.SorobanAddressCredentials({
    address: address.toScAddress(), nonce, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid(),
  });
  const call = new xdr.InvokeContractArgs({
    contractAddress: new Address(invocation.contract).toScAddress(), functionName: invocation.method, args: invocation.args,
  });
  const entry = new xdr.SorobanAuthorizationEntry({
    credentials: v2 ? xdr.SorobanCredentials.sorobanCredentialsAddressV2(credentials) : xdr.SorobanCredentials.sorobanCredentialsAddress(credentials),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(call), subInvocations: [],
    }),
  });
  return { entry, simulation: { id: "record", latestLedger, results: [{ xdr: tag.toXdr("base64"), auth: [entry.toXdr("base64")] }] } };
}

it("mirrors S4a: records the owner-gated call, binds the CAP-71 preimage, and enforces an unsigned envelope", async () => {
  const { entry, simulation } = recorded(control);
  const enforced = { id: "enforce", latestLedger, results: [{ xdr: tag.toXdr("base64") }] };
  const rpcSimulate = vi.fn<RawSimulator>().mockResolvedValueOnce(simulation).mockResolvedValueOnce(enforced);
  const signAuthEntry = vi.fn().mockResolvedValue(mockBase64);
  // Only signature verification is substituted; no keys are created and nothing is signed.
  const verify = vi.spyOn(Keypair.prototype, "verify").mockReturnValue(true);
  try {
    const result = await simulateDelegatedInvocation({ wallet: { signAuthEntry }, session, invocation: control, server: { _simulateTransaction: rpcSimulate } });
    expect(result).toEqual({ kind: "success", stage: "enforce", refusal: null, simulation: enforced });
    expect(rpcSimulate.mock.calls.map(([, , mode, upgraded]) => [mode, upgraded])).toEqual([["record", true], ["enforce", true]]);
    expect(signAuthEntry).toHaveBeenCalledExactlyOnceWith(expect.any(String), session);
    const preimage = xdr.HashIdPreimage.fromXdr(signAuthEntry.mock.calls[0][0], "base64");
    if (preimage.type !== "envelopeTypeSorobanAuthorizationWithAddress") throw new Error("Expected CAP-71 preimage");
    const payload = preimage.sorobanAuthorizationWithAddress;
    expect(payload.address.equals(address.toScAddress())).toBe(true);
    expect(payload.networkId.toXdr()).toEqual(hash(Networks.TESTNET));
    expect(payload.nonce.toString()).toBe(nonce.toString());
    expect(payload.signatureExpirationLedger).toBe(latestLedger + 60);
    expect(payload.invocation.equals(entry.rootInvocation)).toBe(true);
    expect(verify).toHaveBeenCalledExactlyOnceWith(hash(preimage.toXdr()), mockSignature);

    const [recordTx, signedTx] = rpcSimulate.mock.calls.map(([tx]) => new Transaction(tx.toXdr(), Networks.TESTNET));
    expect(recordTx.signatures).toEqual([]);
    expect(signedTx.signatures).toEqual([]);
    const [unsignedOp] = recordTx.operations;
    const [signedOp] = signedTx.operations;
    if (unsignedOp.type !== "invokeHostFunction" || signedOp.type !== "invokeHostFunction") throw new Error("Expected invoke operation");
    expect(unsignedOp.auth).toEqual([]);
    expect(signedOp.func.equals(unsignedOp.func)).toBe(true);
    expect(signedOp.auth).toHaveLength(1);
    const [signed] = signedOp.auth ?? [];
    expect(signed.rootInvocation.equals(entry.rootInvocation)).toBe(true);
    if (signed.credentials.type !== "sorobanCredentialsAddressWithDelegates") throw new Error("Expected delegated credentials");
    const { addressCredentials, delegates } = signed.credentials.addressWithDelegates;
    expect(addressCredentials).toMatchObject({ nonce: payload.nonce, signatureExpirationLedger: payload.signatureExpirationLedger });
    expect(addressCredentials.address.equals(payload.address)).toBe(true);
    expect(addressCredentials.signature.equals(xdr.ScVal.scvVec([nativeToScVal("Delegated", { type: "symbol" })]))).toBe(true);
    expect(delegates).toHaveLength(1);
    const [owner] = delegates;
    expect(Address.fromScAddress(owner.address).toString()).toBe(session.owner);
    expect(owner.nestedDelegates).toEqual([]);
    const expectedSignature = nativeToScVal({ public_key: Keypair.fromPublicKey(session.owner).rawPublicKey(), signature: mockSignature }, {
      type: { public_key: ["symbol", null], signature: ["symbol", null] },
    });
    expect(owner.signature.equals(xdr.ScVal.scvVec([expectedSignature]))).toBe(true);
  } finally {
    verify.mockRestore();
  }
});

it("promotes legacy recorded ADDRESS and decodes the real wrapped refusal at enforce", async () => {
  const transfer = { contract: lien.tokenContractId, method: lien.method, args: [address.toScVal(), new Address(lien.to).toScVal(), nativeToScVal(BigInt(lien.amount), { type: "i128" })] };
  const raw = { id: "enforce", latestLedger: lien.latestLedger, error: lien.error, events: lien.events };
  const rpcSimulate = vi.fn<RawSimulator>().mockResolvedValueOnce(recorded(transfer, false).simulation).mockResolvedValueOnce(raw);
  const verify = vi.spyOn(Keypair.prototype, "verify").mockReturnValue(true);
  try {
    await expect(simulateDelegatedInvocation({ wallet: { signAuthEntry: vi.fn().mockResolvedValue(mockBase64) }, session, invocation: transfer, server: { _simulateTransaction: rpcSimulate } })).resolves.toMatchObject({
      kind: "refused", stage: "enforce", simulation: raw, refusal: { name: "LienActive", code: 100, contract: "oriel-account" },
    });
  } finally {
    verify.mockRestore();
  }
});

it("does not prompt if RPC records different invocation arguments", async () => {
  const rpcSimulate = vi.fn<RawSimulator>().mockResolvedValueOnce(recorded({ ...control, args: [address.toScVal(), nativeToScVal(43n, { type: "u64" })] }).simulation);
  const signAuthEntry = vi.fn();
  await expect(simulateDelegatedInvocation({ wallet: { signAuthEntry }, session, invocation: control, server: { _simulateTransaction: rpcSimulate } })).resolves.toMatchObject({
    kind: "failed", stage: "record", message: "Recorded authorization does not match the requested contract call",
  });
  expect(signAuthEntry).not.toHaveBeenCalled();
  expect(rpcSimulate).toHaveBeenCalledTimes(1);
});

it("never enforces if the wallet does not approve or returns an invalid signature", async () => {
  for (const signAuthEntry of [vi.fn().mockRejectedValue(new Error("User declined")), vi.fn().mockResolvedValue(mockBase64)]) {
    const { simulation } = recorded(control);
    const rpcSimulate = vi.fn<RawSimulator>().mockResolvedValueOnce(simulation);
    await expect(simulateDelegatedInvocation({ wallet: { signAuthEntry }, session, invocation: control, server: { _simulateTransaction: rpcSimulate } })).resolves.toMatchObject({
      kind: "failed", stage: "sign", simulation, refusal: null,
    });
    expect(rpcSimulate).toHaveBeenCalledTimes(1);
  }
});
