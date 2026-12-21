import { Networks } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import manifest from "../../../deployments/testnet.json" with { type: "json" };
import { createWalletAdapter, UnsupportedByWallet, WalletNetworkError } from "../src/wallet.js";

const { kit, freighter, stopAddressStorage, stopWalletHistory } = vi.hoisted(() => ({
  kit: {
    init: vi.fn(), setWallet: vi.fn(), fetchAddress: vi.fn(), disconnect: vi.fn(), getNetwork: vi.fn(),
    refreshSupportedWallets: vi.fn(), signTransaction: vi.fn(), signAuthEntry: vi.fn(), authModal: vi.fn(),
  },
  freighter: { isAllowed: vi.fn(), getAddress: vi.fn() },
  stopAddressStorage: vi.fn(), stopWalletHistory: vi.fn(),
}));
vi.mock("@creit.tech/stellar-wallets-kit/sdk", () => ({ StellarWalletsKit: kit }));
vi.mock("@creit.tech/stellar-wallets-kit/state", () => ({ updateActiveSession: stopAddressStorage, updatedSelectedModule: stopWalletHistory }));
vi.mock("@creit.tech/stellar-wallets-kit/modules/freighter", () => ({ FreighterModule: class {} }));
vi.mock("@creit.tech/stellar-wallets-kit/modules/xbull", () => ({ xBullModule: class {} }));
vi.mock("@creit.tech/stellar-wallets-kit/modules/albedo", () => ({ AlbedoModule: class {} }));
vi.mock("@creit.tech/stellar-wallets-kit/modules/lobstr", () => ({ LobstrModule: class {} }));
vi.mock("@stellar/freighter-api", () => freighter);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("window", {});
  vi.stubGlobal("document", {});
  kit.fetchAddress.mockResolvedValue({ address: manifest.roles.alice });
  kit.getNetwork.mockResolvedValue({ network: "TESTNET", networkPassphrase: Networks.TESTNET });
  kit.refreshSupportedWallets.mockResolvedValue([
    { id: "varial", name: "Freighter", icon: "freighter.png", isAvailable: true },
    { id: "xbull", name: "xBull", icon: "xbull.png", isAvailable: true },
    { id: "lobstr", name: "Lobstr", icon: "lobstr.png", isAvailable: false },
  ]);
  freighter.getAddress.mockResolvedValue({ address: manifest.roles.alice });
});

afterEach(() => vi.unstubAllGlobals());

it("can be imported from SSR without loading the browser kit", async () => {
  vi.unstubAllGlobals();
  vi.resetModules();
  const { createWalletAdapter: createOnServer } = await import("../src/wallet.js");
  const adapter = createOnServer();
  await expect(adapter.reconnect()).resolves.toBeNull();
  await expect(adapter.listWallets()).rejects.toThrow("require a browser");
  expect(kit.init).not.toHaveBeenCalled();
});

it("lists the wallet capabilities, connects without a modal and stores only the wallet ID", async () => {
  const storage = { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() };
  const adapter = createWalletAdapter({ storage });
  const wallets = await adapter.listWallets();
  expect(wallets).toEqual([
    { id: "varial", name: "Freighter", icon: "freighter.png", installed: true, canSignAuthEntry: true },
    { id: "xbull", name: "xBull", icon: "xbull.png", installed: false, canSignAuthEntry: false },
    { id: "lobstr", name: "Lobstr", icon: "lobstr.png", installed: false, canSignAuthEntry: false },
  ]);
  expect(stopAddressStorage).toHaveBeenCalledOnce();
  expect(stopWalletHistory).toHaveBeenCalledOnce();
  await expect(adapter.connect("varial")).resolves.toEqual({ owner: manifest.roles.alice, walletId: "varial", networkPassphrase: Networks.TESTNET });
  expect(storage.setItem).toHaveBeenCalledExactlyOnceWith("oriel:last-wallet", "varial");
  expect(kit.authModal).not.toHaveBeenCalled();
  await adapter.disconnect();
  expect(storage.removeItem).toHaveBeenCalledWith("oriel:last-wallet");
  expect(kit.disconnect).toHaveBeenCalledOnce();
  await expect(adapter.networkGuard()).resolves.toEqual({ kind: "disconnected" });
});

it("only attempts silent reconnect when Freighter grants permission", async () => {
  const storage = { getItem: vi.fn().mockReturnValue("xbull"), setItem: vi.fn(), removeItem: vi.fn() };
  const adapter = createWalletAdapter({ storage });
  await expect(adapter.reconnect()).resolves.toBeNull();
  expect(freighter.isAllowed).not.toHaveBeenCalled();
  storage.getItem.mockReturnValue("varial");
  freighter.isAllowed.mockResolvedValue({ isAllowed: false });
  await expect(adapter.reconnect()).resolves.toBeNull();
  expect(freighter.getAddress).not.toHaveBeenCalled();
  freighter.isAllowed.mockResolvedValue({ isAllowed: true });
  await expect(adapter.reconnect()).resolves.toMatchObject({ owner: manifest.roles.alice, walletId: "varial" });
  expect(kit.fetchAddress).not.toHaveBeenCalled();
  expect(kit.refreshSupportedWallets).not.toHaveBeenCalled();
  expect(storage.setItem).not.toHaveBeenCalled();
});

it("checks the actual network again before returning a wallet signature", async () => {
  const adapter = createWalletAdapter({ storage: null });
  const session = await adapter.connect("varial");
  kit.getNetwork.mockResolvedValue({ network: "PUBLIC", networkPassphrase: Networks.PUBLIC });
  await expect(adapter.networkGuard()).resolves.toEqual({ kind: "mismatch", expectedPassphrase: Networks.TESTNET, actualPassphrase: Networks.PUBLIC });
  await expect(adapter.signTransaction("unsigned transaction", session)).rejects.toBeInstanceOf(WalletNetworkError);
  expect(kit.signTransaction).not.toHaveBeenCalled();
  kit.getNetwork.mockResolvedValue({ network: "TESTNET", networkPassphrase: Networks.TESTNET });
  kit.signTransaction.mockResolvedValue({ signedTxXdr: "wallet transaction" });
  kit.signAuthEntry.mockResolvedValue({ signedAuthEntry: "wallet auth entry" });
  await expect(adapter.signTransaction("unsigned transaction", session)).resolves.toBe("wallet transaction");
  await expect(adapter.signAuthEntry("unsigned auth entry", session)).resolves.toBe("wallet auth entry");
  expect(kit.signAuthEntry).toHaveBeenCalledExactlyOnceWith("unsigned auth entry", { address: manifest.roles.alice, networkPassphrase: Networks.TESTNET });
});

it("reports unavailable network metadata and rejects auth entry signing for xBull", async () => {
  kit.getNetwork.mockRejectedValue(new Error("getNetwork is not supported"));
  const adapter = createWalletAdapter({ storage: null });
  await expect(adapter.connect("xbull")).resolves.toMatchObject({ walletId: "xbull", networkPassphrase: null });
  await expect(adapter.networkGuard()).resolves.toEqual({ kind: "unavailable", walletId: "xbull" });
  await expect(adapter.signAuthEntry("unsigned auth entry")).rejects.toBeInstanceOf(UnsupportedByWallet);
  expect(kit.signAuthEntry).not.toHaveBeenCalled();
  kit.signTransaction.mockResolvedValue({ signedTxXdr: "signed Testnet transaction" });
  await expect(adapter.signTransaction("unsigned transaction")).resolves.toBe("signed Testnet transaction");
  expect(kit.signTransaction).toHaveBeenCalledExactlyOnceWith("unsigned transaction", { address: manifest.roles.alice, networkPassphrase: Networks.TESTNET });
});
