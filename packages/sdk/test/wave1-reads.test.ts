import { nativeToScVal, type rpc, SorobanDataBuilder, xdr } from "@stellar/stellar-sdk";
import { expect, it, vi } from "vitest";
import { createOrielClient, loadManifest } from "../src/index.js";
import { sacBalanceKey } from "../src/sac-balances.js";

const manifest = loadManifest();
const ledger = manifest.deploymentLedger + 50;
const owner = manifest.roles.alice;
const account = createOrielClient({ mode: "fixture" }).fixtureScenario.account;

function mockView(value: unknown): rpc.Api.SimulateTransactionSuccessResponse {
  return {
    id: "test-view", _parsed: true, latestLedger: ledger, events: [], transactionData: new SorobanDataBuilder(), minResourceFee: "0",
    result: { auth: [], retval: nativeToScVal(value) },
  };
}

it.each([owner, account])("returns null for each absent balance entry on %s", async (holder) => {
  const getLedgerEntries = vi.fn<rpc.Server["getLedgerEntries"]>().mockResolvedValue({ latestLedger: ledger, entries: [] });
  const simulateTransaction = vi.fn<rpc.Server["simulateTransaction"]>();
  const sdk = createOrielClient({ mode: "testnet", server: { getLedgerEntries, simulateTransaction } });
  await expect(sdk.getBalances(holder)).resolves.toMatchObject({ kind: "success", value: {
    source: "testnet", holder, shares: null, usdc: null, sharesAuthorized: false, asOfLedger: ledger,
  } });
  expect(simulateTransaction).not.toHaveBeenCalled();
});

it("distinguishes an authorized zero contract balance from a missing balance", async () => {
  const key = sacBalanceKey(manifest.assets.fundShare, account);
  if (key.type !== "contractData") throw new Error("Expected contract balance key");
  const { contract, key: subkey, durability } = key.value;
  const val = xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({
    contract, key: subkey, durability, ext: xdr.ExtensionPoint.v0(),
    val: nativeToScVal({ authorized: true, amount: 0n, clawback: true }),
  }));
  const getLedgerEntries = vi.fn<rpc.Server["getLedgerEntries"]>().mockResolvedValue({ entries: [{ key, val }], latestLedger: ledger });
  const sdk = createOrielClient({ mode: "testnet", server: { getLedgerEntries, simulateTransaction: vi.fn() } });
  await expect(sdk.getBalances(account)).resolves.toMatchObject({ kind: "success", value: { shares: 0n, sharesAuthorized: true, usdc: null } });
});

it("does not invoke account contracts for an undeployed Oriel address", async () => {
  const simulateTransaction = vi.fn<rpc.Server["simulateTransaction"]>().mockResolvedValue(mockView(false));
  const sdk = createOrielClient({ mode: "testnet", server: { simulateTransaction } });
  await expect(sdk.getActiveLoan(account)).resolves.toMatchObject({ kind: "success", value: null });
  await expect(sdk.getAutopilot(account)).resolves.toMatchObject({ kind: "success", value: null });
  expect(simulateTransaction).toHaveBeenCalledTimes(2);
});

it.each([null, { loan_id: 9_007_199_254_740_993n, pledged: 15_000_000n }])("decodes the account lien %o", async (lien) => {
  const simulateTransaction = vi.fn<rpc.Server["simulateTransaction"]>()
    .mockResolvedValueOnce(mockView(true)).mockResolvedValueOnce(mockView(lien));
  const sdk = createOrielClient({ mode: "testnet", server: { simulateTransaction } });
  await expect(sdk.getActiveLoan(account)).resolves.toMatchObject({
    kind: "success", value: lien && { loanId: lien.loan_id.toString(), pledged: lien.pledged },
  });
});

it("decodes an unset Autopilot policy without failing", async () => {
  const simulateTransaction = vi.fn<rpc.Server["simulateTransaction"]>()
    .mockResolvedValueOnce(mockView(true)).mockResolvedValueOnce(mockView(null));
  await expect(createOrielClient({ mode: "testnet", server: { simulateTransaction } }).getAutopilot(account))
    .resolves.toMatchObject({ kind: "success", value: null });
});

it.each([[0n, 0n], [12n, 15n]])("values %s LP shares from the pool's net assets", async (lpShares, value) => {
  const simulateTransaction = vi.fn<rpc.Server["simulateTransaction"]>()
    .mockResolvedValueOnce(mockView(lpShares)).mockResolvedValueOnce(mockView({ lp_assets: 125n, lp_supply: 100n }));
  const sdk = createOrielClient({ mode: "testnet", server: { simulateTransaction } });
  const missingWallet = manifest.roles.lookalikeIssuer;
  await expect(sdk.getLenderPosition(missingWallet)).resolves.toMatchObject({
    kind: "success", value: { lpShares, value, asOfLedger: ledger },
  });
  expect(simulateTransaction).toHaveBeenCalledTimes(lpShares === 0n ? 1 : 2);
});

it("plays fixture balances, loan state and LP position from the recorded beats", async () => {
  const current = createOrielClient({ mode: "fixture" });
  const { account, owner } = current.fixtureScenario;
  await expect(current.getBalances(account)).resolves.toMatchObject({ kind: "success", value: { shares: 12_000_000_000_000n, usdc: 10_000_000_000_000n, sharesAuthorized: true } });
  await expect(current.getActiveLoan(account)).resolves.toMatchObject({ kind: "success", value: { loanId: "1", pledged: 12_000_000_000_000n } });
  await expect(current.getAutopilot(account)).resolves.toMatchObject({ kind: "success", value: null });
  await expect(current.getLenderPosition(owner)).resolves.toMatchObject({ kind: "success", value: { lpShares: 0n, value: 0n } });
  const closed = createOrielClient({ mode: "fixture", step: "B10" });
  await expect(closed.getActiveLoan(account)).resolves.toMatchObject({ kind: "success", value: null });
  await expect(closed.getBalances(owner)).resolves.toMatchObject({ kind: "success", value: { shares: 401_774_473_415n } });
});
