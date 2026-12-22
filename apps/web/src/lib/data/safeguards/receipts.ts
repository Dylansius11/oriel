import tier2Receipts from "../../../../../../deployments/testnet-tier2-receipts.json";
import { contractExplorerUrl, ledgerExplorerUrl, txExplorerUrl } from "../../explorer";
import { formatNav, formatUsdc } from "../../format";

export const TIER2_RECEIPTS = tier2Receipts;

export const TIER2_CAPTURED_AT = tier2Receipts.capturedAt;
export const TIER2_CAPTURED_DATE = tier2Receipts.capturedAt.slice(0, 10);

export interface RecordedTouchstoneRefusal {
  code: number;
  name: string;
  rawError: string;
  rulePlain: string;
  date: string;
  contractId: string;
  contractUrl: string;
  deployTx: string;
  deployTxUrl: string;
}

const touchstone = tier2Receipts.proofs.lb40TouchstoneGuard;

export const TOUCHSTONE_RECORDED = {
  capturedAt: tier2Receipts.capturedAt,
  capturedDate: TIER2_CAPTURED_DATE,
  contractId: touchstone.contractId,
  contractUrl: contractExplorerUrl(touchstone.contractId),
  deployTx: touchstone.deployTx,
  deployTxUrl: txExplorerUrl(touchstone.deployTx),
  acceptedQuote: {
    txHash: touchstone.ed25519SignedQuoteTx,
    txUrl: txExplorerUrl(touchstone.ed25519SignedQuoteTx),
    ledger: touchstone.ed25519SignedQuoteLedger,
    ledgerUrl: ledgerExplorerUrl(touchstone.ed25519SignedQuoteLedger),
    navPrice: BigInt(touchstone.guardedPrice.nav_price),
    navDisplay: `$${formatNav(BigInt(touchstone.guardedPrice.nav_price))}`,
    spotPrice: BigInt(touchstone.guardedPrice.spot_price),
    spotDisplay: `$${formatNav(BigInt(touchstone.guardedPrice.spot_price))}`,
    deviationBps: touchstone.guardedPrice.deviation_bps,
    poolDepthUsdc: BigInt(touchstone.guardedPrice.pool_depth_usdc),
    poolDepthDisplay: formatUsdc(BigInt(touchstone.guardedPrice.pool_depth_usdc), 0),
  },
  refusals: [
    {
      code: 600,
      name: "DepthTooThin",
      rawError: touchstone.thinPoolRefusal,
      rulePlain: "Pool liquidity is below the required depth floor, so its spot price is ignored.",
      date: TIER2_CAPTURED_DATE,
      contractId: touchstone.contractId,
      contractUrl: contractExplorerUrl(touchstone.contractId),
      deployTx: touchstone.deployTx,
      deployTxUrl: txExplorerUrl(touchstone.deployTx),
    },
    {
      code: 601,
      name: "OutsideNavBand",
      rawError: touchstone.outsideNavBandRefusal,
      rulePlain: "Market spot price sits too far from the issuer NAV to be accepted.",
      date: TIER2_CAPTURED_DATE,
      contractId: touchstone.contractId,
      contractUrl: contractExplorerUrl(touchstone.contractId),
      deployTx: touchstone.deployTx,
      deployTxUrl: txExplorerUrl(touchstone.deployTx),
    },
  ] as ReadonlyArray<RecordedTouchstoneRefusal>,
} as const;

const issuerGate = tier2Receipts.proofs.lb42IssuerGate;

export const CLAWBACK_RECORDED = {
  capturedDate: TIER2_CAPTURED_DATE,
  contractId: issuerGate.contractId,
  contractUrl: contractExplorerUrl(issuerGate.contractId),
  deployTx: issuerGate.deployTx,
  deployTxUrl: txExplorerUrl(issuerGate.deployTx),
  demoTokenSac: issuerGate.demoTokenSac,
  demoTokenUrl: contractExplorerUrl(issuerGate.demoTokenSac),
  delaySecs: issuerGate.delaySecs,
  earlyExecuteRefusal: issuerGate.earlyExecuteRefusal,
  emergencyExecuteTx: issuerGate.emergencyExecuteTx,
  emergencyExecuteUrl: txExplorerUrl(issuerGate.emergencyExecuteTx),
  committeeSignersCount: issuerGate.committeeSignersUsed.length,
  mlDsa44PublicKeyBytes: issuerGate.mlDsa44PublicKeyBytes,
  mlDsa44SignatureBytes: issuerGate.mlDsa44SignatureBytes,
} as const;

const routeProof = tier2Receipts.proofs.lb43OrielRoute;
const zenexProof = tier2Receipts.proofs.lb41ZenexStrategy;

export interface OtherProofRow {
  id: string;
  name: string;
  rule: string;
  recordedResult: string;
  capturedDate: string;
  contractId: string;
  contractUrl: string;
  links: ReadonlyArray<{ label: string; href: string }>;
  note?: string;
}

const sweptUsdcFormatted = formatUsdc(BigInt(routeProof.sweptUsdc), 2);
const zenexHedgeBps = zenexProof.bestEarnRanking[0]?.annual_bps ?? 850;
const safeBps = zenexProof.bestEarnRanking[1]?.annual_bps ?? 500;

export const OTHER_SAFEGUARD_PROOFS: ReadonlyArray<OtherProofRow> = [
  {
    id: "route-caps",
    name: "Oriel Route (spend caps)",
    rule: "Outgoing transfers only reach allowlisted payees up to a cumulative spend cap before expiry; overspending fails on-chain.",
    recordedResult: `Allowed payout confirmed at ledger ${routeProof.payAllowedLedger}; over-cap payout refused with CapExceeded #803.`,
    capturedDate: TIER2_CAPTURED_DATE,
    contractId: routeProof.contractId,
    contractUrl: contractExplorerUrl(routeProof.contractId),
    links: [
      { label: "Contract", href: contractExplorerUrl(routeProof.contractId) },
      { label: `Pay tx (L${routeProof.payAllowedLedger})`, href: txExplorerUrl(routeProof.payAllowedTx) },
    ],
  },
  {
    id: "route-sweep",
    name: "Oriel Route (inflow sweep)",
    rule: "Anyone can trigger a permissionless sweep that routes the configured share of new USDC inflows directly into loan repayment.",
    recordedResult: `Permissionless caller swept ${sweptUsdcFormatted} into Loan #${routeProof.tempLoanId} at ledger ${routeProof.sweepRepayLedger}.`,
    capturedDate: TIER2_CAPTURED_DATE,
    contractId: routeProof.contractId,
    contractUrl: contractExplorerUrl(routeProof.contractId),
    links: [
      { label: `Sweep tx (L${routeProof.sweepRepayLedger})`, href: txExplorerUrl(routeProof.sweepRepayTx) },
      { label: "Auto-repay setup", href: txExplorerUrl(routeProof.setAutoRepayTx) },
    ],
  },
  {
    id: "zenex-strategy",
    name: "Zenex Strategy (carry bounds)",
    rule: "Allowlisted carry strategy enforces per-strategy and total account caps while preserving the account's protected USDC floor.",
    recordedResult: `Deposit and withdrawal confirmed on testnet; ranked ${(zenexHedgeBps / 100).toFixed(2)}% Hedge vs ${(safeBps / 100).toFixed(2)}% Safe (simulated rates).`,
    capturedDate: TIER2_CAPTURED_DATE,
    contractId: zenexProof.contractId,
    contractUrl: contractExplorerUrl(zenexProof.contractId),
    links: [
      { label: "Contract", href: contractExplorerUrl(zenexProof.contractId) },
      { label: "Deposit tx", href: txExplorerUrl(zenexProof.depositTx) },
      { label: "Withdraw tx", href: txExplorerUrl(zenexProof.withdrawTx) },
    ],
    note: "Strategy yield figures are simulated testnet inputs; cap enforcement is real.",
  },
];
