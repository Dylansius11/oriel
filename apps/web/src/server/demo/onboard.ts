import "server-only";

import { createOrielClient, parseAmount7 } from "@oriel/sdk";
import { accountKey, decodeSacBalance, type OnboardNext, type OnboardResult, type OnboardStatus, type OnboardStep, onboardGrant, sacBalanceKey } from "@oriel/sdk/demo";
import { Account, Address, Asset, BASE_FEE, Contract, type Keypair, nativeToScVal, Operation, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import type { OnboardConfig } from "./config";
import { confirmDemoTransaction, prepareDemoTransaction, submitDemoTransaction, withDemoAccounts } from "./transactions";

const accountGrant = parseAmount7(onboardGrant.accountUsdc);
const walletGrant = parseAmount7(onboardGrant.walletUsdc);
const treasuryFloor = parseAmount7("1000000");
const treasuryLow = { kind: "failed", message: "The test USDC grant would put the demo treasury below its required reserve." } as const;
const address = (value: string) => new Address(value).toScVal();
const markerName = (owner: string) => `oriel1:${owner}`;

interface OnboardState {
  account: string;
  deployed: boolean;
  hasMoved: boolean;
  marked: boolean;
  legacyGrant: boolean;
  funded: boolean;
  trustlines: boolean;
  walletSharesAuthorized: boolean;
  accountSharesAuthorized: boolean;
  accountUsdc: bigint | null;
  treasuryUsdc: bigint;
  treasuryAccount: Account;
}

async function readState(config: OnboardConfig, owner: string): Promise<OnboardState> {
  const { server, manifest, liquidator } = config;
  const sdk = createOrielClient({ mode: "testnet", manifest, server });
  const account = sdk.getOrielAddress(owner);
  const treasury = liquidator.publicKey();
  const { fundShare, usdc } = manifest.assets;
  const keys = {
    wallet: accountKey(owner),
    walletShares: sacBalanceKey(fundShare, owner),
    walletUsdc: sacBalanceKey(usdc, owner),
    accountShares: sacBalanceKey(fundShare, account),
    accountUsdc: sacBalanceKey(usdc, account),
    treasury: accountKey(treasury),
    treasuryUsdc: sacBalanceKey(usdc, treasury),
    marker: xdr.LedgerKey.data(new xdr.LedgerKeyData({ accountId: liquidator.xdrAccountId(), dataName: markerName(owner) })),
  };
  const [{ entries }, deployed] = await Promise.all([server.getLedgerEntries(...Object.values(keys)), sdk.getAccount(owner)]);
  if (deployed.kind !== "success") throw new Error("Could not read the Oriel account registration.");
  const ledger = new Map(entries.map((entry) => [entry.key.toXDR("base64"), entry]));
  const read = (key: keyof typeof keys) => ledger.get(keys[key].toXDR("base64"));
  const wallet = read("wallet")?.val;
  const actor = read("treasury")?.val;
  if (actor?.type !== "account") throw new Error("The board treasury account is absent.");
  const walletShares = decodeSacBalance(read("walletShares")?.val);
  const walletUsdc = decodeSacBalance(read("walletUsdc")?.val);
  const accountSharesEntry = read("accountShares");
  const accountShares = decodeSacBalance(accountSharesEntry?.val);
  const accountUsdc = decodeSacBalance(read("accountUsdc")?.val);
  const treasuryUsdc = decodeSacBalance(read("treasuryUsdc")?.val);
  const marker = read("marker");
  const deployedAccount = deployed.value.deployed;
  let hasMoved = (accountShares.amount ?? 0n) > 0n
    || (marker?.lastModifiedLedgerSeq !== undefined && (accountSharesEntry?.lastModifiedLedgerSeq ?? 0) > marker.lastModifiedLedgerSeq);
  if (!hasMoved && deployedAccount && !marker) {
    const loan = await sdk.getActiveLoan(account);
    if (loan.kind !== "success") throw new Error("Could not read the Oriel account lien.");
    hasMoved = loan.value !== null;
  }
  return {
    account, deployed: deployedAccount, hasMoved, marked: marker !== undefined,
    legacyGrant: hasMoved || (walletShares.amount ?? 0n) > 0n,
    funded: wallet?.type === "account" && wallet.value.balance > 0n,
    trustlines: walletShares.amount !== null && walletUsdc.amount !== null,
    walletSharesAuthorized: walletShares.authorized, accountSharesAuthorized: accountShares.authorized,
    accountUsdc: accountUsdc.amount, treasuryUsdc: treasuryUsdc.amount ?? 0n,
    treasuryAccount: new Account(treasury, actor.value.seqNum.toString()),
  };
}

function nextStep(state: OnboardState): OnboardNext {
  if (!state.funded || !state.deployed || !state.accountSharesAuthorized) return "fund";
  if (!state.trustlines) return "sign-trustlines";
  if (state.hasMoved) return "done";
  return state.marked || state.legacyGrant ? "move-in" : "fund";
}

export async function readOnboardStatus(config: OnboardConfig, owner: string): Promise<OnboardStatus> {
  const state = await readState(config, owner);
  return { enabled: true, next: nextStep(state), account: state.account, grant: onboardGrant };
}

async function fundWallet(owner: string): Promise<void> {
  const url = new URL("https://friendbot.stellar.org/");
  url.searchParams.set("addr", owner);
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error("Friendbot did not confirm funding.");
}

async function submitContract(config: OnboardConfig, signer: Keypair, operation: xdr.Operation, source?: Account) {
  const planned = await prepareDemoTransaction(config.server, source ?? signer.publicKey(), operation);
  return planned.kind === "ready" ? submitDemoTransaction(config.server, planned, signer) : planned;
}

async function finalizeWalletGrant(config: OnboardConfig, state: OnboardState, owner: string, grant: boolean) {
  const { manifest, issuer, liquidator, server } = config;
  // The source sequence and marker come from the same ledger snapshot. If
  // two instances see no marker, only one can land on that sequence. Never
  // rebuild a rejected envelope using a new sequence without re-reading it.
  const builder = new TransactionBuilder(state.treasuryAccount, { fee: BASE_FEE, networkPassphrase: manifest.networkPassphrase });
  if (grant) {
    const shares = new Asset(manifest.assets.fundShare.code, manifest.assets.fundShare.issuer);
    if (!state.walletSharesAuthorized) builder.addOperation(Operation.setTrustLineFlags({
      source: issuer.publicKey(), trustor: owner, asset: shares, flags: { authorized: true, authorizedToMaintainLiabilities: false },
    }));
    // The SAC is backed by this classic asset. A payment from its issuer
    // mints exactly the same shares into the wallet's trustline.
    builder.addOperation(Operation.payment({ source: issuer.publicKey(), destination: owner, asset: shares, amount: onboardGrant.shares }));
    builder.addOperation(Operation.payment({
      destination: owner, asset: new Asset(manifest.assets.usdc.code, manifest.assets.usdc.issuer), amount: onboardGrant.walletUsdc,
    }));
  }
  builder.addOperation(Operation.manageData({ name: markerName(owner), value: "granted" }));
  const transaction = builder.setTimeout(60).build();
  transaction.sign(liquidator);
  if (grant) transaction.sign(issuer);
  return confirmDemoTransaction(server, transaction);
}

export function onboardOwner(config: OnboardConfig, owner: string): Promise<OnboardResult> {
  return withDemoAccounts([owner, config.issuer.publicKey(), config.liquidator.publicKey()], () => performOnboarding(config, owner));
}

async function performOnboarding(config: OnboardConfig, owner: string): Promise<OnboardResult> {
  const { manifest, issuer, liquidator } = config;
  let state = await readState(config, owner);
  const steps: OnboardStep[] = [];
  const skip = (id: string) => { steps.push({ id, skipped: true }); };
  const record = (id: string, result: { hash: string; ledger: number }) => { steps.push({ id, hash: result.hash, ledger: result.ledger }); };
  const failed = (message: string) => ({ kind: "failed", message } as const);
  if (state.funded) {
    skip("fund-wallet");
  } else {
    try { await fundWallet(owner); } catch { /* Another request might have funded this wallet. */ }
    state = await readState(config, owner);
    if (!state.funded) return failed("Friendbot could not confirm test XLM funding. Try again later.");
    steps.push({ id: "fund-wallet" });
  }

  const account = state.account;
  const contract = address(account);
  const neededPreparation = !state.deployed || !state.accountSharesAuthorized;
  if (state.deployed) {
    skip("deploy-account");
  } else {
    const factory = new Contract(manifest.contracts["oriel-factory"].contractId);
    const deployed = await submitContract(config, issuer, factory.call("get_or_deploy", address(owner)));
    if (deployed.kind !== "landed") return failed("Oriel account deployment could not be confirmed.");
    record("deploy-account", deployed);
  }
  if (state.accountSharesAuthorized) {
    skip("authorize-account");
  } else {
    const shares = new Contract(manifest.assets.fundShare.contractId);
    const authorized = await submitContract(config, issuer, shares.call("set_authorized", contract, nativeToScVal(true)));
    if (authorized.kind !== "landed") return failed("Test ORSH authorization for the Oriel account could not be confirmed.");
    record("authorize-account", authorized);
  }
  if (neededPreparation) state = await readState(config, owner);

  if (!state.marked && state.legacyGrant) {
    const recorded = await finalizeWalletGrant(config, state, owner, false);
    if (recorded.kind !== "landed") return failed("The existing test asset grant could not be recorded.");
    record("record-existing-grant", recorded);
  }
  if (!state.trustlines) return { kind: "success", next: "sign-trustlines", account, steps };
  skip("trustlines");
  if (state.marked || state.legacyGrant) {
    skip("grant-account-usdc");
    skip("grant-wallet-assets");
    return { kind: "success", next: state.hasMoved ? "done" : "move-in", account, steps };
  }

  const accountDebit = state.accountUsdc === null ? accountGrant : 0n;
  if (state.treasuryUsdc - accountDebit - walletGrant < treasuryFloor) return treasuryLow;
  if (accountDebit === 0n) {
    skip("grant-account-usdc");
  } else {
    const usdc = new Contract(manifest.assets.usdc.contractId);
    const transfer = usdc.call("transfer", address(liquidator.publicKey()), contract, nativeToScVal(accountGrant, { type: "i128" }));
    const granted = await submitContract(config, liquidator, transfer, state.treasuryAccount);
    if (granted.kind !== "landed") return failed("The Oriel account test USDC grant could not be confirmed.");
    record("grant-account-usdc", granted);
    state = await readState(config, owner);
  }
  if (state.marked) {
    skip("grant-wallet-assets");
  } else {
    if (!state.legacyGrant && state.treasuryUsdc - walletGrant < treasuryFloor) return treasuryLow;
    const granted = await finalizeWalletGrant(config, state, owner, !state.legacyGrant);
    if (granted.kind !== "landed") return failed("The wallet test asset grant could not be confirmed. Check onboarding status before retrying.");
    record(state.legacyGrant ? "record-existing-grant" : "grant-wallet-assets", granted);
  }
  return { kind: "success", next: state.hasMoved ? "done" : "move-in", account, steps };
}
