import { z } from "zod";
import receipts from "../../../deployments/testnet-tier2-receipts.json" with { type: "json" };
import { defaultServer, manifest } from "./transaction-build.js";
import { createTestnetReader, loanIdArg } from "./testnet.js";
import { nameRefusal, readFailure, readLedgerTime, readSequential, testnetSource, u64Arg, type SafeguardsReadServer, type SafeguardsResult } from "./safeguards-rpc.js";
import type { Result } from "./domain.js";

type ClockServer = Pick<SafeguardsReadServer, "simulateTransaction" | "getLatestLedger">;
export type TimedStatus = "waiting" | "ready" | "executed" | "cancelled";
export const ledgerSeconds = z.bigint().min(0n).max(BigInt(Number.MAX_SAFE_INTEGER)).transform(Number);
const actionKind = z.enum(["Freeze", "Unfreeze", "Clawback"]);
const configSchema = z.object({ delay_secs: ledgerSeconds, token: z.string() });
const actionSchema = z.object({
  id: z.bigint().positive(), kind: z.tuple([actionKind]), target: z.string(), amount: z.bigint(), reason: z.string(),
  proposed_at: ledgerSeconds, execute_after: ledgerSeconds,
  status: z.tuple([z.enum(["Pending", "Executed", "EmergencyExecuted", "Cancelled"])]),
}).nullable();

export interface ClockAction {
  id: string;
  kind: z.infer<typeof actionKind>;
  target: string;
  amount: bigint;
  reason: string;
  proposedAt: number;
  executeAfter: number;
  status: TimedStatus;
}

export interface ClawbackClock {
  delaySeconds: number;
  tokenAddress: string;
  actions: ClockAction[];
}

export function timedStatus(status: "Pending" | "Executed" | "EmergencyExecuted" | "Cancelled", now: number, executeAfter: number): TimedStatus {
  if (status === "Cancelled") return "cancelled";
  if (status !== "Pending") return "executed";
  return now < executeAfter ? "waiting" : "ready";
}

export async function getClawbackClock({ server = defaultServer }: { server?: ClockServer } = {}): Promise<SafeguardsResult<ClawbackClock>> {
  const read = createTestnetReader(manifest, server);
  const gate = receipts.contracts["issuer-gate"];
  const [config, actions] = await Promise.all([
    read(gate, "config", [], configSchema, (value) => value),
    readSequential((id) => read(gate, "get_action", [u64Arg(id)], actionSchema, (value) => value)),
  ]);
  if (config.kind !== "success") return nameRefusal(config);
  if (actions.kind !== "success") return nameRefusal(actions);
  const now = await readLedgerTime(server);
  if (now.kind !== "success") return now;
  return { ...testnetSource, kind: "success", value: {
    delaySeconds: config.value.delay_secs, tokenAddress: config.value.token,
    actions: actions.value.map(({ id, item }) => ({
      id, kind: item.kind[0], target: item.target, amount: item.amount, reason: item.reason,
      proposedAt: item.proposed_at, executeAfter: item.execute_after, status: timedStatus(item.status[0], now.value, item.execute_after),
    })),
  } };
}

/** Simulate the real call without signing or submitting an envelope. */
export async function simulateClawbackExecute(id: string | bigint, { server = defaultServer }: { server?: Pick<ClockServer, "simulateTransaction"> } = {}): Promise<SafeguardsResult<{ ledger: number }>> {
  const actionId = loanIdArg(id);
  if (actionId === null) return readFailure("invalid-input", "Expected a positive u64 action ID.");
  const read = createTestnetReader(manifest, server);
  const result: Result<{ ledger: number }, "testnet"> = await read(
    receipts.contracts["issuer-gate"], "execute_action", [u64Arg(actionId)], z.null(), (_, ledger) => ({ ledger }),
  );
  return nameRefusal(result);
}
