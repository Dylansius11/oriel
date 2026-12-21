import { Networks, StrKey } from "@stellar/stellar-sdk";
import { z } from "zod";
import ownerCallDeployment from "../../../deployments/testnet-owner-call.json" with { type: "json" };

const ownerAddress = z.string().refine(StrKey.isValidEd25519PublicKey, "Expected a Stellar G-address");
const contractAddress = z.string().refine(StrKey.isValidContract, "Expected a Stellar C-address");
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const ledger = z.number().int().positive();
const uint = z.number().int().nonnegative();
const basisPoints = uint.max(10_000);
const httpsUrl = z.url({ protocol: /^https$/ });

const deployedContract = z.object({
  contractId: contractAddress,
  wasmHash: digest,
  deployedLedger: ledger,
  deployerPublicKey: ownerAddress,
  deployTxHash: digest,
});
const asset = z.object({
  contractId: contractAddress,
  code: z.string().regex(/^[A-Za-z0-9]{1,12}$/),
  issuer: ownerAddress,
  decimals: z.literal(7),
  simulated: z.boolean(),
  kind: z.literal("sac"),
  flags: z.object({
    auth_required: z.boolean(),
    auth_revocable: z.boolean(),
    auth_clawback_enabled: z.boolean(),
  }).optional(),
  s6Decision: z.string().optional(),
});
const setupTx = z.object({ hash: digest, ledger });

const manifestSchema = z.object({
  schemaVersion: z.string().regex(/^1\.\d+\.\d+$/, "Expected schema major version 1"),
  network: z.literal("testnet"),
  networkPassphrase: z.literal(Networks.TESTNET),
  protocol: z.literal(30),
  rpcUrl: httpsUrl,
  horizonUrl: httpsUrl,
  gitCommit: z.string().regex(/^[a-f0-9]{40}$/),
  bindingRevision: z.string().min(1),
  deployedAt: z.iso.datetime(),
  deploymentLedger: ledger,
  contracts: z.object({
    "nav-feed": deployedContract,
    "oriel-factory": deployedContract,
    "oriel-market": deployedContract,
  }).catchall(deployedContract),
  accountTemplate: z.object({
    wasmHash: digest,
    localWasmSha256: digest,
    factoryContractId: contractAddress,
    uploadLedger: ledger.nullable(),
    uploadTxHash: digest.nullable(),
  }),
  assets: z.object({ fundShare: asset, usdc: asset, lookalike: asset }),
  roles: z.object({
    deployer: ownerAddress,
    admin: ownerAddress,
    issuer: ownerAddress,
    navPublisher: ownerAddress,
    lp: ownerAddress,
    liquidator: ownerAddress,
    keeper: ownerAddress,
    alice: ownerAddress,
    lookalikeIssuer: ownerAddress,
  }),
  setupTransactions: z.object({
    bindMarket: setupTx,
    setPublisher: setupTx,
    initialNav: setupTx.extend({ price: z.string().regex(/^[1-9]\d*$/) }),
    setAsset: setupTx,
    setLiquidator: setupTx,
  }),
  params: z.object({
    origination_bps: basisPoints,
    reserve_bps: basisPoints,
    base_bps: uint,
    slope1_bps: uint,
    kink_bps: basisPoints,
    slope2_bps: uint,
  }),
  assetConfig: z.object({
    token: contractAddress,
    issuer: ownerAddress,
    nav_feed: contractAddress,
    code: asset.shape.code,
    decimals: asset.shape.decimals,
    max_ltv_bps: basisPoints,
    warning_bps: basisPoints,
    liquidation_bps: basisPoints,
    discount_bps: basisPoints,
    foreclosure_fee_bps: basisPoints,
    max_age_secs: uint,
    enabled: z.boolean(),
  }),
});

export type DeploymentManifest = z.infer<typeof manifestSchema>;

/** With no override, select the live v0.3 owner_call deployment, not the G2 replay. */
export function loadManifest(input: unknown = ownerCallDeployment): DeploymentManifest {
  return manifestSchema.parse(input);
}
