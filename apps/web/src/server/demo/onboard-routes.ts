import "server-only";

import { isIP } from "node:net";
import type { OnboardResult, OnboardStatus } from "@oriel/sdk/demo";
import { StrKey } from "@stellar/stellar-sdk";
import { onboardConfig, testnetDemoGate } from "./config";
import { onboardOwner, readOnboardStatus } from "./onboard";

const hourMs = 3_600_000;
const clientLimit = 10;
const globalLimit = 60;
const accepted: { at: number; client: string }[] = [];

function takeSlot(request: Request): number {
  const now = Date.now();
  while (accepted[0] && accepted[0].at <= now - hourMs) accepted.shift();
  // Use the edge's overwritten header on Vercel and the nearest proxy hop
  // elsewhere. Self-hosted proxies must overwrite or append the client IP.
  const header = process.env.VERCEL === "1" ? "x-vercel-forwarded-for" : "x-forwarded-for";
  const forwarded = request.headers.get(header);
  const ip = forwarded?.slice(forwarded.lastIndexOf(",") + 1).trim() ?? "";
  const client = isIP(ip) ? ip : "unknown";
  const matches = accepted.filter((entry) => entry.client === client);
  const globalUntil = accepted.length >= globalLimit ? accepted[0].at + hourMs : now;
  const clientUntil = matches.length >= clientLimit ? matches[0].at + hourMs : now;
  const waitMs = Math.max(globalUntil, clientUntil) - now;
  if (waitMs > 0) return Math.ceil(waitMs / 1000);
  accepted.push({ at: now, client });
  return 0;
}

function json(body: OnboardStatus | OnboardResult, status = 200) {
  const headers = new Headers({ "cache-control": "no-store" });
  if ("kind" in body && body.kind === "rate-limited") headers.set("retry-after", body.retryAfterSeconds.toString());
  return Response.json(body, { status, headers });
}

export async function onboardGet(request: Request): Promise<Response> {
  const gate = testnetDemoGate();
  if (gate) return json({ enabled: false, reason: gate.reason });
  const config = onboardConfig();
  if ("kind" in config) return json({ enabled: false, reason: config.reason });
  const owner = new URL(request.url).searchParams.get("owner");
  if (!owner || !StrKey.isValidEd25519PublicKey(owner)) return json({ enabled: false, reason: "Expected a Stellar G-address owner." }, 400);
  try {
    return json(await readOnboardStatus(config, owner));
  } catch {
    return json({ enabled: false, reason: "Testnet onboarding state is unavailable." }, 502);
  }
}

export async function onboardPost(request: Request): Promise<Response> {
  const gate = testnetDemoGate();
  if (gate) return json({ kind: "disabled", message: gate.reason }, 503);
  const config = onboardConfig();
  if ("kind" in config) return json({ kind: "disabled", message: config.reason }, 503);
  let owner: unknown;
  try {
    const body: unknown = await request.json();
    if (typeof body === "object" && body !== null && "owner" in body) owner = body.owner;
  } catch { /* Invalid JSON follows the same invalid owner path. */ }
  if (typeof owner !== "string" || !StrKey.isValidEd25519PublicKey(owner)) return json({ kind: "failed", message: "Expected a Stellar G-address owner." }, 400);

  const retryAfterSeconds = takeSlot(request);
  if (retryAfterSeconds > 0) return json({ kind: "rate-limited", retryAfterSeconds }, 429);
  try {
    const result = await onboardOwner(config, owner);
    return json(result, result.kind === "success" ? 200 : 502);
  } catch {
    return json({ kind: "failed", message: "Testnet onboarding could not be confirmed. Check onboarding status before retrying." }, 502);
  }
}
