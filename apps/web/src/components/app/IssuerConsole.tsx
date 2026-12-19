"use client";

import Link from "next/link";
import { useState } from "react";
import { CONTRACT_REFUSAL_EXPLAINER, FIXTURE_ADDRESSES, FIXTURE_AMOUNTS, FIXTURE_ASSET } from "../../content/fixtures";
import { useDevStateParam, useFixtureNav } from "../../lib/data/hooks";
import { formatNav, parseUnits, shortenAddress } from "../../lib/format";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { CheckIcon, OctagonAlertIcon, TriangleAlertIcon } from "../ui/Icons";
import { ReceiptCard } from "../ui/ReceiptCard";
import { SimulatedBadge } from "../ui/SimulatedBadge";
import { StatusBadge } from "../ui/StatusBadge";
import { useToast } from "../ui/Toast";

type IssuerScreenState = "normal" | "step-too-large" | "override";

export function IssuerConsole() {
  const devParam = useDevStateParam() as IssuerScreenState | null;
  const effectiveState: IssuerScreenState = devParam ?? "normal";
  const { data: navReading } = useFixtureNav("B06");
  const { push } = useToast();

  const currentNav = navReading?.price ?? FIXTURE_AMOUNTS.navWarning;
  const [targetNavStr, setTargetNavStr] = useState(
    effectiveState === "normal" ? "0.9550" : "0.9000",
  );
  const [overrideChecked, setOverrideChecked] = useState(effectiveState === "override");
  const [resultMode, setResultMode] = useState<"idle" | "refused" | "landed">(
    effectiveState === "step-too-large" ? "refused" : "idle",
  );
  const [holderInput, setHolderInput] = useState<string>(FIXTURE_ADDRESSES.aliceOrielAccount);
  const [mintAmount, setMintAmount] = useState("1,200,000");

  const parsedTarget = parseUnits(targetNavStr) ?? 0n;
  const diffAbs = parsedTarget > currentNav ? parsedTarget - currentNav : currentNav - parsedTarget;
  const stepBps = currentNav > 0n ? Number((diffAbs * 10_000n) / currentNav) : 0;
  const exceedsStep = stepBps > FIXTURE_ASSET.stepLimitBps;

  const handlePublishNav = () => {
    if (exceedsStep && !overrideChecked) {
      setResultMode("refused");
      push({
        title: "Refused: StepTooLarge (#401)",
        description: `Move of ${(stepBps / 100).toFixed(2)}% exceeds the 5.00% step guard.`,
        tone: "danger",
      });
      return;
    }
    setResultMode("landed");
    push({
      title: `NAV updated to ${targetNavStr}`,
      description: overrideChecked
        ? "Published with explicit override flag (Beat B08)."
        : "Published within 5.00% step guard (Beat B06).",
      tone: "ok",
    });
  };

  return (
    <div className="space-y-6">
      {/* Large prominent Simulated banner (app.md SC-07 requirement) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--r-md)] border border-sim/35 bg-sim-fill/75 px-5 py-3.5 text-sim">
        <div className="flex flex-wrap items-center gap-3">
          <SimulatedBadge label="Simulated issuer & NAV console" size="md" />
          <span className="text-[13px] text-ink-2">
            Demo publisher key for testnet rehearsal only. Real issuer integration is step one of a
            pilot.
          </span>
        </div>
        <span className="font-ledger text-[11px] text-muted">
          Publisher {shortenAddress(FIXTURE_ADDRESSES.issuer, 6, 4)}
        </span>
      </div>

      {/* Lead number */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
            NAV Feed · {FIXTURE_ASSET.code}
          </p>
          <h2 className="mt-2 font-display text-[32px] sm:text-[44px] font-light text-ink leading-[1.04]">
            NAV {formatNav(currentNav)}, 12s old
          </h2>
          <p className="mt-2 text-[15px] text-ink-2">
            Step guard: 5.00% per update (#401). Freshness ceiling: 72 hours (#302).
          </p>
        </div>

        <StatusBadge status="fresh" label="Fresh · Active" />
      </div>

      {devParam && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--r-sm)] border border-hairline bg-paper-2/70 px-4 py-2 font-ledger text-[11px] text-ink-2">
          <span>Inspecting state: {devParam}</span>
          <div className="flex flex-wrap gap-2">
            {(["normal", "step-too-large", "override"] as const).map((s) => (
              <Link
                key={s}
                href={`/app/issuer?state=${s}`}
                className={s === devParam ? "font-medium text-ink underline" : "hover:text-ink"}
              >
                {s}
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Set NAV panel */}
        <Card className="xl:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-editorial text-[24px] font-light text-ink">Publish issuer NAV</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setTargetNavStr("0.9550");
                  setOverrideChecked(false);
                  setResultMode("idle");
                }}
                className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2.5 py-1 font-ledger text-[11px] text-ink hover:border-ink cursor-pointer"
              >
                0.9550 (At risk)
              </button>
              <button
                type="button"
                onClick={() => {
                  setTargetNavStr("0.9000");
                  setOverrideChecked(false);
                  setResultMode("idle");
                }}
                className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2.5 py-1 font-ledger text-[11px] text-ink hover:border-ink cursor-pointer"
              >
                0.9000 (-5.76% stress)
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="nav-input"
              className="font-roman text-[11px] tracking-[0.18em] text-muted"
            >
              Target NAV (USDC per ORSH)
            </label>
            <div className="flex items-center justify-between gap-3 rounded-[var(--r-sm)] border border-hairline bg-paper px-4 py-3">
              <input
                id="nav-input"
                type="text"
                inputMode="decimal"
                value={targetNavStr}
                onChange={(e) => {
                  setTargetNavStr(e.target.value);
                  setResultMode("idle");
                }}
                className="w-full bg-transparent font-ledger text-[28px] font-medium text-ink focus:outline-none"
              />
              <span className="shrink-0 font-ledger text-[13px] text-muted">
                Delta {(stepBps / 100).toFixed(2)}%
              </span>
            </div>
          </div>

          {/* Step limit warning + override checkbox */}
          {exceedsStep && (
            <div className="rounded-[var(--r-sm)] border border-warn/50 bg-warn-fill/65 p-4 space-y-3">
              <div className="flex items-center gap-2 text-[14px] font-medium text-warn">
                <TriangleAlertIcon size={16} />
                <span>
                  Move of {(stepBps / 100).toFixed(2)}% exceeds the 5.00% step limit
                </span>
              </div>
              <p className="text-[13px] text-ink-2">
                Without an explicit publisher override flag, the NAV Feed contract refuses this
                update with <code className="font-ledger text-danger">StepTooLarge (#401)</code>.
              </p>

              <label className="flex items-start gap-2.5 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={overrideChecked}
                  onChange={(e) => setOverrideChecked(e.target.checked)}
                  className="mt-1 size-4 accent-[var(--ink)]"
                />
                <span className="text-[13px] font-medium text-ink">
                  Explicitly set <code className="font-ledger">override_step = true</code> for this
                  stress update
                </span>
              </label>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant={exceedsStep && !overrideChecked ? "danger" : "primary"}
              size="lg"
              onClick={handlePublishNav}
            >
              {exceedsStep && !overrideChecked
                ? "Attempt unflagged NAV update"
                : `Publish NAV ${targetNavStr}`}
            </Button>
          </div>

          {(resultMode === "refused" || effectiveState === "step-too-large") && (
            <ReceiptCard
              title="Unflagged NAV jump to 0.9000 refused"
              outcome="refused"
              refusalCode="StepTooLarge (#401)"
              reason={CONTRACT_REFUSAL_EXPLAINER.StepTooLarge.reason}
              ledger={null}
              simulated
              summary="Beat B07: Rejected in simulation before landing. Check the explicit override box above to submit Beat B08."
            />
          )}

          {resultMode === "landed" && (
            <ReceiptCard
              title={`NAV published at ${targetNavStr}`}
              outcome="success"
              txHash={
                overrideChecked
                  ? "3f3ca7dbb336f1294c5b162d3554da5ae6ebe7a38711f53e6dd6dfdb5fb9bf61"
                  : "d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413"
              }
              ledger={overrideChecked ? 6316895 : 6316893}
              simulated
              summary={
                overrideChecked
                  ? "Beat B08: Override landed NAV 0.9000; Alice's loan crossed 92.82% LTV (Foreclosable)."
                  : "Beat B06: NAV marked to 0.9550; Alice's loan crossed 87.47% LTV (At risk)."
              }
            />
          )}
        </Card>

        {/* Right: Holder authorization & test share issuance */}
        <div className="xl:col-span-5 space-y-5">
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-[22px] font-light text-ink">
                Authorize holder address
              </h3>
              <SimulatedBadge />
            </div>
            <p className="text-[13px] text-ink-2">
              ORSH enforces <code className="font-ledger">AUTH_REQUIRED</code>. Pre-authorize a
              wallet or deterministic Oriel address before shares arrive.
            </p>
            <input
              type="text"
              aria-label="Holder Stellar address"
              value={holderInput}
              onChange={(e) => setHolderInput(e.target.value)}
              className="w-full rounded-[var(--r-sm)] border border-hairline bg-paper px-3.5 py-2.5 font-ledger text-[12px] text-ink"
            />
            <Button
              variant="ghost"
              size="md"
              onClick={() =>
                push({
                  title: "Holder authorized (fixture)",
                  description: `${shortenAddress(holderInput, 6, 4)} approved for ORSH.`,
                  tone: "ok",
                })
              }
            >
              <CheckIcon size={14} /> Authorize holder
            </Button>
          </Card>

          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-[22px] font-light text-ink">
                Issue simulated ORSH
              </h3>
              <SimulatedBadge />
            </div>
            <p className="text-[13px] text-ink-2">
              Mint test fund shares straight into an authorized wallet or Oriel account for demo
              rehearsal.
            </p>
            <input
              type="text"
              aria-label="Test ORSH mint amount"
              value={mintAmount}
              onChange={(e) => setMintAmount(e.target.value)}
              className="w-full rounded-[var(--r-sm)] border border-hairline bg-paper px-3.5 py-2.5 font-ledger text-[16px] text-ink"
            />
            <Button
              variant="ghost"
              size="md"
              onClick={() =>
                push({
                  title: `Issued ${mintAmount} simulated ORSH`,
                  description: "Fixture balance updated.",
                  tone: "ok",
                })
              }
            >
              Issue test shares
            </Button>
          </Card>

          <div className="flex items-start gap-2.5 rounded-[var(--r-sm)] border border-hairline bg-paper px-4 py-3 text-[12px] text-muted">
            <OctagonAlertIcon size={14} className="mt-0.5 shrink-0" />
            <span>
              Issuer clawback and freeze are outside Oriel&apos;s control; effective collateral
              reflects balance changes at once.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
