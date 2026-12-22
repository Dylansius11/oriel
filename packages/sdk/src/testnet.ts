import {
  Account,
  Address,
  Contract,
  nativeToScVal,
  rpc,
  scValToNative,
  StrKey,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import { z } from "zod";
import { deriveOrielAddress } from "./address.js";
import type { Health, Loan, OrielSdk, Result } from "./domain.js";
import type { DeploymentManifest } from "./manifest.js";
import { decodeRefusal, decodeSimulationRefusal } from "./refusals.js";
import { decodeSacBalance, sacBalanceKey } from "./sac-balances.js";

const source = "testnet" as const;
const provenance = { mode: source, source } as const;
const u32 = z.number().int().min(0).max(0xffff_ffff);
const navReading = z.object({ price: z.bigint(), timestamp: z.bigint(), age: z.bigint() });

// These are the native shapes of the read-only results in the generated v0.1 bindings.
const loanView = z.object({
  account: z.string().refine(StrKey.isValidContract),
  asset: z.string().refine(StrKey.isValidContract),
  pledged: z.bigint(),
  close_reason: z.tuple([z.enum(["None", "Repaid", "Foreclosed", "ForeclosedBadDebt"])]),
});
const healthView = z.object({
  debt: z.bigint(),
  pledged: z.bigint(),
  effective: z.bigint(),
  ltv_bps: u32,
  liquidation_nav: z.bigint(),
  nav: z.union([z.tuple([z.literal("None")]), z.tuple([z.literal("Some"), navReading])]),
  pause_reason: u32.nullish(),
  state: z.tuple([z.enum(["Open", "AtRisk", "Foreclosable", "Paused", "Closed"])]),
});
const poolView = z.object({
  cash: z.bigint(),
  available_cash: z.bigint(),
  borrows: z.bigint(),
  reserves: z.bigint(),
  lp_supply: z.bigint(),
  utilization_bps: u32,
  rate_bps: u32,
});
const lpPoolView = poolView.pick({ lp_supply: true }).extend({ lp_assets: z.bigint() });
const lienView = z.object({ loan_id: z.bigint().positive(), pledged: z.bigint() }).nullish();
const autopilotView = z.object({
  enabled: z.boolean(),
  helper: z.string(),
  warning_bps: u32,
  buffer: z.bigint(),
  per_call: z.bigint(),
  daily_cap: z.bigint(),
  day_spent: z.bigint(),
}).nullish();

const market = "oriel-market";
const factory = "oriel-factory";
const feed = "nav-feed";
const validHolder = (address: string) => StrKey.isValidEd25519PublicKey(address) || StrKey.isValidContract(address);

export function loanIdArg(id: string | bigint): bigint | null {
  if (typeof id === "string" && !/^[1-9]\d{0,19}$/.test(id)) return null;
  const value = BigInt(id);
  return value > 0n && value < (1n << 64n) ? value : null;
}

function readFailure(reason: "invalid-input" | "rpc-unavailable" | "simulation-failed", message: string) {
  return { ...provenance, kind: "failed", stage: "read", reason, message } as const;
}

type SimulationServer = Pick<rpc.Server, "simulateTransaction">;
type ReadServer = SimulationServer & Partial<Pick<rpc.Server, "getLedgerEntries">>;

export interface TestnetClientOptions {
  mode: "testnet";
  /** Override the checked-in testnet deployment manifest. */
  manifest?: unknown;
  /** Inject an RPC transport for tests or an alternate public testnet endpoint. */
  server?: ReadServer;
}

export function createTestnetReader(manifest: DeploymentManifest, server: SimulationServer) {
  async function read<T, V>(
    target: string,
    method: string,
    args: xdr.ScVal[],
    schema: z.ZodType<T>,
    project: (data: T, ledger: number) => V,
  ): Promise<Result<V, "testnet">> {
    const contract = new Contract(target);
    // A view needs a source in the envelope, but does not require sequence lookup or a signature.
    const tx = new TransactionBuilder(new Account(manifest.roles.deployer, "0"), {
      fee: "100",
      networkPassphrase: manifest.networkPassphrase,
    }).addOperation(contract.call(method, ...args)).setTimeout(30).build();

    let simulation: rpc.Api.SimulateTransactionResponse;
    try {
      simulation = await server.simulateTransaction(tx);
    } catch {
      return readFailure("rpc-unavailable", "Testnet RPC did not return a simulation response.");
    }
    if (rpc.Api.isSimulationError(simulation)) {
      const refusal = decodeSimulationRefusal(simulation);
      return refusal
        ? { ...provenance, kind: "refused", reason: refusal, errorNumber: refusal.code, stage: "simulate" }
        : { ...provenance, kind: "failed", reason: "simulation-failed", stage: "simulate", message: "The Testnet contract view failed." };
    }
    if (rpc.Api.isSimulationRestore(simulation) || !simulation.result) {
      return readFailure("simulation-failed", "The contract view needs ledger restoration or returned no result.");
    }

    try {
      const result = schema.parse(scValToNative(simulation.result.retval));
      return { ...provenance, kind: "success", value: project(result, simulation.latestLedger) };
    } catch {
      return readFailure("simulation-failed", `Unexpected response from ${target}.${method}.`);
    }
  }
  return read;
}

/** Exact pool view fields used for LP quotes, less than one raw unit below the internal NAV. */
export function readLpPool(manifest: DeploymentManifest, server: SimulationServer) {
  return createTestnetReader(manifest, server)(manifest.contracts[market].contractId, "pool_state", [], lpPoolView,
    ({ lp_assets, lp_supply }, ledger) => ({ assets: lp_assets, supply: lp_supply, ledger }));
}

export function createTestnetClient(
  manifest: DeploymentManifest,
  server: ReadServer = new rpc.Server(manifest.rpcUrl, { timeout: 15_000 }),
): OrielSdk<"testnet"> {
  const read = createTestnetReader(manifest, server);
  const marketId = manifest.contracts[market].contractId;
  const factoryId = manifest.contracts[factory].contractId;

  const addressArg = (value: string) => [new Address(value).toScVal()];
  const accountRegistration = (account: string) =>
    read(factoryId, "is_oriel_account", addressArg(account), z.boolean(), (deployed, asOfLedger) => ({
      source, address: account, deployed, asOfLedger,
    }));

  async function accountView<T, V>(
    account: string, method: string, args: xdr.ScVal[], schema: z.ZodType<T>, project: (data: T) => V,
  ): Promise<Result<V | null, "testnet">> {
    if (!StrKey.isValidContract(account)) return readFailure("invalid-input", "Expected a Stellar C-address account.");
    const registered = await accountRegistration(account);
    if (registered.kind !== "success") return registered;
    if (!registered.value.deployed) return { ...provenance, kind: "success", value: null };
    return read(account, method, args, schema, project);
  }

  async function getLoan(id: string | bigint): Promise<Result<Loan<"testnet">, "testnet">> {
    const loanId = loanIdArg(id);
    if (loanId === null) return readFailure("invalid-input", "Expected a positive u64 loan ID.");
    return read(marketId, "get_loan", [nativeToScVal(loanId, { type: "u64" })], loanView, (loan, asOfLedger) => ({
      source,
      id: loanId.toString(),
      account: loan.account,
      asset: loan.asset,
      pledgedShares: loan.pledged,
      closeReason: loan.close_reason[0] === "None" ? null : loan.close_reason[0],
      asOfLedger,
    }));
  }

  async function getHealth(id: string | bigint): Promise<Result<Health<"testnet">, "testnet">> {
    const loanId = loanIdArg(id);
    if (loanId === null) return readFailure("invalid-input", "Expected a positive u64 loan ID.");
    return read(marketId, "health", [nativeToScVal(loanId, { type: "u64" })], healthView, (health, asOfLedger) => {
      const rawNav = health.nav[0] === "Some" ? health.nav[1] : undefined;
      return {
        source,
        pledgedShares: health.pledged,
        effectiveShares: health.effective,
        debt: health.debt,
        ltvBps: rawNav ? health.ltv_bps : null,
        status: health.state[0] === "Open" ? "Active" : health.state[0],
        nav: rawNav && { source, ...rawNav, stale: health.pause_reason === 302, asOfLedger },
        liquidationNav: health.liquidation_nav > 0n ? health.liquidation_nav : null,
        pauseReason: health.pause_reason == null ? null : decodeRefusal(health.pause_reason),
        asOfLedger,
      };
    });
  }

  return {
    mode: source,
    source,
    getOrielAddress: (owner) => deriveOrielAddress(owner, manifest),
    async getAccount(owner) {
      if (!StrKey.isValidEd25519PublicKey(owner)) return readFailure("invalid-input", "Expected a Stellar G-address owner.");
      return accountRegistration(deriveOrielAddress(owner, manifest));
    },
    async getBalances(holder) {
      if (!validHolder(holder)) return readFailure("invalid-input", "Expected a Stellar G-address or C-address holder.");
      const sharesKey = sacBalanceKey(manifest.assets.fundShare, holder);
      const usdcKey = sacBalanceKey(manifest.assets.usdc, holder);
      if (!server.getLedgerEntries) return readFailure("rpc-unavailable", "This Testnet RPC transport cannot read balances.");
      let snapshot: rpc.Api.GetLedgerEntriesResponse;
      try {
        snapshot = await server.getLedgerEntries(sharesKey, usdcKey);
      } catch {
        return readFailure("rpc-unavailable", "Testnet RPC did not return a balance snapshot.");
      }
      try {
        const entry = (key: xdr.LedgerKey) => snapshot.entries.find((item) => item.key.toXDR("base64") === key.toXDR("base64"))?.val;
        const shares = decodeSacBalance(entry(sharesKey));
        const usdc = decodeSacBalance(entry(usdcKey));
        return { ...provenance, kind: "success", value: {
          source, holder, shares: shares.amount, usdc: usdc.amount, sharesAuthorized: shares.authorized, asOfLedger: snapshot.latestLedger,
        } };
      } catch {
        return readFailure("simulation-failed", "Testnet RPC returned an unexpected balance entry.");
      }
    },
    getActiveLoan(account) {
      return accountView(account, "liens", addressArg(manifest.assets.fundShare.contractId), lienView,
        (lien) => lien ? { loanId: lien.loan_id.toString(), pledged: lien.pledged } : null);
    },
    getAutopilot(account) {
      return accountView(account, "autopilot_status", [], autopilotView, (policy) => policy ? {
        enabled: policy.enabled, helper: policy.helper, warningBps: policy.warning_bps, buffer: policy.buffer,
        perCall: policy.per_call, dailyCap: policy.daily_cap, daySpent: policy.day_spent,
      } : null);
    },
    async getLenderPosition(lp) {
      if (!validHolder(lp)) return readFailure("invalid-input", "Expected a Stellar G-address or C-address lender.");
      const balance = await read(marketId, "lp_balance", addressArg(lp), z.bigint().nonnegative(),
        (lpShares, asOfLedger) => ({ lpShares, asOfLedger, value: 0n }));
      if (balance.kind !== "success" || balance.value.lpShares === 0n) return balance;
      const pool = await readLpPool(manifest, server);
      if (pool.kind !== "success") return pool;
      const { assets, supply, ledger } = pool.value;
      if (supply < balance.value.lpShares) return readFailure("simulation-failed", "The pool position changed while it was being read.");
      return { ...provenance, kind: "success", value: {
        lpShares: balance.value.lpShares, value: assets * balance.value.lpShares / supply, asOfLedger: ledger,
      } };
    },
    getLoan,
    getHealth,
    async getPosition(id) {
      const [loan, health] = await Promise.all([getLoan(id), getHealth(id)]);
      if (loan.kind !== "success") return loan;
      if (health.kind !== "success") return health;
      const status = health.value.status === "Closed" ? loan.value.closeReason : health.value.status;
      if (!status || loan.value.pledgedShares !== health.value.pledgedShares
        || (health.value.status !== "Closed" && loan.value.closeReason !== null)) {
        return readFailure("simulation-failed", "The loan changed while it was being read.");
      }
      return { ...provenance, kind: "success", value: { ...loan.value, ...health.value, status } };
    },
    async getNav(asset = manifest.assets.fundShare.contractId) {
      const token = typeof asset === "string" ? asset : asset.token;
      if (!StrKey.isValidContract(token)) return readFailure("invalid-input", "Expected a Stellar C-address asset.");
      return read(manifest.contracts[feed].contractId, "get_nav", addressArg(token), navReading, (reading, asOfLedger) => ({
        source,
        ...reading,
        stale: token === manifest.assetConfig.token ? reading.age > BigInt(manifest.assetConfig.max_age_secs) : undefined,
        asOfLedger,
      }));
    },
    async poolState() {
      return read(marketId, "pool_state", [], poolView, (pool, asOfLedger) => ({
        source,
        cash: pool.cash,
        availableCash: pool.available_cash,
        borrows: pool.borrows,
        reserves: pool.reserves,
        lpShareSupply: pool.lp_supply,
        utilizationBps: pool.utilization_bps,
        aprBps: pool.rate_bps,
        asOfLedger,
      }));
    },
    decodeRefusal,
  };
}
