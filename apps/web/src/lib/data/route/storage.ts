const STORAGE_PREFIX = "oriel_route_payees_v1:";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isValidStellarAddress(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length === 56 &&
    (trimmed.startsWith("G") || trimmed.startsWith("C")) &&
    /^[A-Z2-7]{56}$/.test(trimmed)
  );
}

function defaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function keyForRoute(routeAddress: string): string {
  return `${STORAGE_PREFIX}${routeAddress.trim()}`;
}

/**
 * Loads remembered payee addresses for a specific Route contract address.
 * Stores addresses only; all limits, spent totals, and expiries come from chain.
 */
export function loadRememberedPayees(
  routeAddress: string | null | undefined,
  storage: StorageLike | null = defaultStorage(),
): string[] {
  if (!routeAddress || !storage) return [];
  try {
    const raw = storage.getItem(keyForRoute(routeAddress));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const unique = new Set<string>();
    for (const item of parsed) {
      if (typeof item === "string" && isValidStellarAddress(item)) {
        unique.add(item.trim());
      }
    }
    return Array.from(unique);
  } catch {
    return [];
  }
}

/**
 * Persists a newly added payee address for a Route contract (addresses only).
 */
export function rememberPayeeAddress(
  routeAddress: string | null | undefined,
  payeeAddress: string,
  storage: StorageLike | null = defaultStorage(),
): string[] {
  if (!routeAddress || !isValidStellarAddress(payeeAddress)) {
    return loadRememberedPayees(routeAddress, storage);
  }
  const existing = loadRememberedPayees(routeAddress, storage);
  const next = Array.from(new Set([...existing, payeeAddress.trim()]));
  if (storage) {
    try {
      storage.setItem(keyForRoute(routeAddress), JSON.stringify(next));
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }
  return next;
}

/**
 * Removes a payee address from the local address list after on-chain removal.
 */
export function forgetPayeeAddress(
  routeAddress: string | null | undefined,
  payeeAddress: string,
  storage: StorageLike | null = defaultStorage(),
): string[] {
  if (!routeAddress) return [];
  const existing = loadRememberedPayees(routeAddress, storage);
  const next = existing.filter((addr) => addr !== payeeAddress.trim());
  if (storage) {
    try {
      storage.setItem(keyForRoute(routeAddress), JSON.stringify(next));
    } catch {
      // Ignore storage restrictions
    }
  }
  return next;
}

/**
 * Combines locally remembered payee addresses, event-discovered addresses, owner wallet,
 * and test payees so getPayeeRules queries every candidate address on-chain.
 */
export function collectCandidatePayees(params: {
  remembered: ReadonlyArray<string>;
  fromEvents?: ReadonlyArray<string>;
  owner?: string | null;
  testPayees?: ReadonlyArray<{ address: string }>;
}): string[] {
  const unique = new Set<string>();
  const add = (addr: string | null | undefined) => {
    if (addr && isValidStellarAddress(addr)) unique.add(addr.trim());
  };
  for (const addr of params.remembered) add(addr);
  for (const addr of params.fromEvents ?? []) add(addr);
  add(params.owner);
  for (const tp of params.testPayees ?? []) add(tp.address);
  return Array.from(unique);
}
