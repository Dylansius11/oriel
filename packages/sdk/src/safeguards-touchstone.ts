import { xdr } from "@stellar/stellar-sdk";
import { z } from "zod";
import receipts from "../../../deployments/testnet-tier2-receipts.json" with { type: "json" };
import { createTestnetReader } from "./testnet.js";
import { defaultServer, manifest } from "./transaction-build.js";
import { addressArg, i128Arg, nameRefusal, readInstanceField, readLedgerTime, u64Arg, type SafeguardsReadServer } from "./safeguards-rpc.js";

const guard = receipts.contracts["touchstone-guard"];
const initSchema = z.object({ nav_feed: z.string(), quote_signer: z.instanceof(Uint8Array).refine((bytes) => bytes.length === 32) });
const profileSchema = z.object({ asset: z.string(), min_depth_usdc: z.bigint(), max_band_bps: z.number().int() }).nullable();
const quoteSchema = z.object({ nav_price: z.bigint(), spot_price: z.bigint(), deviation_bps: z.number().int() });
const receiptsPools = z.array(z.object({ id: z.string().regex(/^[A-Za-z0-9_]{1,32}$/), label: z.enum(["deep", "thin"]) })).length(2)
  .refine((pools) => pools[0].id !== pools[1].id && pools[0].label !== pools[1].label);

export type TouchstonePool = z.infer<typeof receiptsPools>[number];
export type TouchstoneStatus = { enabled: false; reason: string } | {
  enabled: true;
  navPrice: string;
  pools: (TouchstonePool & { minDepthUsdc: string; maxBandBps: number })[];
};
export type TouchstoneInput = { poolId: string; spotPrice: string; depthUsdc: string };
export type TouchstoneResult =
  | { kind: "accepted"; navPrice: string; spotPrice: string; deviationBps: number; ledger: number }
  | { kind: "refused"; code: number; name: string; ledger: number }
  | { kind: "rate-limited"; retryAfterSeconds: number }
  | { kind: "disabled" | "failed"; message: string };

type Quote = { poolId: string; spotPrice: bigint; depthUsdc: bigint; quoteTime: bigint };

export function readTouchstonePools(proof: unknown = receipts.proofs.lb40TouchstoneGuard): TouchstonePool[] | null {
  const parsed = z.object({ pools: receiptsPools }).safeParse(proof);
  return parsed.success ? parsed.data.pools : null;
}

/** Read and simulate the checked-in Testnet guard. No method signs or submits a transaction. */
export function createTouchstoneReader(server: SafeguardsReadServer = defaultServer) {
  const read = createTestnetReader(manifest, server);
  return {
    getConfig: () => readInstanceField(server, guard, "Init", (value) => initSchema.parse(value)),
    getProfile: (id: string) => read(guard, "pool_profile", [xdr.ScVal.scvSymbol(id)], profileSchema, (profile) => profile),
    getNav: (feed: string, asset: string) => read(feed, "get_nav", [addressArg(asset)], z.object({ price: z.bigint() }), ({ price }) => price),
    getLedgerTime: () => readLedgerTime(server),
    buildQuoteMessage: ({ poolId, spotPrice, depthUsdc, quoteTime }: Quote, asset: string) => read(guard, "build_quote_message", [
      xdr.ScVal.scvSymbol(poolId), addressArg(asset), i128Arg(spotPrice), i128Arg(depthUsdc), u64Arg(quoteTime),
    ], z.instanceof(Uint8Array), (data) => data),
    async simulateQuote({ poolId, spotPrice, depthUsdc, quoteTime }: Quote, signer: Uint8Array, signature: Uint8Array) {
      let ledger: number | undefined;
      const simulate = createTestnetReader(manifest, {
        async simulateTransaction(tx) {
          const response = await server.simulateTransaction(tx);
          ledger = response.latestLedger;
          return response;
        },
      });
      const result = await simulate(guard, "check_signed_quote", [
        xdr.ScVal.scvSymbol(poolId), i128Arg(spotPrice), i128Arg(depthUsdc), u64Arg(quoteTime),
        xdr.ScVal.scvBytes(signer), xdr.ScVal.scvBytes(signature),
      ], quoteSchema, (data) => data);
      return { result: nameRefusal(result), ledger };
    },
  };
}
