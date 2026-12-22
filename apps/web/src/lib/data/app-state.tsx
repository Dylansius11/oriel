"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { getConfiguredDataMode, type OrielDataMode } from "./client";
import {
  type FixtureBeatId,
  type HydratedFixtureSnapshot,
  hydrateFixtureSnapshot,
  type SerializedFixtureSnapshot,
} from "./snapshot-types";
import { ORIEL_PREVIEW_ENABLED } from "./wave1-logic";

export type DemoConsoleTab = "story" | "issuer" | "keeper";

export interface AppSessionValue {
  mode: OrielDataMode;
  snapshot: HydratedFixtureSnapshot;
  activeBeat: FixtureBeatId;
  setActiveBeat: (beat: FixtureBeatId) => void;
  paletteOpen: boolean;
  openPalette: () => void;
  closePalette: () => void;
  togglePalette: () => void;
  consoleOpen: boolean;
  consoleTab: DemoConsoleTab;
  openConsole: (tab?: DemoConsoleTab) => void;
  closeConsole: () => void;
  setConsoleTab: (tab: DemoConsoleTab) => void;
  recentCommands: ReadonlyArray<string>;
  recordCommand: (id: string) => void;
}

const AppSessionContext = createContext<AppSessionValue | null>(null);

export function AppSessionProvider({
  initialSnapshot,
  children,
}: {
  initialSnapshot: SerializedFixtureSnapshot;
  children: ReactNode;
}) {
  const mode = getConfiguredDataMode();
  const snapshot = useMemo(() => hydrateFixtureSnapshot(initialSnapshot), [initialSnapshot]);
  const [activeBeat, setActiveBeat] = useState<FixtureBeatId>("B04");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [consoleTab, setConsoleTab] = useState<DemoConsoleTab>("story");
  const [recentCommands, setRecentCommands] = useState<string[]>([]);

  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);
  const togglePalette = useCallback(() => setPaletteOpen((o) => !o), []);

  const openConsole = useCallback((tab?: DemoConsoleTab) => {
    if (tab) setConsoleTab(tab);
    setConsoleOpen(true);
  }, []);
  const closeConsole = useCallback(() => setConsoleOpen(false), []);

  const recordCommand = useCallback((id: string) => {
    setRecentCommands((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 4));
  }, []);

  // Honor ?console=story|issuer|keeper and ?state=... without blocking SSR
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const consoleParam = params.get("console") as DemoConsoleTab | null;
    if (consoleParam === "story" || consoleParam === "issuer" || consoleParam === "keeper") {
      setConsoleTab(consoleParam);
      setConsoleOpen(true);
    }
    if (ORIEL_PREVIEW_ENABLED) {
      const stateParam = params.get("state");
      if (stateParam === "at-risk") setActiveBeat("B06");
      else if (stateParam === "foreclosable") setActiveBeat("B08");
      else if (stateParam === "foreclosed") setActiveBeat("B09");
      else if (stateParam === "empty") setActiveBeat("B02b");
    }
  }, []);

  // Global Cmd+K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <AppSessionContext.Provider
      value={{
        mode,
        snapshot,
        activeBeat,
        setActiveBeat,
        paletteOpen,
        openPalette,
        closePalette,
        togglePalette,
        consoleOpen,
        consoleTab,
        openConsole,
        closeConsole,
        setConsoleTab,
        recentCommands,
        recordCommand,
      }}
    >
      {children}
    </AppSessionContext.Provider>
  );
}

export function useAppSession(): AppSessionValue {
  const ctx = useContext(AppSessionContext);
  if (!ctx) {
    throw new Error("useAppSession must be used inside AppSessionProvider");
  }
  return ctx;
}
