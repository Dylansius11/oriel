import "server-only";

import { parseAmount7 } from "@oriel/sdk";
import type { DemoDisabled, DemoFailed, DemoMutationResult, DemoStatus } from "@oriel/sdk/demo";
import { StrKey } from "@stellar/stellar-sdk";
import { type DemoConfig, demoConfig, demoGate, operatorFailure } from "./config";
import { applyNav, closeLoan, fundHolder } from "./operations";

const mutationHttpStatus = { success: 200, refused: 422, disabled: 503, failed: 502 };

function json(body: object, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

function unavailable(gate: DemoDisabled) {
  return json({ enabled: false, reason: gate.reason } satisfies DemoStatus);
}

export function demoStatus(): Response {
  const gate = demoGate();
  if (gate) return unavailable(gate);
  const config = demoConfig();
  if ("kind" in config) return unavailable(config);
  return json({
    enabled: true,
    network: "testnet",
    actors: { issuer: config.issuer.publicKey(), keeper: config.keeper.publicKey() },
  } satisfies DemoStatus);
}

async function mutate<T>(
  request: Request,
  invalid: string,
  parse: (body: Record<string, unknown>) => T | null,
  perform: (config: DemoConfig, input: T) => Promise<DemoMutationResult<object>>,
): Promise<Response> {
  const gate = demoGate();
  if (gate) return json(gate, 503);
  const unauthorized = operatorFailure(request);
  if (unauthorized) return json(unauthorized, 401);

  let input: T | null = null;
  try {
    const body: unknown = await request.json();
    if (typeof body === "object" && body !== null && !Array.isArray(body)) {
      input = parse(body as Record<string, unknown>);
    }
  } catch {
    // Invalid JSON and out-of-range amounts are both invalid requests.
  }
  if (input === null) return json({ kind: "failed", message: invalid } satisfies DemoFailed, 400);
  const config = demoConfig();
  if ("kind" in config) return json(config, 503);

  try {
    const result = await perform(config, input);
    return json(result, mutationHttpStatus[result.kind]);
  } catch {
    // Do not surface SDK exceptions, transaction envelopes, or RPC payloads.
    return json({
      kind: "failed",
      message: "The demo transaction could not be confirmed. Check Demo Console state before retrying.",
    } satisfies DemoFailed, 502);
  }
}

export function demoNav(request: Request): Promise<Response> {
  return mutate(request, "Expected positive NAV with four decimal places and an optional boolean override.", ({ nav, override }) => {
    if (typeof nav !== "string" || !/^(?:0|[1-9]\d{0,31})\.\d{4}$/.test(nav)
      || (override !== undefined && typeof override !== "boolean")) return null;
    const price = parseAmount7(nav);
    return price > 0n ? { nav, override, price } : null;
  }, (config, { nav, override, price }) => applyNav(config, { nav, override }, price));
}

export function demoForeclose(request: Request): Promise<Response> {
  return mutate(request, "Expected a positive u64 loan ID as a decimal string.", ({ loanId }) => {
    if (typeof loanId !== "string" || !/^[1-9]\d{0,19}$/.test(loanId)) return null;
    const id = BigInt(loanId);
    return id < (1n << 64n) ? id : null;
  }, closeLoan);
}

export function demoFund(request: Request): Promise<Response> {
  return mutate(request, "Expected a Stellar G-address owner.", ({ owner }) => (
    typeof owner === "string" && StrKey.isValidEd25519PublicKey(owner) ? owner : null
  ), fundHolder);
}
