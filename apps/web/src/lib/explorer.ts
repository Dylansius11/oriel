const EXPLORER_BASE = "https://stellar.expert/explorer/testnet";

export function txExplorerUrl(hash: string): string {
  return `${EXPLORER_BASE}/tx/${hash}`;
}

export function contractExplorerUrl(contractId: string): string {
  return `${EXPLORER_BASE}/contract/${contractId}`;
}

export function accountExplorerUrl(address: string): string {
  return `${EXPLORER_BASE}/account/${address}`;
}

export function ledgerExplorerUrl(ledger: number): string {
  return `${EXPLORER_BASE}/ledger/${ledger}`;
}
