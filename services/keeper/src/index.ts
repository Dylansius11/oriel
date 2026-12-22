// Oriel keeper and Autopilot bot. Dry run unless `--execute`; see README.md for the commands.
import { setTimeout as sleep } from "node:timers/promises";
import { Keypair, rpc } from "@stellar/stellar-sdk";
import { loadRuntimeConfig } from "./config.js";
import { type Context, runCycle } from "./cycle.js";
import { parseArgs } from "./decisions.js";

function log(line: Record<string, unknown>): void {
  console.log(JSON.stringify(line, (_, value) => (typeof value === "bigint" ? value.toString() : value)));
}

function keeperKeypair(secret: string | undefined): Keypair {
  if (!secret) throw new Error("--execute requires ORIEL_KEEPER_SECRET in the environment");
  try {
    return Keypair.fromSecret(secret);
  } catch {
    // The SDK message could quote the value, so it is replaced.
    throw new Error("ORIEL_KEEPER_SECRET is not a valid Stellar secret key");
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const cfg = loadRuntimeConfig();
  const keypair = args.execute ? keeperKeypair(cfg.keeperSecret) : undefined;
  if (args.execute && args.foreclose.size > 0 && (!cfg.liquidatorSecret || !cfg.demoMode)) {
    throw new Error("--execute with --foreclose requires ORIEL_LIQUIDATOR_SECRET and ORIEL_DEMO_MODE=1");
  }

  const stop = new AbortController();
  // `once`: a second Ctrl+C ends the process immediately.
  for (const name of ["SIGINT", "SIGTERM"] as const) process.once(name, () => stop.abort());

  const ctx: Context = {
    server: new rpc.Server(cfg.rpcUrl, { timeout: 15_000 }),
    cfg,
    args,
    keypair,
    helper: keypair?.publicKey() ?? cfg.manifest.roles.keeper,
    pending: new Map(),
    log,
    signal: stop.signal,
  };
  log({ action: "start", mode: args.execute ? "execute" : "dry_run", helper: ctx.helper, foreclose: [...args.foreclose] });

  // Passes never overlap: the interval starts when the previous pass has finished.
  while (!stop.signal.aborted) {
    try {
      await runCycle(ctx);
    } catch (err) {
      if (args.once) throw err;
      log({ action: "error", error: err instanceof Error ? err.message : String(err) });
    }
    if (args.once) break;
    await sleep(args.intervalMs, undefined, { signal: stop.signal }).catch(() => {});
  }
  log({ action: "stop", unresolved: [...ctx.pending.values()].map((entry) => entry.hash) });
}

main().catch((err) => {
  log({ level: "fatal", error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
