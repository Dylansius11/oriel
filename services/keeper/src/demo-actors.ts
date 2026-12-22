import {
  Address,
  Contract,
  Keypair,
  type Transaction,
  TransactionBuilder,
  authorizeEntry,
  nativeToScVal,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";
import { type RuntimeConfig, decodeContractError } from "./config.js";

export interface ActorWriteResult {
  action: "authorize-holder" | "mark-nav" | "foreclose";
  actorPublicKey: string;
  status: "SUCCESS" | "REFUSED" | "FAILED";
  txHash?: string;
  ledger?: number;
  refusalCode?: number;
  refusalName?: string;
  error?: string;
  returnValue?: unknown;
  latencyMs: number;
}

/** Approved demo NAV presets (7 decimals: 10_000_000 = 1.0000000). */
export const ALLOWED_NAV_PRESETS: Record<string, { price: bigint; allowOverride: boolean }> = {
  "1.0000": { price: 10_000_000n, allowOverride: true },
  "0.9550": { price: 9_550_000n, allowOverride: false },
  "0.9400": { price: 9_400_000n, allowOverride: false },
  "0.9000": { price: 9_000_000n, allowOverride: true },
};

function assertDemoGate(cfg: RuntimeConfig): void {
  if (!cfg.demoMode) {
    throw new Error("Refused: ORIEL_DEMO_MODE=1 is required for demo actor writes");
  }
  if (cfg.manifest.network !== "testnet") {
    throw new Error("Refused: demo actors are restricted to Stellar testnet");
  }
}

export async function submitAndAwait(
  server: rpc.Server,
  tx: ReturnType<TransactionBuilder["build"]>,
  timeoutMs = 45_000
): Promise<{ status: "SUCCESS" | "FAILED"; txHash: string; ledger: number; returnValue?: unknown; error?: string }> {
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR") {
    throw new Error(`sendTransaction rejected: ${JSON.stringify(sent.errorResult ?? sent.status)}`);
  }

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await server.getTransaction(sent.hash);
    if (res.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      let decoded: unknown;
      if (res.returnValue) {
        decoded = scValToNative(res.returnValue);
      }
      return {
        status: "SUCCESS",
        txHash: sent.hash,
        ledger: res.ledger,
        returnValue: decoded,
      };
    }
    if (res.status === rpc.Api.GetTransactionStatus.FAILED) {
      return {
        status: "FAILED",
        txHash: sent.hash,
        ledger: res.ledger,
        error: "Transaction failed on ledger",
      };
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Timed out waiting for transaction ${sent.hash} (check RPC getTransaction before retrying)`);
}

async function signNonSourceAuthEntries(
  server: rpc.Server,
  prepared: ReturnType<TransactionBuilder["build"]>,
  signers: Map<string, Keypair>,
  networkPassphrase: string
): Promise<void> {
  const latest = await server.getLatestLedger();
  const validUntilLedger = latest.sequence + 100;

  for (const op of prepared.operations) {
    if (op.type !== "invokeHostFunction" || !op.auth) continue;
    for (let i = 0; i < op.auth.length; i++) {
      const entry = op.auth[i];
      const creds = entry.credentials;
      if (
        creds.type !== "sorobanCredentialsAddress" &&
        creds.type !== "sorobanCredentialsAddressV2"
      ) {
        continue;
      }
      const addrCreds =
        creds.type === "sorobanCredentialsAddress" ? creds.address : creds.addressV2;
      const addrStr = Address.fromScAddress(addrCreds.address).toString();
      const kp = signers.get(addrStr);
      if (kp) {
        op.auth[i] = await authorizeEntry(entry, kp, validUntilLedger, networkPassphrase);
      }
    }
  }
}

export async function authorizeHolder(
  cfg: RuntimeConfig,
  holderAddress: string,
  authorize = true
): Promise<ActorWriteResult> {
  const started = Date.now();
  assertDemoGate(cfg);
  if (!cfg.issuerSecret) {
    throw new Error("Missing ORIEL_ISSUER_SECRET");
  }

  const issuerKp = Keypair.fromSecret(cfg.issuerSecret);
  if (issuerKp.publicKey() !== cfg.manifest.roles.issuer) {
    throw new Error("ORIEL_ISSUER_SECRET public key does not match manifest roles.issuer");
  }

  const server = new rpc.Server(cfg.rpcUrl);
  const sourceAccount = await server.getAccount(issuerKp.publicKey());
  const sac = new Contract(cfg.manifest.assets.fundShare.contractId);

  const tx = new TransactionBuilder(sourceAccount, {
    fee: "100000",
    networkPassphrase: cfg.networkPassphrase,
  })
    .addOperation(
      sac.call(
        "set_authorized",
        new Address(holderAddress).toScVal(),
        nativeToScVal(authorize, { type: "bool" })
      )
    )
    .setTimeout(60)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    const dec = decodeContractError(sim.error);
    return {
      action: "authorize-holder",
      actorPublicKey: issuerKp.publicKey(),
      status: "REFUSED",
      refusalCode: dec.code,
      refusalName: dec.name,
      error: sim.error,
      latencyMs: Date.now() - started,
    };
  }

  const prepared = rpc.assembleTransaction(tx, sim).build();
  prepared.sign(issuerKp);
  const res = await submitAndAwait(server, prepared);

  return {
    action: "authorize-holder",
    actorPublicKey: issuerKp.publicKey(),
    status: res.status,
    txHash: res.txHash,
    ledger: res.ledger,
    returnValue: res.returnValue,
    error: res.error,
    latencyMs: Date.now() - started,
  };
}

export async function markNav(
  cfg: RuntimeConfig,
  presetKey: keyof typeof ALLOWED_NAV_PRESETS,
  overrideStep = false
): Promise<ActorWriteResult> {
  const started = Date.now();
  assertDemoGate(cfg);
  if (!cfg.issuerSecret) {
    throw new Error("Missing ORIEL_ISSUER_SECRET");
  }

  const preset = ALLOWED_NAV_PRESETS[presetKey];
  if (!preset) {
    throw new Error(`Unsupported NAV preset '${presetKey}'. Allowed: ${Object.keys(ALLOWED_NAV_PRESETS).join(", ")}`);
  }
  if (overrideStep && !preset.allowOverride) {
    throw new Error(`Override step is not permitted for preset '${presetKey}'`);
  }

  const publisherKp = Keypair.fromSecret(cfg.issuerSecret);
  if (publisherKp.publicKey() !== cfg.manifest.roles.navPublisher) {
    throw new Error("ORIEL_ISSUER_SECRET public key does not match manifest roles.navPublisher");
  }

  const server = new rpc.Server(cfg.rpcUrl);
  const sourceAccount = await server.getAccount(publisherKp.publicKey());
  const navFeed = new Contract(cfg.manifest.contracts["nav-feed"].contractId);

  const tx = new TransactionBuilder(sourceAccount, {
    fee: "100000",
    networkPassphrase: cfg.networkPassphrase,
  })
    .addOperation(
      navFeed.call(
        "set_nav",
        new Address(publisherKp.publicKey()).toScVal(),
        new Address(cfg.manifest.assets.fundShare.contractId).toScVal(),
        nativeToScVal(preset.price, { type: "i128" }),
        nativeToScVal(overrideStep, { type: "bool" })
      )
    )
    .setTimeout(60)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    const dec = decodeContractError(sim.error);
    return {
      action: "mark-nav",
      actorPublicKey: publisherKp.publicKey(),
      status: "REFUSED",
      refusalCode: dec.code,
      refusalName: dec.name,
      error: sim.error,
      latencyMs: Date.now() - started,
    };
  }

  const prepared = rpc.assembleTransaction(tx, sim).build();
  prepared.sign(publisherKp);
  const res = await submitAndAwait(server, prepared);

  return {
    action: "mark-nav",
    actorPublicKey: publisherKp.publicKey(),
    status: res.status,
    txHash: res.txHash,
    ledger: res.ledger,
    returnValue: res.returnValue,
    error: res.error,
    latencyMs: Date.now() - started,
  };
}

export async function forecloseLoan(
  cfg: RuntimeConfig,
  loanId: bigint,
  beforeSubmit?: (tx: Transaction) => void
): Promise<ActorWriteResult> {
  const started = Date.now();
  assertDemoGate(cfg);
  if (!cfg.keeperSecret || !cfg.liquidatorSecret) {
    throw new Error("Missing ORIEL_KEEPER_SECRET or ORIEL_LIQUIDATOR_SECRET");
  }

  const keeperKp = Keypair.fromSecret(cfg.keeperSecret);
  const liquidatorKp = Keypair.fromSecret(cfg.liquidatorSecret);
  if (liquidatorKp.publicKey() !== cfg.manifest.roles.liquidator) {
    throw new Error("ORIEL_LIQUIDATOR_SECRET public key does not match manifest roles.liquidator");
  }

  const server = new rpc.Server(cfg.rpcUrl);
  const marketId = cfg.manifest.contracts["oriel-market"].contractId;
  const usdcId = cfg.manifest.assets.usdc.contractId;

  // Ensure liquidator has sufficient USDC allowance for oriel-market so foreclose uses
  // transfer_from (immune to 1-ledger interest accrual drift in Soroban auth sub-invocations).
  const latest = await server.getLatestLedger();
  const liqAcctForRead = await server.getAccount(liquidatorKp.publicKey());
  const usdc = new Contract(usdcId);
  const allowTx = new TransactionBuilder(liqAcctForRead, {
    fee: "100",
    networkPassphrase: cfg.networkPassphrase,
  })
    .addOperation(
      usdc.call(
        "allowance",
        new Address(liquidatorKp.publicKey()).toScVal(),
        new Address(marketId).toScVal()
      )
    )
    .setTimeout(30)
    .build();
  const allowSim = await server.simulateTransaction(allowTx);
  const currentAllowance =
    !rpc.Api.isSimulationError(allowSim) && allowSim.result
      ? (scValToNative(allowSim.result.retval) as bigint)
      : 0n;

  const minAllowance = 12_000_000_0000000n;
  if (currentAllowance < minAllowance) {
    const liqAcct = await server.getAccount(liquidatorKp.publicKey());
    const approveTx = new TransactionBuilder(liqAcct, {
      fee: "100000",
      networkPassphrase: cfg.networkPassphrase,
    })
      .addOperation(
        usdc.call(
          "approve",
          new Address(liquidatorKp.publicKey()).toScVal(),
          new Address(marketId).toScVal(),
          nativeToScVal(15_000_000_0000000n, { type: "i128" }),
          nativeToScVal(latest.sequence + 100_000, { type: "u32" })
        )
      )
      .setTimeout(60)
      .build();
    const approveSim = await server.simulateTransaction(approveTx);
    if (rpc.Api.isSimulationError(approveSim)) {
      throw new Error(`Liquidator USDC approve simulation failed: ${approveSim.error}`);
    }
    const preparedApprove = rpc.assembleTransaction(approveTx, approveSim).build();
    preparedApprove.sign(liquidatorKp);
    const approveRes = await submitAndAwait(server, preparedApprove);
    if (approveRes.status !== "SUCCESS") {
      throw new Error(`Liquidator USDC approve failed on ledger ${approveRes.ledger}`);
    }
  }

  const sourceAccount = await server.getAccount(keeperKp.publicKey());
  const market = new Contract(marketId);

  const tx = new TransactionBuilder(sourceAccount, {
    fee: "100000",
    networkPassphrase: cfg.networkPassphrase,
  })
    .addOperation(
      market.call(
        "foreclose",
        nativeToScVal(loanId, { type: "u64" }),
        new Address(liquidatorKp.publicKey()).toScVal()
      )
    )
    .setTimeout(60)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    const dec = decodeContractError(sim.error);
    return {
      action: "foreclose",
      actorPublicKey: keeperKp.publicKey(),
      status: "REFUSED",
      refusalCode: dec.code,
      refusalName: dec.name,
      error: sim.error,
      latencyMs: Date.now() - started,
    };
  }

  // Re-assemble with signed non-root auth entry for liquidator (keeper pays fee, liquidator approves USDC payment)
  const assembled = rpc.assembleTransaction(tx, sim).build();
  const extraSigners = new Map<string, Keypair>([[liquidatorKp.publicKey(), liquidatorKp]]);
  await signNonSourceAuthEntries(server, assembled, extraSigners, cfg.networkPassphrase);

  // Re-simulate in enforce mode to refresh Soroban footprint/fee after attaching signature if needed
  const enforcedSim = await server.simulateTransaction(assembled);
  if (rpc.Api.isSimulationError(enforcedSim)) {
    const dec = decodeContractError(enforcedSim.error);
    return {
      action: "foreclose",
      actorPublicKey: keeperKp.publicKey(),
      status: "REFUSED",
      refusalCode: dec.code,
      refusalName: dec.name,
      error: enforcedSim.error,
      latencyMs: Date.now() - started,
    };
  }

  const finalTx = rpc.assembleTransaction(assembled, enforcedSim).build();
  finalTx.sign(keeperKp);
  beforeSubmit?.(finalTx);
  const res = await submitAndAwait(server, finalTx);

  return {
    action: "foreclose",
    actorPublicKey: keeperKp.publicKey(),
    status: res.status,
    txHash: res.txHash,
    ledger: res.ledger,
    returnValue: res.returnValue,
    error: res.error,
    latencyMs: Date.now() - started,
  };
}
