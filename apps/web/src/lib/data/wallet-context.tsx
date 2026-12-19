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
import { useAppSession } from "./app-state";

export type ConnectModalState =
  | "idle"
  | "not-installed"
  | "connecting"
  | "rejected"
  | "locked"
  | "wrong-network"
  | "connected";

const LAST_WALLET_KEY = "oriel_last_wallet_id";

export interface WalletContextValue {
  wallets: ReadonlyArray<WalletInfo>;
  loadingWallets: boolean;
  session: WalletSession | null;
  derivedOrielAddress: string | null;
  networkGuard: NetworkGuardResult;
  modalOpen: boolean;
  modalState: ConnectModalState;
  connectingId: string | null;
  errorMessage: string | null;
  openModal: () => void;
  closeModal: () => void;
  connectWallet: (walletId: string) => Promise<void>;
  connectFixtureDemo: () => void;
  disconnectWallet: () => Promise<void>;
  recheckNetwork: () => Promise<void>;
  simulateModalState: (state: ConnectModalState) => void;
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
  const { snapshot } = useAppSession();
  const fixtureManifest = snapshot.manifest;
  const fixtureScenario = snapshot.scenario;
  const adapterRef = useRef<WalletAdapter | null>(null);
  const [wallets, setWallets] = useState<ReadonlyArray<WalletInfo>>(FALLBACK_WALLETS);
  const [loadingWallets, setLoadingWallets] = useState(false);
  const [session, setSession] = useState<WalletSession | null>(null);
  const [derivedOrielAddress, setDerivedOrielAddress] = useState<string | null>(null);
  const [networkGuard, setNetworkGuard] = useState<NetworkGuardResult>({ kind: "disconnected" });
  const [modalOpen, setModalOpen] = useState(false);
  const [modalState, setModalState] = useState<ConnectModalState>("idle");
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const ensureAdapter = useCallback(async () => {
    if (adapterRef.current) return adapterRef.current;
    const mod = await import("@oriel/sdk/wallet");
    const adapter = mod.createWalletAdapter();
    adapterRef.current = adapter;
    return adapter;
  }, []);

  const deriveAddress = useCallback(
    async (owner: string) => {
      try {
        const mod = await import("@oriel/sdk/wallet");
        return mod.deriveOrielAddress(owner, fixtureManifest);
      } catch {
        return fixtureScenario.account;
      }
    },
    [fixtureManifest, fixtureScenario.account],
  );

  const refreshWallets = useCallback(async () => {
    setLoadingWallets(true);
    try {
      const adapter = await ensureAdapter();
      const found = await adapter.listWallets();
      if (found.length > 0) {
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

  // Silent reconnect ONLY when the user previously connected a wallet.
  // Keeps initial /app bundle free of heavy wallet-kit JS until first interaction.
  useEffect(() => {
    let active = true;
    let savedWallet: string | null = null;
    try {
      savedWallet = window.localStorage.getItem(LAST_WALLET_KEY);
    } catch {
      return;
    }
    if (!savedWallet) return;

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
          setModalState(guard.kind === "mismatch" ? "wrong-network" : "connected");
        }
      } catch {
        // Silent reconnect stays cleanly disconnected
      }
    })();

    return () => {
      active = false;
    };
  }, [ensureAdapter, deriveAddress]);

  const openModal = useCallback(() => {
    setErrorMessage(null);
    if (!session) setModalState("idle");
    setModalOpen(true);
    void refreshWallets();
  }, [refreshWallets, session]);

  const closeModal = useCallback(() => {
    setModalOpen(false);
    setConnectingId(null);
  }, []);

  const connectWallet = useCallback(
    async (walletId: string) => {
      setErrorMessage(null);
      setConnectingId(walletId);
      setModalState("connecting");
      try {
        const adapter = await ensureAdapter();
        const nextSession = await adapter.connect(walletId);
        try {
          window.localStorage.setItem(LAST_WALLET_KEY, walletId);
        } catch {
          // Ignore storage restrictions
        }
        setSession(nextSession);
        const derived = await deriveAddress(nextSession.owner);
        setDerivedOrielAddress(derived);
        const guard = await adapter.networkGuard();
        setNetworkGuard(guard);
        if (guard.kind === "mismatch") {
          setModalState("wrong-network");
        } else {
          setModalState("connected");
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Connection request rejected.";
        setErrorMessage(message);
        if (/lock/i.test(message)) {
          setModalState("locked");
        } else if (/not installed|missing/i.test(message)) {
          setModalState("not-installed");
        } else {
          setModalState("rejected");
        }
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
    setModalState("connected");
    setErrorMessage(null);
  }, [fixtureManifest.networkPassphrase, fixtureScenario.account, fixtureScenario.owner]);

  const disconnectWallet = useCallback(async () => {
    try {
      window.localStorage.removeItem(LAST_WALLET_KEY);
      const adapter = adapterRef.current;
      if (adapter) await adapter.disconnect();
    } catch {
      // Ignore disconnect errors in fixture session
    }
    setSession(null);
    setDerivedOrielAddress(null);
    setNetworkGuard({ kind: "disconnected" });
    setModalState("idle");
  }, []);

  const recheckNetwork = useCallback(async () => {
    try {
      const adapter = await ensureAdapter();
      const guard = await adapter.networkGuard();
      setNetworkGuard(guard);
      if (guard.kind === "ok") {
        setModalState("connected");
      } else if (guard.kind === "mismatch") {
        setModalState("wrong-network");
      }
    } catch {
      setModalState("wrong-network");
    }
  }, [ensureAdapter]);

  const simulateModalState = useCallback(
    (state: ConnectModalState) => {
      setModalState(state);
      if (state === "connecting") {
        setConnectingId("varial");
        setErrorMessage(null);
      } else if (state === "rejected") {
        setConnectingId(null);
        setErrorMessage("Connection request was cancelled inside Freighter.");
      } else if (state === "locked") {
        setConnectingId(null);
        setErrorMessage("Unlock your Freighter browser extension, then retry.");
      } else if (state === "not-installed") {
        setConnectingId(null);
        setErrorMessage("Freighter was not detected in this browser.");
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
      } else if (state === "connected") {
        setConnectingId(null);
        setSession({
          owner: fixtureScenario.owner,
          walletId: "varial",
          networkPassphrase: fixtureManifest.networkPassphrase,
        });
        setDerivedOrielAddress(fixtureScenario.account);
        setErrorMessage(null);
      } else {
        setConnectingId(null);
        setErrorMessage(null);
      }
    },
    [fixtureManifest.networkPassphrase, fixtureScenario.account, fixtureScenario.owner],
  );

  // Honor ?connect=idle|connecting|rejected|locked|not-installed|wrong-network|connected
  // cleanly on client mount so ConnectModal only loads dynamically when actually needed.
  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get(
      "connect",
    ) as ConnectModalState | null;
    if (!param) return;
    const valid: ConnectModalState[] = [
      "idle",
      "not-installed",
      "connecting",
      "rejected",
      "locked",
      "wrong-network",
      "connected",
    ];
    if (valid.includes(param)) {
      setModalOpen(true);
      simulateModalState(param);
    }
  }, [simulateModalState]);

  return (
    <WalletContext.Provider
      value={{
        wallets,
        loadingWallets,
        session,
        derivedOrielAddress,
        networkGuard,
        modalOpen,
        modalState,
        connectingId,
        errorMessage,
        openModal,
        closeModal,
        connectWallet,
        connectFixtureDemo,
        disconnectWallet,
        recheckNetwork,
        simulateModalState,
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
