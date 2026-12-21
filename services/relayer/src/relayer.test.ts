import assert from "node:assert/strict";
import test from "node:test";
import {
  Account,
  Asset,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
} from "@stellar/stellar-sdk";
import { loadRelayerConfig, validateInnerEnvelope, wrapFeeBump } from "./relayer.js";

function buildDummyInvokeXdr(
  sourceKp: Keypair,
  contractId: string,
  fee = "100000",
  networkPassphrase = Networks.TESTNET
): string {
  const acct = new Account(sourceKp.publicKey(), "1");
  const contract = new Contract(contractId);
  const tx = new TransactionBuilder(acct, { fee, networkPassphrase })
    .addOperation(contract.call("bump", nativeToScVal(null)))
    .setTimeout(60)
    .build();
  tx.sign(sourceKp);
  return tx.toXDR();
}

test("relayer wraps allowlisted owner-signed inner tx without mutating inner payload", () => {
  const cfg = loadRelayerConfig({ ORIEL_NETWORK: "testnet" });
  const ownerKp = Keypair.random();
  const sponsorKp = Keypair.random();
  const marketId = [...cfg.allowedContracts][1];

  const innerXdr = buildDummyInvokeXdr(ownerKp, marketId, "150000");
  const inner = validateInnerEnvelope(innerXdr, cfg);
  const outer = wrapFeeBump(inner, sponsorKp, cfg.maxFeeStroops);

  assert.equal(outer.feeSource, sponsorKp.publicKey());
  assert.equal(
    Buffer.from(outer.innerTransaction.hash()).toString("hex"),
    Buffer.from(inner.hash()).toString("hex")
  );
  assert.equal(outer.signatures.length, 1);
});

test("relayer rejects unauthorized contract, fee cap overflow, non-invoke ops, and rate limit", () => {
  const cfg = loadRelayerConfig({ ORIEL_NETWORK: "testnet" });
  const ownerKp = Keypair.random();

  // 1. Disallowed target contract
  const rogueContract = "CDGD5H246NMEIH7KDTPTFPBTN7XJANDDSALX56K7PUKJKJFXQS4Z2GVQ";
  const rogueXdr = buildDummyInvokeXdr(ownerKp, rogueContract);
  assert.throws(() => validateInnerEnvelope(rogueXdr, cfg), /not in Oriel sponsor allowlist/);

  // 2. Fee cap exceeded
  const marketId = [...cfg.allowedContracts][1];
  const highFeeXdr = buildDummyInvokeXdr(ownerKp, marketId, "5000000");
  assert.throws(() => validateInnerEnvelope(highFeeXdr, cfg), /exceeds sponsor cap/);

  // 3. Classic payment operation refused
  const acct = new Account(ownerKp.publicKey(), "1");
  const payTx = new TransactionBuilder(acct, { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(
      Operation.payment({
        destination: Keypair.random().publicKey(),
        asset: Asset.native(),
        amount: "1",
      })
    )
    .setTimeout(60)
    .build();
  assert.throws(() => validateInnerEnvelope(payTx.toXDR(), cfg), /unsupported operation type/);

  // 4. Rate limit enforced per source account
  const strictCfg = { ...cfg, maxRequestsPerMinute: 1 };
  const buckets = new Map<string, number[]>();
  const okXdr = buildDummyInvokeXdr(ownerKp, marketId);
  validateInnerEnvelope(okXdr, strictCfg, [], buckets, 100_000);
  assert.throws(
    () => validateInnerEnvelope(okXdr, strictCfg, [], buckets, 101_000),
    /rate limit exceeded/
  );
});
