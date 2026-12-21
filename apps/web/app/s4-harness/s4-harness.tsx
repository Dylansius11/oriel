"use client";

import { createOrielClient, decodeSimulationRefusal, loadManifest } from "@oriel/sdk";
import { buildTransferAsset, type OwnerCallBuildResult, signOwnerCall } from "@oriel/sdk/owner-call";
import { createWalletAdapter, type WalletInfo, type WalletSession } from "@oriel/sdk/wallet";
import { useState } from "react";
import lienCapture from "../../../../deployments/owner-call-lien-active-simulation.json";

const { getOrielAddress } = createOrielClient({ mode: "testnet" });
const { fundShare } = loadManifest().assets;
const recordedRefusal = decodeSimulationRefusal(lienCapture);

export function S4Harness() {
  const [wallet] = useState(() => createWalletAdapter({ storage: null }));
  const [wallets, setWallets] = useState<WalletInfo[]>([]);
  const [selected, setSelected] = useState("");
  const [session, setSession] = useState<WalletSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OwnerCallBuildResult | null>(null);
  const [signed, setSigned] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setResult(null);
    setSigned(false);
    try {
      await action();
    } catch (error) {
      setError(error instanceof Error ? error.message : "The wallet or RPC did not respond.");
    } finally {
      setBusy(false);
    }
  }

  function listWallets() {
    return run(async () => {
      const available = await wallet.listWallets();
      setWallets(available);
      setSelected((available.find(({ installed }) => installed) ?? available[0])?.id ?? "");
    });
  }

  function connect() {
    return run(async () => {
      setSession(null);
      setSession(await wallet.connect(selected));
    });
  }

  function simulateAndSign() {
    if (!session) return;
    return run(async () => {
      const built = await buildTransferAsset(session, { asset: fundShare.contractId, to: fundShare.issuer, amount: "0.0000001" });
      setResult(built);
      if (built.kind !== "ready") return;
      const signature = await signOwnerCall(wallet, session, built);
      if (signature.kind === "signed") setSigned(true);
      else setError(signature.message);
    });
  }

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-6" aria-busy={busy}>
      <h1>S4 owner_call wallet harness</h1>
      <p>Development only. Simulates a transfer of one raw ORSH unit back to the issuer and checks ordinary Testnet wallet signing. Never submits.</p>
      <div className="flex flex-wrap gap-4">
        <button className="rounded border px-3 py-1" type="button" onClick={listWallets} disabled={busy}>List wallets</button>
        {wallets.length > 0 && (
          <>
            <select aria-label="Wallet" value={selected} onChange={(event) => setSelected(event.target.value)} disabled={busy}>
              {wallets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
            <button className="rounded border px-3 py-1" type="button" onClick={connect} disabled={busy || !selected}>Connect wallet</button>
          </>
        )}
        <button className="rounded border px-3 py-1" type="button" onClick={simulateAndSign} disabled={busy || !session}>Simulate and sign owner call</button>
      </div>
      {recordedRefusal && (
        <section>
          <h2>Recorded v0.3 refusal (not this wallet)</h2>
          <p>{recordedRefusal.name} (#{recordedRefusal.code}), Testnet simulation at ledger {lienCapture.latestLedger}.</p>
        </section>
      )}
      {session && (
        <dl className="break-all">
          <dt>Connected G-address</dt>
          <dd><code>{session.owner}</code></dd>
          <dt>Expected v0.3 Oriel account</dt>
          <dd><code>{getOrielAddress(session.owner)}</code></dd>
          <dt>Wallet network</dt>
          <dd>{session.networkPassphrase ?? "Wallet does not report the network"}</dd>
        </dl>
      )}
      <p role="status">
        {busy ? "Waiting for Testnet RPC or wallet approval." : signed ? "Wallet signature verified locally. Nothing submitted." : ""}
      </p>
      {error && <p role="alert">{error}</p>}
      {result?.kind === "failed" && <p role="alert">{result.message}</p>}
      {result?.kind === "refused" && <p role="alert">{result.refusal.name} (#{result.refusal.code}): {result.refusal.humanHint}</p>}
      {result?.kind === "ready" && <p>Simulation succeeded at ledger {result.simulatedLedger}. Estimated fee: {result.estimate.totalFee.toString()} stroops.</p>}
    </main>
  );
}
