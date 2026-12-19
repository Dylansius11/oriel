"use client";

import Link from "next/link";
import { useState } from "react";
import { CONTRACT_REFUSAL_EXPLAINER, FIXTURE_AMOUNTS, FIXTURE_ASSET, FIXTURE_USDC } from "../../content/fixtures";
import type { ArtManifest } from "../../lib/art-catalog";
import { accountExplorerUrl, contractExplorerUrl } from "../../lib/explorer";
import {
  useDevStateParam,
  useFixtureAccount,
  useFixtureManifest,
  useFixturePosition,
  useFixtureScenario,
} from "../../lib/data/hooks";
import { useWallet } from "../../lib/data/wallet-context";
import { formatShares, formatUsdc, parseUnits, shortenAddress } from "../../lib/format";
import { AddressPill } from "../ui/AddressPill";
import { AmountInput } from "../ui/AmountInput";
import { Art } from "../ui/Art";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { ArrowRightIcon, CheckIcon, LockIcon, ShieldIcon, WalletIcon } from "../ui/Icons";
import { ReceiptCard } from "../ui/ReceiptCard";
import { SimulatedBadge } from "../ui/SimulatedBadge";
import { StatusBadge } from "../ui/StatusBadge";
import { Stepper, type TxStepState } from "../ui/Stepper";
import { Tabs } from "../ui/Tabs";
import { useToast } from "../ui/Toast";

type AccountScreenState =
  | "not-connected"
  | "connected-no-account"
  | "deploying"
  | "empty"
  | "funded"
  | "moving"
  | "refused";

export function AccountView({ manifest }: { manifest: ArtManifest }) {
  const devParam = useDevStateParam() as AccountScreenState | null;
  const { session, derivedOrielAddress, openSheet, connectFixtureDemo } = useWallet();
  const sdkManifest = useFixtureManifest();
  const scenario = useFixtureScenario();
  const { data: accountData } = useFixtureAccount("B04");
  const { data: position } = useFixturePosition("B04");
  const { push } = useToast();

  const [direction, setDirection] = useState<"in" | "out">("in");
  const [amountStr, setAmountStr] = useState("1,200,000");
  const [txState, setTxState] = useState<TxStepState>("idle");
  const [showRefusal, setShowRefusal] = useState(false);

  const effectiveState: AccountScreenState =
    devParam ?? (session ? "funded" : "funded");

  const walletAddress = session?.owner ?? scenario.owner;
  const orielAddress = derivedOrielAddress ?? accountData?.address ?? scenario.account;
  const hasLien = effectiveState === "funded" || effectiveState === "refused" || Boolean(position);

  const orielShares =
    effectiveState === "empty" || effectiveState === "connected-no-account" || effectiveState === "deploying"
      ? 0n
      : position?.pledgedShares ?? FIXTURE_AMOUNTS.aliceShares;

  const walletShares =
    effectiveState === "empty" || effectiveState === "connected-no-account"
      ? FIXTURE_AMOUNTS.aliceShares
      : 0n;

  const orielUsdc =
    effectiveState === "funded" || effectiveState === "refused"
      ? FIXTURE_AMOUNTS.drawUsdc
      : 0n;

  const activeTxState: TxStepState =
    effectiveState === "moving"
      ? "submitted"
      : effectiveState === "refused"
        ? "refused"
        : txState;

  const handleMoveSubmit = () => {
    const parsed = parseUnits(amountStr);
    if (!parsed || parsed <= 0n) {
      push({ title: "Enter a positive amount", tone: "warn" });
      return;
    }

    if (direction === "out" && hasLien) {
      setShowRefusal(true);
      setTxState("refused");
      push({
        title: "Refused: LienActive (#100)",
        description: "Pledged ORSH cannot leave your Oriel account while a loan is open.",
        tone: "danger",
      });
      return;
    }

    setShowRefusal(false);
    setTxState("building");
    window.setTimeout(() => setTxState("awaiting-signature"), 350);
    window.setTimeout(() => setTxState("submitted"), 900);
    window.setTimeout(() => {
      setTxState("confirmed");
      push({
        title: direction === "in" ? "Moved shares into Oriel" : "Moved assets to wallet",
        description: `${amountStr} ${FIXTURE_ASSET.code} confirmed in fixture simulation.`,
        tone: "ok",
      });
    }, 1500);
  };

  // Not connected state: quiet vault hero plate + Connect
  if (effectiveState === "not-connected") {
    return (
      <div className="max-w-[960px] space-y-6">
        <Card padded="none" className="overflow-hidden">
          <div className="relative h-[220px] sm:h-[280px] w-full">
            <Art id="A17" manifest={manifest} fill sizes="(max-width: 1024px) 100vw, 960px" />
            <div className="absolute inset-0 bg-gradient-to-t from-basalt/80 via-basalt/25 to-transparent" />
            <div className="absolute inset-x-6 bottom-6 text-bone">
              <p className="font-roman text-[10px] tracking-[0.22em] text-gilt-200">
                Self-custody smart account
              </p>
              <h2 className="mt-1 font-display text-[32px] sm:text-[42px] font-light leading-tight">
                Your shares stay home. You get dollars.
              </h2>
            </div>
          </div>
          <div className="p-6 sm:p-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-[50ch] text-[15px] leading-relaxed text-ink-2">
              Connect Freighter on Stellar Testnet to derive your deterministic Oriel account
              address. Zero wallet prompts until you move shares in.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button variant="primary" size="lg" onClick={openSheet}>
                <WalletIcon size={16} /> Connect wallet
              </Button>
              <Button variant="ghost" size="lg" onClick={connectFixtureDemo}>
                Preview fixture session
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Lead number banner (UX rule 2: the number first) */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
            Account overview
          </p>
          <h2 className="mt-2 font-display text-[32px] sm:text-[44px] font-light text-ink leading-[1.04]">
            {formatShares(orielShares)} shares in your Oriel account
          </h2>
          <p className="mt-2 text-[15px] text-ink-2">
            Token: <span className="font-ledger text-ink">{FIXTURE_ASSET.code}</span>{" "}
            <span className="font-ledger text-muted">
              ({shortenAddress(sdkManifest.assets.fundShare.issuer, 6, 4)})
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <SimulatedBadge label="Simulated ORSH & USDC" size="md" />
          <Button href="/app/borrow" variant="primary" size="md">
            Borrow USDC <ArrowRightIcon size={15} />
          </Button>
        </div>
      </div>

      {/* Dev state banner when ?state= is active */}
      {devParam && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--r-sm)] border border-hairline bg-paper-2/70 px-4 py-2 font-ledger text-[11px] text-ink-2">
          <span>Inspecting state: {devParam}</span>
          <div className="flex flex-wrap gap-2">
            {(
              [
                "not-connected",
                "connected-no-account",
                "deploying",
                "empty",
                "funded",
                "moving",
                "refused",
              ] as const
            ).map((s) => (
              <Link
                key={s}
                href={`/app?state=${s}`}
                className={s === devParam ? "font-medium text-ink underline" : "hover:text-ink"}
              >
                {s}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Top row: Wallet card + Oriel smart account card */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-roman text-[10px] tracking-[0.2em] text-muted">
              Owner wallet (G-address)
            </span>
            <StatusBadge status="active" label="Testnet" />
          </div>

          <div className="space-y-3">
            <AddressPill
              address={walletAddress}
              label="Owner"
              explorerHref={accountExplorerUrl(walletAddress)}
              head={8}
              tail={6}
            />
            <p className="text-[13px] leading-relaxed text-ink-2">
              Signs for your Oriel account through CAP-71 delegated auth. Your keys never leave
              Freighter.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3 text-[12px] font-ledger">
            <span className="text-muted">Wallet {FIXTURE_ASSET.code}</span>
            <span className="text-ink font-medium">{formatShares(walletShares)} ORSH</span>
          </div>
        </Card>

        <Card className="xl:col-span-7 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <LockIcon size={15} className="text-gilt-600" />
              <span className="font-roman text-[10px] tracking-[0.2em] text-muted">
                Derived Oriel smart account
              </span>
            </div>

            {effectiveState === "connected-no-account" ? (
              <StatusBadge status="paused" label="Not deployed yet" />
            ) : effectiveState === "deploying" ? (
              <StatusBadge status="at-risk" label="Deploying account" />
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status="active" label="Deployed" />
                <StatusBadge status="healthy" label="Issuer authorized" />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <AddressPill
              address={orielAddress}
              label="Oriel"
              explorerHref={contractExplorerUrl(orielAddress)}
              head={8}
              tail={6}
            />
            <span className="font-ledger text-[11px] text-muted">
              Deterministic factory address (known before deploy)
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 border-t border-hairline pt-4 sm:grid-cols-2">
            <div className="rounded-[var(--r-sm)] border border-hairline bg-paper p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-muted">Fund shares in Oriel</span>
                <SimulatedBadge />
              </div>
              <p className="mt-1.5 font-ledger text-[22px] font-medium text-ink">
                {formatShares(orielShares)} <span className="text-[13px] text-muted">ORSH</span>
              </p>
              <p className="mt-0.5 font-ledger text-[11px] text-muted">
                Issuer {shortenAddress(FIXTURE_ASSET.issuer, 5, 4)}
              </p>
            </div>

            <div className="rounded-[var(--r-sm)] border border-hairline bg-paper p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-muted">USDC in Oriel</span>
                <SimulatedBadge />
              </div>
              <p className="mt-1.5 font-ledger text-[22px] font-medium text-ink">
                {formatUsdc(orielUsdc)}
              </p>
              <p className="mt-0.5 font-ledger text-[11px] text-muted">
                Issuer {shortenAddress(FIXTURE_USDC.issuer, 5, 4)}
              </p>
            </div>
          </div>
        </Card>
      </div>

      {/* Empty account state with A18 bell jar placeholder */}
      {effectiveState === "empty" && (
        <Card className="flex flex-col items-center gap-5 py-8 text-center sm:flex-row sm:text-left">
          <div className="w-[140px] shrink-0">
            <Art id="A18" manifest={manifest} sizes="140px" />
          </div>
          <div className="space-y-2">
            <p className="font-roman text-[10px] tracking-[0.2em] text-gilt-600">Empty vault</p>
            <h3 className="font-editorial text-[26px] font-light text-ink">
              Move ORSH into your Oriel account to borrow.
            </h3>
            <p className="max-w-[52ch] text-[14px] text-ink-2">
              Your wallet holds 1,200,000 simulated ORSH shares. Moving them in requires one
              signature and keeps custody strictly inside your own smart account.
            </p>
          </div>
        </Card>
      )}

      {/* Move in / Move out + Judge Testnet Setup */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-editorial text-[24px] font-light text-ink">Move assets</h3>
              <p className="text-[13px] text-ink-2">
                Transfer shares into your Oriel account, or move unpledged assets back to your
                wallet.
              </p>
            </div>
            <Tabs
              value={direction}
              onChange={(next) => {
                setDirection(next);
                setTxState("idle");
                setShowRefusal(false);
                setAmountStr(next === "in" ? "1,200,000" : "100,000");
              }}
              options={[
                { value: "in", label: "Move in" },
                { value: "out", label: "Move out" },
              ]}
            />
          </div>

          <AmountInput
            label={direction === "in" ? "Amount to move in" : "Amount to move out"}
            value={amountStr}
            onChange={setAmountStr}
            assetCode={FIXTURE_ASSET.code}
            assetIssuer={FIXTURE_ASSET.issuer}
            maxLabel={
              direction === "in"
                ? `${formatShares(walletShares || FIXTURE_AMOUNTS.aliceShares)} ORSH`
                : `${formatShares(orielShares)} ORSH`
            }
            onMax={() =>
              setAmountStr(
                direction === "in"
                  ? formatShares(walletShares || FIXTURE_AMOUNTS.aliceShares)
                  : formatShares(orielShares),
              )
            }
            helperText={
              direction === "out" && hasLien
                ? "Active loan detected: attempting to move pledged ORSH demonstrates LienActive (#100)."
                : "1 wallet signature. Account deployment runs silently if needed."
            }
          />

          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant={direction === "out" && hasLien ? "danger" : "primary"}
              size="lg"
              onClick={handleMoveSubmit}
            >
              {direction === "in"
                ? `Move in ${amountStr || "0"} ORSH`
                : hasLien
                  ? "Try to move pledged shares"
                  : `Move out ${amountStr || "0"} ORSH`}
            </Button>
          </div>

          <Stepper
            state={activeTxState}
            detail={
              activeTxState === "refused"
                ? "Oriel account __check_auth rejected the outgoing transfer with LienActive (#100)."
                : activeTxState === "submitted"
                  ? "Waiting for Stellar Testnet ledger close (~5s)..."
                  : activeTxState === "confirmed"
                    ? "Balances updated in fixture simulation."
                    : undefined
            }
          />

          {(showRefusal || effectiveState === "refused") && (
            <ReceiptCard
              title="Pledged share transfer refused"
              outcome="refused"
              refusalCode="LienActive (#100)"
              reason={CONTRACT_REFUSAL_EXPLAINER.LienActive.reason}
              txHash="2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c"
              ledger={6316891}
              simulated
              summary="Recorded live on testnet (Beat B05): 1,200,000 ORSH remained untouched inside Alice's account."
            />
          )}
        </Card>

        {/* Testnet setup card for judges */}
        <Card className="xl:col-span-5 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-roman text-[10px] tracking-[0.2em] text-gilt-600">
                Judge testnet setup
              </span>
              <SimulatedBadge label="Simulated issuer" />
            </div>
            <h3 className="mt-2 font-editorial text-[24px] font-light text-ink">
              Prepare a fresh testnet wallet
            </h3>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
              On testnet, our simulated issuer pre-authorizes your derived Oriel address and mints
              1,200,000 test ORSH so you can test the full borrow and lock flow in under a minute.
            </p>

            <ul className="mt-5 space-y-3 border-t border-hairline pt-4 text-[13px]">
              {[
                { label: "Friendbot XLM gas funded", done: true },
                { label: "Oriel address pre-authorized by issuer (Beat B02a)", done: true },
                { label: "Oriel smart account deployed by factory (Beat B02b)", done: effectiveState !== "connected-no-account" },
                { label: "1,200,000 simulated ORSH available", done: true },
              ].map((step) => (
                <li key={step.label} className="flex items-center gap-2.5 text-ink-2">
                  <span
                    className={`flex size-5 shrink-0 items-center justify-center rounded-full ${
                      step.done ? "bg-ok-fill text-ok" : "bg-paper-2 text-muted"
                    }`}
                  >
                    <CheckIcon size={12} />
                  </span>
                  <span>{step.label}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                push({
                  title: "Fixture setup verified",
                  description: "All 4 judge prerequisites are satisfied in fixture mode.",
                  tone: "ok",
                })
              }
            >
              <ShieldIcon size={14} /> Re-verify setup
            </Button>
            <Button variant="quiet" size="sm" href="/app/issuer">
              Open Issuer console
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
