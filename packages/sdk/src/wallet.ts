import type { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit/sdk";
import { Networks, StrKey } from "@stellar/stellar-sdk";
import type { WalletSession } from "./domain.js";

export { deriveOrielAddress } from "./address.js";
export type { WalletSession } from "./domain.js";

const freighterId = "varial";
const storageKey = "oriel:last-wallet";

type WalletKit = typeof StellarWalletsKit;
let kitPromise: Promise<WalletKit> | undefined;

async function loadKit(): Promise<WalletKit> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("Oriel wallet actions require a browser");
  }
  // The kit reads browser globals at import time, so load it only after this guard.
  kitPromise ??= (async () => {
    const [{ StellarWalletsKit }, state, { FreighterModule }, { xBullModule }, { AlbedoModule }, { LobstrModule }] = await Promise.all([
      import("@creit.tech/stellar-wallets-kit/sdk"),
      import("@creit.tech/stellar-wallets-kit/state"),
      import("@creit.tech/stellar-wallets-kit/modules/freighter"),
      import("@creit.tech/stellar-wallets-kit/modules/xbull"),
      import("@creit.tech/stellar-wallets-kit/modules/albedo"),
      import("@creit.tech/stellar-wallets-kit/modules/lobstr"),
    ]);
    // The kit otherwise persists the active address and wallet history on each update.
    state.updateActiveSession();
    state.updatedSelectedModule();
    StellarWalletsKit.init({
      modules: [new FreighterModule(), new xBullModule(), new AlbedoModule(), new LobstrModule()],
    });
    return StellarWalletsKit;
  })();
  return kitPromise;
}

export type WalletStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface WalletInfo {
  id: string;
  name: string;
  icon: string;
  /** An installed extension was detected, not just a wallet reachable through a bridge. */
  installed: boolean;
  canSignAuthEntry: boolean;
}

export type NetworkGuardResult =
  | { kind: "ok"; networkPassphrase: Networks.TESTNET }
  | { kind: "mismatch"; expectedPassphrase: Networks.TESTNET; actualPassphrase: string }
  | { kind: "unavailable"; walletId: string }
  | { kind: "disconnected" };

export class UnsupportedByWallet extends Error {
  readonly code = "UnsupportedByWallet";

  constructor(readonly walletId: string) {
    super(`${walletId} cannot sign Soroban authorization entries`);
    this.name = "UnsupportedByWallet";
  }
}

export class WalletNetworkError extends Error {
  constructor(readonly result: Exclude<NetworkGuardResult, { kind: "ok" }>) {
    super(result.kind === "mismatch" ? "Switch the wallet to Stellar Testnet" : "The wallet's Testnet network could not be verified");
    this.name = "WalletNetworkError";
  }
}

export interface WalletAdapter {
  listWallets(): Promise<WalletInfo[]>;
  connect(id: string): Promise<WalletSession>;
  disconnect(): Promise<void>;
  reconnect(): Promise<WalletSession | null>;
  networkGuard(): Promise<NetworkGuardResult>;
  signTransaction(envelopeXdr: string, session?: WalletSession): Promise<string>;
  signAuthEntry(authEntryXdr: string, session?: WalletSession): Promise<string>;
}

/** The kit has one selected wallet per page; create one adapter for the wallet session. */
export function createWalletAdapter(options: { storage?: WalletStorage | null } = {}): WalletAdapter {
  let session: WalletSession | null = null;

  function storage(): WalletStorage | null {
    if (options.storage !== undefined) return options.storage;
    try {
      return typeof window === "undefined" ? null : window.localStorage;
    } catch {
      return null;
    }
  }

  async function currentNetwork(kit: WalletKit, walletId: string): Promise<string | null> {
    kit.setWallet(walletId);
    try {
      return (await kit.getNetwork()).networkPassphrase || null;
    } catch {
      // xBull, Albedo and Lobstr do not expose getNetwork in kit 2.8.0.
      return null;
    }
  }

  async function networkGuard(): Promise<NetworkGuardResult> {
    const active = session;
    if (!active) return { kind: "disconnected" };
    const passphrase = await currentNetwork(await loadKit(), active.walletId);
    if (active !== session) return { kind: "disconnected" };
    if (passphrase === Networks.TESTNET) return { kind: "ok", networkPassphrase: Networks.TESTNET };
    if (passphrase) return { kind: "mismatch", expectedPassphrase: Networks.TESTNET, actualPassphrase: passphrase };
    return { kind: "unavailable", walletId: active.walletId };
  }

  async function sign(payload: string, method: "transaction" | "auth-entry", expectedSession?: WalletSession) {
    const active = session;
    if (!active || (expectedSession && (expectedSession.walletId !== active.walletId || expectedSession.owner !== active.owner))) {
      throw new Error("Connect the wallet session before signing");
    }
    if (method === "auth-entry" && active.walletId !== freighterId) throw new UnsupportedByWallet(active.walletId);
    const kit = await loadKit();
    const guard = await networkGuard();
    // Some transaction-signing wallets do not implement getNetwork. Pass Testnet
    // explicitly; signOwnerCall verifies the returned signature against Testnet.
    if (guard.kind !== "ok" && (method === "auth-entry" || guard.kind !== "unavailable")) throw new WalletNetworkError(guard);
    if (active !== session) throw new Error("Wallet session changed before signing");
    kit.setWallet(active.walletId);
    const opts = { address: active.owner, networkPassphrase: Networks.TESTNET };
    // Delegate while this wallet is still selected. Return CAP-71 auth output as-is.
    const result = method === "auth-entry" ? await kit.signAuthEntry(payload, opts) : await kit.signTransaction(payload, opts);
    if (result.signerAddress && result.signerAddress !== active.owner) throw new Error("Wallet signed with a different account");
    return "signedAuthEntry" in result ? result.signedAuthEntry : result.signedTxXdr;
  }

  return {
    async listWallets() {
      const kit = await loadKit();
      return (await kit.refreshSupportedWallets()).map(({ id, name, icon, isAvailable }) => ({
        id, name, icon,
        // These two modules report bridge availability even without an extension.
        installed: id !== "albedo" && id !== "xbull" && isAvailable,
        canSignAuthEntry: id === freighterId,
      }));
    },
    async connect(id) {
      const kit = await loadKit();
      kit.setWallet(id);
      const { address } = await kit.fetchAddress();
      if (!StrKey.isValidEd25519PublicKey(address)) throw new Error("Wallet returned an invalid Stellar G-address");
      const networkPassphrase = await currentNetwork(kit, id);
      session = { owner: address, walletId: id, networkPassphrase };
      storage()?.setItem(storageKey, id);
      return session;
    },
    async disconnect() {
      const active = session;
      session = null;
      storage()?.removeItem(storageKey);
      if (active) {
        const kit = await loadKit();
        kit.setWallet(active.walletId);
        await kit.disconnect();
      }
    },
    async reconnect() {
      if (typeof window === "undefined" || typeof document === "undefined" || storage()?.getItem(storageKey) !== freighterId) return null;
      try {
        const { isAllowed, getAddress } = await import("@stellar/freighter-api");
        const permission = await isAllowed();
        if (!permission.isAllowed || permission.error) return null;
        // getAddress is silent; the kit's fetchAddress() calls requestAccess() instead.
        const { address, error } = await getAddress();
        if (error || !StrKey.isValidEd25519PublicKey(address)) return null;
        const networkPassphrase = await currentNetwork(await loadKit(), freighterId);
        session = { owner: address, walletId: freighterId, networkPassphrase };
        return session;
      } catch {
        return null;
      }
    },
    networkGuard,
    signTransaction: (envelopeXdr, expectedSession) => sign(envelopeXdr, "transaction", expectedSession),
    signAuthEntry: (authEntryXdr, expectedSession) => sign(authEntryXdr, "auth-entry", expectedSession),
  };
}
