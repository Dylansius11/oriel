import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Address,
  FeeBumpTransaction,
  Keypair,
  Networks,
  type Transaction,
  TransactionBuilder,
  rpc,
} from "@stellar/stellar-sdk";

export interface RelayerConfig {
  rpcUrl: string;
  networkPassphrase: string;
  allowedContracts: Set<string>;
  maxFeeStroops: number;
  maxRequestsPerMinute: number;
  sponsorSecret?: string;
}

export interface SponsorResult {
  outerHash: string;
  innerHash: string;
  sponsorPublicKey: string;
  status: "SUCCESS" | "FAILED";
  ledger: number;
}

const DEFAULT_MANIFEST_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../deployments/testnet-owner-call.json"
);

export function loadRelayerConfig(
  env: NodeJS.ProcessEnv = process.env,
  manifestPath = DEFAULT_MANIFEST_PATH
): RelayerConfig {
  const envNet = env.ORIEL_NETWORK ?? "testnet";
  if (envNet !== "testnet") {
    throw new Error(`Relayer restricted to testnet; got ORIEL_NETWORK=${envNet}`);
  }
  const raw = fs.readFileSync(manifestPath, "utf8").replace(/^\uFEFF/, "");
  const manifest = JSON.parse(raw) as {
    network: string;
    networkPassphrase: string;
    rpcUrl: string;
    contracts: Record<string, { contractId: string }>;
    assets: Record<string, { contractId: string }>;
  };
  if (manifest.network !== "testnet" || manifest.networkPassphrase !== Networks.TESTNET) {
    throw new Error("Manifest is not Stellar Testnet");
  }

  const allowedContracts = new Set<string>([
    manifest.contracts["oriel-factory"].contractId,
    manifest.contracts["oriel-market"].contractId,
    manifest.assets.fundShare.contractId,
    manifest.assets.usdc.contractId,
  ]);
  if (manifest.contracts["safe-strategy"]?.contractId) {
    allowedContracts.add(manifest.contracts["safe-strategy"].contractId);
  }

  return {
    rpcUrl: env.ORIEL_RPC_URL || manifest.rpcUrl,
    networkPassphrase: Networks.TESTNET,
    allowedContracts,
    maxFeeStroops: Number(env.ORIEL_SPONSOR_MAX_FEE_STROOPS ?? 2_000_000),
    maxRequestsPerMinute: Number(env.ORIEL_SPONSOR_RATE_LIMIT ?? 10),
    sponsorSecret: env.ORIEL_SPONSOR_SECRET || undefined,
  };
}

export function validateInnerEnvelope(
  innerXdrBase64: string,
  cfg: RelayerConfig,
  extraAllowedContracts: Iterable<string> = [],
  rateBuckets: Map<string, number[]> = new Map(),
  nowMs = Date.now()
): Transaction {
  let parsed: Transaction | FeeBumpTransaction;
  try {
    parsed = TransactionBuilder.fromXDR(innerXdrBase64, cfg.networkPassphrase);
  } catch (err) {
    throw new Error(`Invalid inner transaction XDR for testnet: ${String(err)}`);
  }

  if (parsed instanceof FeeBumpTransaction) {
    throw new Error("Refused: nested fee-bump transactions are not allowed");
  }
  if (parsed.operations.length !== 1) {
    throw new Error(`Refused: expected exactly 1 operation, got ${parsed.operations.length}`);
  }

  const op = parsed.operations[0];
  if (op.type !== "invokeHostFunction") {
    throw new Error(`Refused: unsupported operation type '${op.type}'`);
  }

  const fn = op.func;
  if (fn.type !== "hostFunctionTypeInvokeContract") {
    throw new Error(`Refused: only contract invocations may be sponsored, got '${fn.type}'`);
  }

  const targetContract = Address.fromScAddress(fn.invokeContract.contractAddress).toString();
  const allowed = new Set<string>(cfg.allowedContracts);
  for (const c of extraAllowedContracts) allowed.add(c);
  if (!allowed.has(targetContract)) {
    throw new Error(`Refused: target contract ${targetContract} is not in Oriel sponsor allowlist`);
  }

  const innerFee = Number(parsed.fee);
  if (!Number.isFinite(innerFee) || innerFee > cfg.maxFeeStroops) {
    throw new Error(`Refused: inner fee ${innerFee} exceeds sponsor cap ${cfg.maxFeeStroops}`);
  }

  // Per-source sliding-window rate limit (1 minute)
  const source = parsed.source;
  const windowStart = nowMs - 60_000;
  const recent = (rateBuckets.get(source) ?? []).filter((ts) => ts >= windowStart);
  if (recent.length >= cfg.maxRequestsPerMinute) {
    throw new Error(`Refused: rate limit exceeded for source ${source}`);
  }
  recent.push(nowMs);
  rateBuckets.set(source, recent);

  return parsed;
}

export function wrapFeeBump(
  innerTx: Transaction,
  sponsorKeypair: Keypair,
  maxFeeStroops: number,
  networkPassphrase: Networks = Networks.TESTNET
): FeeBumpTransaction {
  const outerFee = Math.max(Number(innerTx.fee) + 100_000, 200_000);
  if (outerFee > maxFeeStroops) {
    throw new Error(`Refused: outer fee ${outerFee} exceeds sponsor cap ${maxFeeStroops}`);
  }
  const feeBump = TransactionBuilder.buildFeeBumpTransaction(
    sponsorKeypair,
    String(outerFee),
    innerTx,
    networkPassphrase
  );
  feeBump.sign(sponsorKeypair);
  return feeBump;
}

export async function sponsorAndSubmit(
  innerXdrBase64: string,
  cfg: RelayerConfig,
  extraAllowedContracts: Iterable<string> = [],
  rateBuckets: Map<string, number[]> = new Map()
): Promise<SponsorResult> {
  if (!cfg.sponsorSecret) {
    throw new Error("Missing ORIEL_SPONSOR_SECRET");
  }
  const innerTx = validateInnerEnvelope(innerXdrBase64, cfg, extraAllowedContracts, rateBuckets);
  const sponsorKp = Keypair.fromSecret(cfg.sponsorSecret);
  const outerTx = wrapFeeBump(innerTx, sponsorKp, cfg.maxFeeStroops, Networks.TESTNET);

  const server = new rpc.Server(cfg.rpcUrl);
  const sent = await server.sendTransaction(outerTx);
  if (sent.status === "ERROR") {
    throw new Error(`Fee-bump submission rejected: ${JSON.stringify(sent.errorResult ?? sent.status)}`);
  }

  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const res = await server.getTransaction(sent.hash);
    if (res.status === rpc.Api.GetTransactionStatus.SUCCESS || res.status === rpc.Api.GetTransactionStatus.FAILED) {
      return {
        outerHash: sent.hash,
        innerHash: Buffer.from(innerTx.hash()).toString("hex"),
        sponsorPublicKey: sponsorKp.publicKey(),
        status: res.status === rpc.Api.GetTransactionStatus.SUCCESS ? "SUCCESS" : "FAILED",
        ledger: res.ledger,
      };
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Timed out waiting for sponsored fee-bump tx ${sent.hash}`);
}
