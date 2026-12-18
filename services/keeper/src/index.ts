import {
  Address,
  Contract,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";
import { loadRuntimeConfig, decodeContractError } from "./config.js";
import { forecloseLoan } from "./demo-actors.js";

interface LoanRecord {
  account: string;
  asset: string;
  pledged: bigint;
  debt_units: bigint;
  opened_at: bigint;
  closed_at?: bigint;
  close_reason: unknown;
}

interface HealthRecord {
  state: unknown;
  debt: bigint;
  effective: bigint;
  ltv_bps: number;
  pause_reason?: number;
}

function serializeBigInts(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(serializeBigInts);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = serializeBigInts(v);
    }
    return out;
  }
  return value;
}

function enumTag(v: unknown): string {
  if (typeof v === "string") return v;
  if (Array.isArray(v) && typeof v[0] === "string") return v[0];
  if (v && typeof v === "object" && "tag" in v) return String((v as { tag: unknown }).tag);
  return String(v);
}

async function readContract<T>(
  server: rpc.Server,
  sourcePubKey: string,
  networkPassphrase: string,
  contractId: string,
  method: string,
  ...args: ReturnType<typeof nativeToScVal>[]
): Promise<{ ok: true; value: T } | { ok: false; code?: number; name?: string; error: string }> {
  const acct = await server.getAccount(sourcePubKey);
  const contract = new Contract(contractId);
  const tx = new TransactionBuilder(acct, { fee: "100", networkPassphrase })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    const dec = decodeContractError(sim.error);
    return { ok: false, code: dec.code, name: dec.name, error: sim.error };
  }
  if (!sim.result) {
    return { ok: false, error: "Simulation returned no result" };
  }
  return { ok: true, value: scValToNative(sim.result.retval) as T };
}

async function runCycle(execute: boolean, inFlight: Set<string>): Promise<void> {
  const cfg = loadRuntimeConfig();
  const server = new rpc.Server(cfg.rpcUrl);
  const marketId = cfg.manifest.contracts["oriel-market"].contractId;
  const readerPub = cfg.manifest.roles.keeper;
  const latest = await server.getLatestLedger();

  const mode = execute ? "execute" : "inspect";
  const maxScan = 50;

  for (let id = 1; id <= maxScan; id++) {
    const loanId = BigInt(id);
    const loanRes = await readContract<LoanRecord>(
      server,
      readerPub,
      cfg.networkPassphrase,
      marketId,
      "get_loan",
      nativeToScVal(loanId, { type: "u64" })
    );
    if (!loanRes.ok) {
      if (loanRes.code === 309) {
        // LoanNotFound -> end of authoritative sequential loan set
        break;
      }
      console.log(
        JSON.stringify({
          mode,
          ledger: latest.sequence,
          loanId: id,
          actor: readerPub,
          action: "scan",
          skipReason: loanRes.name ?? loanRes.error,
        })
      );
      break;
    }

    const closeTag = enumTag(loanRes.value.close_reason);
    if (closeTag !== "None") {
      console.log(
        JSON.stringify({
          mode,
          ledger: latest.sequence,
          loanId: id,
          actor: readerPub,
          action: "skip",
          skipReason: `AlreadyClosed(${closeTag})`,
        })
      );
      continue;
    }

    const healthRes = await readContract<HealthRecord>(
      server,
      readerPub,
      cfg.networkPassphrase,
      marketId,
      "health",
      nativeToScVal(loanId, { type: "u64" })
    );
    if (!healthRes.ok) {
      console.log(
        JSON.stringify({
          mode,
          ledger: latest.sequence,
          loanId: id,
          actor: readerPub,
          action: "skip",
          skipReason: healthRes.name ?? healthRes.error,
        })
      );
      continue;
    }

    const stateTag = enumTag(healthRes.value.state);
    if (stateTag !== "Foreclosable") {
      console.log(
        JSON.stringify({
          mode,
          ledger: latest.sequence,
          loanId: id,
          actor: readerPub,
          action: "skip",
          skipReason: stateTag === "Paused" ? `Paused(${healthRes.value.pause_reason ?? "unknown"})` : `NotForeclosable(${stateTag})`,
          ltvBps: healthRes.value.ltv_bps,
          debt: healthRes.value.debt.toString(),
          effective: healthRes.value.effective.toString(),
        })
      );
      continue;
    }

    // Check liquidator USDC balance before execution
    const liqUsdc = await readContract<bigint>(
      server,
      readerPub,
      cfg.networkPassphrase,
      cfg.manifest.assets.usdc.contractId,
      "balance",
      new Address(cfg.manifest.roles.liquidator).toScVal()
    );

    if (!execute) {
      console.log(
        JSON.stringify({
          mode,
          ledger: latest.sequence,
          loanId: id,
          actor: readerPub,
          action: "eligible_dry_run",
          ltvBps: healthRes.value.ltv_bps,
          debt: healthRes.value.debt.toString(),
          effective: healthRes.value.effective.toString(),
          liquidatorUsdc: liqUsdc.ok ? liqUsdc.value.toString() : "unreadable",
        })
      );
      continue;
    }

    const jobKey = `${cfg.manifest.network}:${marketId}:${id}:foreclose`;
    if (inFlight.has(jobKey)) {
      console.log(
        JSON.stringify({
          mode,
          ledger: latest.sequence,
          loanId: id,
          actor: readerPub,
          action: "skip",
          skipReason: "InFlightCoalesced",
        })
      );
      continue;
    }

    inFlight.add(jobKey);
    try {
      const outcome = await forecloseLoan(cfg, loanId);
      console.log(
        JSON.stringify({
          mode,
          ledger: outcome.ledger ?? latest.sequence,
          loanId: id,
          actor: outcome.actorPublicKey,
          action: "foreclose",
          status: outcome.status,
          txHash: outcome.txHash,
          refusalName: outcome.refusalName,
          receipt: serializeBigInts(outcome.returnValue),
          latencyMs: outcome.latencyMs,
        })
      );
    } finally {
      inFlight.delete(jobKey);
    }
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const once = args.includes("--once");
  const execute = args.includes("--execute");
  const intervalArg = args.find((a) => a.startsWith("--interval-ms="));
  const intervalMs = intervalArg ? Number(intervalArg.split("=")[1]) : 10_000;

  if (execute && (!process.env.ORIEL_KEEPER_SECRET || !process.env.ORIEL_LIQUIDATOR_SECRET)) {
    throw new Error("--execute requires ORIEL_KEEPER_SECRET and ORIEL_LIQUIDATOR_SECRET in environment");
  }

  const inFlight = new Set<string>();
  await runCycle(execute, inFlight);

  if (!once) {
    setInterval(() => {
      runCycle(execute, inFlight).catch((err) => {
        console.error(JSON.stringify({ level: "error", message: String(err) }));
      });
    }, intervalMs);
  }
}

main().catch((err) => {
  console.error(JSON.stringify({ level: "fatal", message: String(err) }));
  process.exit(1);
});
