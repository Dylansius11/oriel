import lienCapture from "../../../../../deployments/owner-call-lien-active-simulation.json";
import v03Manifest from "../../../../../deployments/testnet-owner-call.json";
import v03Receipts from "../../../../../deployments/testnet-owner-call-receipts.json";

export const V03_MANIFEST = v03Manifest;
export const V03_RECEIPTS = v03Receipts;
export const V03_LIEN_CAPTURE = lienCapture;

export const V03_FOUNDER = {
  owner: v03Receipts.founderSetup.owner,
  account: v03Receipts.founderSetup.account,
  orshBalance: BigInt(v03Receipts.founderSetup.orshBalance),
  authTx: v03Receipts.founderSetup.authTx,
  deployTx: v03Receipts.founderSetup.deployTx,
  mintTx: v03Receipts.founderSetup.mintTx,
} as const;

export const V03_OPEN_LOANS = {
  alice: {
    loanId: String(v03Receipts.openLoans.loan2Alice.loanId),
    owner: v03Receipts.openLoans.loan2Alice.owner,
    account: v03Receipts.openLoans.loan2Alice.account,
    txHash: v03Receipts.openLoans.loan2Alice.txHash,
    ledger: v03Receipts.openLoans.loan2Alice.ledger,
    pledged: BigInt(v03Receipts.openLoans.loan2Alice.pledged),
    draw: BigInt(v03Receipts.openLoans.loan2Alice.draw),
    purpose: v03Receipts.openLoans.loan2Alice.purpose,
  },
  bob: {
    loanId: String(v03Receipts.openLoans.loan3Bob.loanId),
    owner: v03Receipts.openLoans.loan3Bob.owner,
    account: v03Receipts.openLoans.loan3Bob.account,
    txHash: v03Receipts.openLoans.loan3Bob.txHash,
    ledger: v03Receipts.openLoans.loan3Bob.ledger,
    pledged: BigInt(v03Receipts.openLoans.loan3Bob.pledged),
    draw: BigInt(v03Receipts.openLoans.loan3Bob.draw),
    purpose: v03Receipts.openLoans.loan3Bob.purpose,
  },
} as const;

/** Resolve the known live v0.3 loan ID for a given Stellar owner G-address, or null if none yet. */
export function resolveKnownV03LoanId(owner: string | null | undefined): string | null {
  if (!owner) return null;
  if (owner === V03_OPEN_LOANS.alice.owner) return V03_OPEN_LOANS.alice.loanId;
  if (owner === V03_OPEN_LOANS.bob.owner) return V03_OPEN_LOANS.bob.loanId;
  return null;
}

export const V03_LATEST_LEDGER = Math.max(
  v03Manifest.deploymentLedger,
  ...v03Receipts.beats.map((b) => b.ledger ?? 0),
  v03Receipts.openLoans.loan3Bob.ledger,
);
