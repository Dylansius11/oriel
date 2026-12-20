"use client";

import { createOrielClient } from "@oriel/sdk";
import { type DelegatedSimulationResult, simulateOrielShareTransfer, simulateS4OwnerGated } from "@oriel/sdk/delegated";
import { fixtureScenario } from "@oriel/sdk/fixtures";
import { createWalletAdapter, type WalletSession } from "@oriel/sdk/wallet";
import { useState } from "react";

const { getOrielAddress } = createOrielClient({ mode: "testnet" });

const recordedRefusal = fixtureScenario.steps.find(({ id }) => id === "B05")?.refusal;
export function S4Harness() {
  const [wallet] = useState(() => createWalletAdapter({ storage: null }));
  const [session, setSession] = useState<WalletSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DelegatedSimulationResult | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      await action();
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  function connect() {
    return run(async () => {
      setSession(null);
      const freighter = (await wallet.listWallets()).find(({ canSignAuthEntry, installed }) => canSignAuthEntry && installed);
      if (!freighter) throw new Error("Install and unlock the Freighter or Varial extension.");
      setSession(await wallet.connect(freighter.id));
    });
  }

  function simulate(action: typeof simulateOrielShareTransfer) {
    if (session) return run(async () => setResult(await action(wallet, session)));
  }

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-6" aria-busy={busy}>
      <h1>S4 CAP-71 wallet harness</h1>
      <p>Development only. Stellar Testnet simulation only. Never submits a transaction.</p>
      <p>
        Freighter/Varial 5.41.1 through 5.54.0 blocks authorizations bound to an Oriel contract account.
        The wallet shows a different-account warning instead of a signing confirmation.
      </p>
      <div className="flex flex-wrap gap-4">
        <button className="rounded border px-3 py-1" type="button" onClick={connect} disabled={busy}>Connect Freighter</button>
        <button className="rounded border px-3 py-1" type="button" onClick={() => simulate(simulateOrielShareTransfer)} disabled={busy || !session}>Simulate pledged ORSH transfer</button>
        <button className="rounded border px-3 py-1" type="button" onClick={() => simulate(simulateS4OwnerGated)} disabled={busy || !session}>Simulate S4 owner-gated call</button>
      </div>
      {recordedRefusal && (
        <section>
          <h2>Recorded fixture refusal (not this wallet)</h2>
          <p>{recordedRefusal.name} (#{recordedRefusal.code}), from a separate enforcing Testnet simulation.</p>
        </section>
      )}
      {session && (
        <dl className="break-all">
          <dt>Connected G-address</dt>
          <dd><code>{session.owner}</code></dd>
          <dt>Expected Oriel account</dt>
          <dd><code>{getOrielAddress(session.owner)}</code></dd>
          <dt>Wallet network</dt>
          <dd>{session.networkPassphrase ?? "Unavailable"}</dd>
        </dl>
      )}
      <p role="status">{busy ? "Waiting for Testnet RPC or Freighter approval…" : result ? `${result.kind} (${result.stage})` : ""}</p>
      {error && <p role="alert">{error}</p>}
      {result && (
        <>
          {result.kind === "failed" && <p role="alert">{result.message}</p>}
          <h2>Decoded refusal</h2>
          <pre className="overflow-auto">{JSON.stringify(result.refusal, null, 2)}</pre>
          <h2>{result.stage === "sign" ? "Raw recording result (before signing)" : "Raw simulation result"}</h2>
          <pre className="overflow-auto">{JSON.stringify(result.simulation, null, 2)}</pre>
        </>
      )}
    </main>
  );
}
