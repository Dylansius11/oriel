import "server-only";

import { isIP } from "node:net";
import { formatAmount7, parseAmount7 } from "@oriel/sdk";
import { createTouchstoneReader, readTouchstonePools, type SafeguardsReadServer, type TouchstoneInput, type TouchstonePool, type TouchstoneResult, type TouchstoneStatus } from "@oriel/sdk/safeguards";
import { Keypair } from "@stellar/stellar-sdk";

const minuteMs = 60_000;
const clientLimit = 12;
const globalLimit = 60;
const maxAmount = 1_000_000_000_000_000_000n;

function clientAddress(request: Request) {
  // Match onboarding's trusted edge convention. Self-hosted proxies must sanitize this header.
  const header = process.env.VERCEL === "1" ? "x-vercel-forwarded-for" : "x-forwarded-for";
  const forwarded = request.headers.get(header);
  const address = forwarded?.slice(forwarded.lastIndexOf(",") + 1).trim() ?? "";
  return isIP(address) ? address : "unknown";
}

function reply(body: TouchstoneStatus | TouchstoneResult, status = 200, retryAfterSeconds?: number) {
  const headers = new Headers({ "cache-control": "no-store" });
  if (retryAfterSeconds) headers.set("retry-after", String(retryAfterSeconds));
  return Response.json(body, { status, headers });
}

function parseInput(body: unknown): { poolId: string; spotPrice: bigint; depthUsdc: bigint } | null {
  if (!body || typeof body !== "object") return null;
  const { poolId, spotPrice, depthUsdc } = body as Partial<TouchstoneInput>;
  if (typeof poolId !== "string" || typeof spotPrice !== "string" || typeof depthUsdc !== "string") return null;
  try {
    const spot = parseAmount7(spotPrice);
    const depth = parseAmount7(depthUsdc);
    if (spot <= 0n || spot > maxAmount || depth > maxAmount) return null;
    return { poolId, spotPrice: spot, depthUsdc: depth };
  } catch {
    return null;
  }
}

interface RouteOptions {
  server?: SafeguardsReadServer;
  pools?: () => TouchstonePool[] | null;
  network?: () => string | undefined;
  signerSecret?: () => string | undefined;
  now?: () => number;
}

export function createTouchstoneRoutes({
  server, pools: loadPools = readTouchstonePools, network = () => process.env.ORIEL_NETWORK,
  signerSecret = () => process.env.ORIEL_TOUCHSTONE_SIGNER_SECRET, now = Date.now,
}: RouteOptions = {}) {
  const reader = createTouchstoneReader(server);
  const slots: { at: number; address: string }[] = [];

  function takeSlot(request: Request): number {
    const at = now();
    while (slots[0] && slots[0].at <= at - minuteMs) slots.shift();
    const address = clientAddress(request);
    const sameClient = slots.filter((entry) => entry.address === address);
    const clientWait = sameClient.length >= clientLimit ? sameClient[0].at + minuteMs - at : 0;
    const globalWait = slots.length >= globalLimit ? slots[0].at + minuteMs - at : 0;
    const wait = Math.max(clientWait, globalWait);
    if (wait) return Math.ceil(wait / 1000);
    slots.push({ at, address });
    return 0;
  }

  function config(): { reason: string } | { pools: TouchstonePool[]; key: Keypair } {
    if (network() !== "testnet") return { reason: "Touchstone is available on Stellar Testnet only." };
    const pools = loadPools();
    const secret = signerSecret();
    if (!pools && !secret) return { reason: "Touchstone pool ids and the server quote signer are not configured." };
    if (!pools) return { reason: "Touchstone pool ids are missing or invalid in the Testnet receipts." };
    if (!secret) return { reason: "The Touchstone server quote signer is not configured." };
    try {
      return { pools, key: Keypair.fromSecret(secret) };
    } catch {
      return { reason: "The Touchstone server quote signer is invalid." };
    }
  }

  async function checkSigner(publicKey: Uint8Array) {
    const chain = await reader.getConfig();
    if (chain.kind !== "success") return { kind: "failed" as const, message: "Could not read the Touchstone Testnet configuration." };
    if (!chain.value.quote_signer.every((byte, index) => byte === publicKey[index])) {
      return { kind: "disabled" as const, message: "The server quote signer does not match the Testnet guard." };
    }
    return { kind: "ready" as const, navFeed: chain.value.nav_feed };
  }

  async function get(request: Request): Promise<Response> {
    const settings = config();
    if ("reason" in settings) return reply({ enabled: false, reason: settings.reason });
    const wait = takeSlot(request);
    if (wait) return reply({ enabled: false, reason: "Touchstone requests are temporarily rate limited." }, 429, wait);
    try {
      const signer = await checkSigner(settings.key.rawPublicKey());
      if (signer.kind !== "ready") return reply({ enabled: false, reason: signer.message }, signer.kind === "failed" ? 502 : 200);
      const profiles = await Promise.all(settings.pools.map(({ id }) => reader.getProfile(id)));
      const pools = [];
      let asset: string | undefined;
      for (const [index, profile] of profiles.entries()) {
        if (profile.kind !== "success") return reply({ enabled: false, reason: "Could not read the Touchstone pool profiles." }, 502);
        if (!profile.value) return reply({ enabled: false, reason: "A configured Touchstone pool is not registered on Testnet." });
        if (asset && asset !== profile.value.asset) return reply({ enabled: false, reason: "Configured Touchstone pools must track the same NAV asset." });
        asset = profile.value.asset;
        pools.push({ ...settings.pools[index], minDepthUsdc: formatAmount7(profile.value.min_depth_usdc), maxBandBps: profile.value.max_band_bps });
      }
      if (!asset) return reply({ enabled: false, reason: "No Touchstone pools are configured." });
      const nav = await reader.getNav(signer.navFeed, asset);
      if (nav.kind !== "success") return reply({ enabled: false, reason: "The current Testnet NAV is unavailable." }, 502);
      return reply({ enabled: true, navPrice: formatAmount7(nav.value), pools });
    } catch {
      return reply({ enabled: false, reason: "Touchstone Testnet status is unavailable." }, 502);
    }
  }

  async function post(request: Request): Promise<Response> {
    const settings = config();
    if ("reason" in settings) return reply({ kind: "disabled", message: settings.reason }, 503);
    const wait = takeSlot(request);
    if (wait) return reply({ kind: "rate-limited", retryAfterSeconds: wait }, 429, wait);
    try {
      let body: unknown;
      try { body = await request.json(); } catch { /* Use the standard invalid input response. */ }
      const input = parseInput(body);
      if (!input || !settings.pools.some(({ id }) => id === input.poolId)) {
        return reply({ kind: "failed", message: "Expected a configured pool id and decimal spot price and USDC depth (up to seven decimals)." }, 400);
      }
      const publicKey = settings.key.rawPublicKey();
      const signer = await checkSigner(publicKey);
      if (signer.kind !== "ready") return reply(signer, signer.kind === "disabled" ? 503 : 502);
      const profile = await reader.getProfile(input.poolId);
      if (profile.kind !== "success") return reply({ kind: "failed", message: "Could not read the Touchstone pool profile." }, 502);
      if (!profile.value) return reply({ kind: "disabled", message: "The configured Touchstone pool is not registered on Testnet." }, 503);
      const time = await reader.getLedgerTime();
      if (time.kind !== "success") return reply({ kind: "failed", message: "Could not read the Testnet ledger time." }, 502);
      const quote = { ...input, quoteTime: BigInt(time.value - 1) };
      const message = await reader.buildQuoteMessage(quote, profile.value.asset);
      if (message.kind !== "success") return reply({ kind: "failed", message: "Could not build the Testnet quote message." }, 502);
      const { result, ledger } = await reader.simulateQuote(quote, publicKey, settings.key.sign(message.value));
      if (ledger === undefined) return reply({ kind: "failed", message: "The Touchstone Testnet simulation did not report a ledger." }, 502);
      if (result.kind === "refused") return reply({ kind: "refused", code: result.errorNumber, name: result.reason.name, ledger });
      if (result.kind !== "success") return reply({ kind: "failed", message: "The Touchstone Testnet simulation failed." }, 502);
      return reply({ kind: "accepted", navPrice: formatAmount7(result.value.nav_price), spotPrice: formatAmount7(result.value.spot_price), deviationBps: result.value.deviation_bps, ledger });
    } catch {
      return reply({ kind: "failed", message: "Could not simulate the Touchstone quote on Testnet." }, 502);
    }
  }
  return { GET: get, POST: post };
}
