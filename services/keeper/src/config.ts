import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Networks } from "@stellar/stellar-sdk";

export interface DeploymentManifest {
  schemaVersion: string;
  network: string;
  networkPassphrase: string;
  protocol: number;
  rpcUrl: string;
  horizonUrl: string;
  gitCommit: string;
  bindingRevision: string;
  deployedAt: string;
  deploymentLedger: number;
  contracts: {
    "nav-feed": { contractId: string; wasmHash: string; deployedLedger: number };
    "oriel-factory": { contractId: string; wasmHash: string; deployedLedger: number };
    "oriel-market": { contractId: string; wasmHash: string; deployedLedger: number };
    "safe-strategy": { contractId: string; wasmHash: string; deployedLedger: number };
  };
  accountTemplate: {
    wasmHash: string;
    factoryContractId: string;
  };
  assets: {
    fundShare: { contractId: string; code: string; issuer: string; simulated: boolean; kind: string };
    usdc: { contractId: string; code: string; issuer: string; simulated: boolean; kind: string };
    lookalike: { contractId: string; code: string; issuer: string; simulated: boolean; kind: string };
  };
  roles: {
    deployer: string;
    admin: string;
    issuer: string;
    navPublisher: string;
    lp: string;
    liquidator: string;
    keeper: string;
    alice: string;
    lookalikeIssuer: string;
  };
}

export interface RuntimeConfig {
  manifest: DeploymentManifest;
  rpcUrl: string;
  horizonUrl: string;
  networkPassphrase: string;
  demoMode: boolean;
  issuerSecret?: string;
  liquidatorSecret?: string;
  keeperSecret?: string;
}

const DEFAULT_MANIFEST_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../deployments/testnet-owner-call.json"
);

export function loadManifest(manifestPath = DEFAULT_MANIFEST_PATH): DeploymentManifest {
  const raw = fs.readFileSync(manifestPath, "utf8");
  const clean = raw.replace(/^\uFEFF/, "");
  const parsed = JSON.parse(clean) as DeploymentManifest;

  if (parsed.network !== "testnet") {
    throw new Error(`Refusing non-testnet manifest: network=${parsed.network}`);
  }
  if (parsed.networkPassphrase !== Networks.TESTNET) {
    throw new Error(`Manifest passphrase mismatch: ${parsed.networkPassphrase}`);
  }
  if (parsed.protocol !== 30) {
    throw new Error(`Expected protocol 30, got ${parsed.protocol}`);
  }
  if (!parsed.contracts?.["oriel-market"]?.contractId || !parsed.contracts?.["nav-feed"]?.contractId) {
    throw new Error("Manifest missing required contract IDs");
  }
  return parsed;
}

const TIER2_RECEIPTS_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../deployments/testnet-tier2-receipts.json"
);

/** The two strategies the router knows. Zenex was deployed after v0.3, so it lives in the Tier 2 receipts. */
export function loadStrategies(manifest: DeploymentManifest): { name: "safe" | "zenex"; address: string }[] {
  const raw = fs.readFileSync(TIER2_RECEIPTS_PATH, "utf8").replace(/^\uFEFF/, "");
  const receipts = JSON.parse(raw) as { contracts?: Record<string, string> };
  const zenex = receipts.contracts?.["zenex-strategy"];
  const safe = manifest.contracts["safe-strategy"]?.contractId;
  if (!safe || !zenex) throw new Error("Manifest missing strategy contract IDs");
  return [
    { name: "safe", address: safe },
    { name: "zenex", address: zenex },
  ];
}

export function loadRuntimeConfig(
  env: NodeJS.ProcessEnv = process.env,
  manifestPath = DEFAULT_MANIFEST_PATH
): RuntimeConfig {
  const manifest = loadManifest(manifestPath);
  const envNet = env.ORIEL_NETWORK ?? "testnet";
  if (envNet !== "testnet") {
    throw new Error(`ORIEL_NETWORK must be 'testnet', got '${envNet}'`);
  }

  return {
    manifest,
    rpcUrl: env.ORIEL_RPC_URL || manifest.rpcUrl,
    horizonUrl: env.ORIEL_HORIZON_URL || manifest.horizonUrl,
    networkPassphrase: Networks.TESTNET,
    demoMode: env.ORIEL_DEMO_MODE === "1",
    issuerSecret: env.ORIEL_ISSUER_SECRET || undefined,
    liquidatorSecret: env.ORIEL_LIQUIDATOR_SECRET || undefined,
    keeperSecret: env.ORIEL_KEEPER_SECRET || undefined,
  };
}

export const ERROR_CATALOG: Record<number, string> = {
  100: "LienActive",
  101: "AccountLocked",
  102: "ApprovalDisabled",
  103: "NotMarket",
  104: "LienExceedsBalance",
  105: "UnknownDelegate",
  106: "NoDelegates",
  107: "InvalidLien",
  108: "InvalidAmount",
  109: "RescueNotAllowed",
  110: "HelperScopeViolation",
  111: "StrategyNotAllowed",
  112: "CapExceeded",
  113: "GuardianRefused",
  114: "QueueNotReady",
  115: "ProtectedBalance",
  116: "UnsupportedContext",
  117: "CollateralFrozen",
  118: "InvalidAccountConfig",
  200: "InvalidOwner",
  201: "MarketNotBound",
  202: "AlreadyBound",
  203: "NotAdmin",
  204: "InvalidMarket",
  300: "UnknownIssuer",
  301: "AssetDisabled",
  302: "NavStale",
  303: "OverMaxLtv",
  304: "PoolCashLow",
  305: "NotForeclosable",
  306: "LiquidatorNotAllowed",
  307: "CollateralFrozen",
  308: "NotOrielAccount",
  309: "LoanNotFound",
  310: "InvalidAmount",
  311: "LoanAlreadyOpen",
  312: "LoanClosed",
  313: "NotAdmin",
  314: "InvalidConfig",
  315: "ArithmeticLimit",
  316: "LpSharesLow",
  317: "RescueNotAllowed",
  318: "StrategyNotAllowed",
  319: "PoolInsolvent",
  320: "TooFewShares",
  321: "PayoffChanged",
  400: "NotPublisher",
  401: "StepTooLarge",
  402: "NavMissing",
  403: "InvalidNav",
  404: "NotAdmin",
  405: "InvalidConfig",
  500: "StrategyNotAllowed",
  501: "CapExceeded",
  502: "InvalidAmount",
  503: "StrategyLiquidityLow",
  504: "InvalidConfig",
  600: "DepthTooThin",
  601: "OutsideNavBand",
  602: "NavStale",
  603: "SignatureInvalid",
  701: "DelayNotElapsed",
  801: "PayeeNotAllowed",
  802: "PayeeExpired",
  803: "CapExceeded",
  900: "LiquidatorNotAllowed",
  905: "CommitmentMismatch",
};

export function decodeContractError(message: string): { code?: number; name?: string } {
  const m = /Error\(Contract,\s*#(\d+)\)/.exec(message);
  if (!m) return {};
  const code = Number(m[1]);
  return { code, name: ERROR_CATALOG[code] ?? `ContractError#${code}` };
}
