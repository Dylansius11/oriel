"use client";

import type { WalletSession } from "@oriel/sdk";
import type { NetworkGuardResult, WalletAdapter, WalletInfo } from "@oriel/sdk/wallet";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { fixtureManifest, fixtureScenario } from "./client";

export type ConnectSheetState =
  | "idle"
  | "connecting"
  | "rejected"
  | "wrong-network"
  | "connected";

export interface WalletContextValue {
  wallets: ReadonlyArray<WalletInfo>;
  loadingWallets: boolean;
  session: WalletSession | null;
  derivedOrielAddress: string | null;
  networkGuard: NetworkGuardResult;
  sheetOpen: boolean;
  sheetState: ConnectSheetState;
  connectingId: string | null;
  errorMessage: string | null;
  openSheet: () => void;
  closeSheet: () => void;
  connectWallet: (walletId: string) => Promise<void>;
  connectFixtureDemo: () => void;
  disconnectWallet: () => Promise<void>;
  recheckNetwork: () => Promise<void>;
  simulateSheetState: (state: ConnectSheetState) => void;
}

const FALLBACK_WALLETS: ReadonlyArray<WalletInfo> = [
  {
    id: "varial",
    name: "Freighter",
    icon: "",
    installed: false,
    canSignAuthEntry: true,
  },
  {
    id: "xbull",
    name: "xBull",
    icon: "",
    installed: false,
    canSignAuthEntry: false,
  },
  {
    id: "albedo",
    name: "Albedo",
    icon: "",
    installed: false,
    canSignAuthEntry: false,
  },
  {
    id: "lobstr",
    name: "Lobstr",
    icon: "",
    installed: false,
    canSignAuthEntry: false,
  },
];

const WalletContext = createContext<WalletContextValue | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const adapterRef = useRef<WalletAdapter | null>(null);
  const [wallets, setWallets] = useState<ReadonlyArray<WalletInfo>>(FALLBACK_WALLETS);
  const [loadingWallets, setLoadingWallets] = useState(false);
  const [session, setSession] = useState<WalletSession | null>(null);
  const [derivedOrielAddress, setDerivedOrielAddress] = useState<string | null>(null);
  const [networkGuard, setNetworkGuard] = useState<NetworkGuardResult>({ kind: "disconnected" });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetState, setSheetState] = useState<ConnectSheetState>("idle");
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const ensureAdapter = useCallback(async () => {
    if (adapterRef.current) return adapterRef.current;
    const mod = await import("@oriel/sdk/wallet");
    const adapter = mod.createWalletAdapter();
    adapterRef.current = adapter;
    return adapter;
  }, []);

  const deriveAddress = useCallback(async (owner: string) => {
    try {
      const mod = await import("@oriel/sdk/wallet");
      return mod.deriveOrielAddress(owner, fixtureManifest);
    } catch {
      return fixtureScenario.account;
    }
  }, []);

  const refreshWallets = useCallback(async () => {
    setLoadingWallets(true);
    try {
      const adapter = await ensureAdapter();
      const found = await adapter.listWallets();
      if (found.length > 0) {
        // Keep Freighter first
        const sorted = [...found].sort((a, b) =>
          a.canSignAuthEntry === b.canSignAuthEntry ? 0 : a.canSignAuthEntry ? -1 : 1,
        );
        setWallets(sorted);
      }
    } catch {
      setWallets(FALLBACK_WALLETS);
    } finally {
      setLoadingWallets(false);
    }
  }, [ensureAdapter]);

  // Silent reconnect on load for last wallet; never auto-open the sheet
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const adapter = await ensureAdapter();
        const existing = await adapter.reconnect();
        if (!active || !existing) return;
        setSession(existing);
        const derived = await deriveAddress(existing.owner);
        if (active) setDerivedOrielAddress(derived);
        const guard = await adapter.networkGuard();
        if (active) {
          setNetworkGuard(guard);
          setSheetState(guard.kind === "mismatch" ? "wrong-network" : "connected");
        }
      } catch {
        // Silent reconnect failure stays disconnected
      }
    })();
    return () => {
      active = false;
    };
  }, [ensureAdapter, deriveAddress]);

  const openSheet = useCallback(() => {
    setErrorMessage(null);
    if (!session) setSheetState("idle");
    setSheetOpen(true);
    void refreshWallets();
  }, [refreshWallets, session]);

  const closeSheet = useCallback(() => {
    setSheetOpen(false);
    setConnectingId(null);
  }, []);

  const connectWallet = useCallback(
    async (walletId: string) => {
      setErrorMessage(null);
      setConnectingId(walletId);
      setSheetState("connecting");
      try {
        const adapter = await ensureAdapter();
        const nextSession = await adapter.connect(walletId);
        setSession(nextSession);
        const derived = await deriveAddress(nextSession.owner);
        setDerivedOrielAddress(derived);
        const guard = await adapter.networkGuard();
        setNetworkGuard(guard);
        if (guard.kind === "mismatch") {
          setSheetState("wrong-network");
        } else {
          setSheetState("connected");
          setSheetOpen(false);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Connection request rejected.";
        setErrorMessage(message);
        setSheetState("rejected");
      } finally {
        setConnectingId(null);
      }
    },
    [ensureAdapter, deriveAddress],
  );

  const connectFixtureDemo = useCallback(() => {
    const demoSession: WalletSession = {
      owner: fixtureScenario.owner,
      walletId: "varial",
      networkPassphrase: fixtureManifest.networkPassphrase,
    };
    setSession(demoSession);
    setDerivedOrielAddress(fixtureScenario.account);
    setNetworkGuard({
      kind: "ok",
      networkPassphrase: "Test SDF Network ; September 2015" as NetworkGuardResult extends {
        kind: "ok";
        networkPassphrase: infer P;
      }
        ? P
        : never,
    });
    setSheetState("connected");
    setErrorMessage(null);
    setSheetOpen(false);
  }, []);

  const disconnectWallet = useCallback(async () => {
    try {
      const adapter = adapterRef.current;
      if (adapter) await adapter.disconnect();
    } catch {
      // Ignore disconnect errors in fixture session
    }
    setSession(null);
    setDerivedOrielAddress(null);
    setNetworkGuard({ kind: "disconnected" });
    setSheetState("idle");
  }, []);

  const recheckNetwork = useCallback(async () => {
    try {
      const adapter = await ensureAdapter();
      const guard = await adapter.networkGuard();
      setNetworkGuard(guard);
      if (guard.kind === "ok") {
        setSheetState("connected");
        setSheetOpen(false);
      } else if (guard.kind === "mismatch") {
        setSheetState("wrong-network");
      }
    } catch {
      setSheetState("wrong-network");
    }
  }, [ensureAdapter]);

  const simulateSheetState = useCallback((state: ConnectSheetState) => {
    setSheetState(state);
    if (state === "connecting") {
      setConnectingId("varial");
      setErrorMessage(null);
    } else if (state === "rejected") {
      setConnectingId(null);
      setErrorMessage("Freighter connection was cancelled in the wallet popup.");
    } else if (state === "wrong-network") {
      setConnectingId(null);
      setNetworkGuard({
        kind: "mismatch",
        expectedPassphrase: "Test SDF Network ; September 2015" as NetworkGuardResult extends {
          kind: "mismatch";
          expectedPassphrase: infer P;
        }
          ? P
          : never,
        actualPassphrase: "Public Global Stellar Network ; September 2015",
      });
    } else if (state === "idle") {
      setConnectingId(null);
      setErrorMessage(null);
    }
  }, []);

  return (
    <WalletContext.Provider
      value={{
        wallets,
        loadingWallets,
        session,
        derivedOrielAddress,
        networkGuard,
        sheetOpen,
        sheetState,
        connectingId,
        errorMessage,
        openSheet,
        closeSheet,
        connectWallet,
        connectFixtureDemo,
        disconnectWallet,
        recheckNetwork,
        simulateSheetState,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error("useWallet must be used inside WalletProvider");
  }
  return ctx;
}
