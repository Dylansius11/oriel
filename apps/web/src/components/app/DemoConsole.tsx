"use client";

import { createDemoClient, type DemoStatus, type ForecloseResult } from "@oriel/sdk/demo";
import { AnimatePresence, domAnimation, LazyMotion, m, MotionConfig } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import type { FixtureBeatId } from "../../lib/data/client";
import {
  useDevStateParam,
  useOrielNav,
  useOrielPosition,
  useOrielScenario,
} from "../../lib/data/hooks";
import { V03_OPEN_LOANS, V03_RECEIPTS } from "../../lib/data/v03-proofs";
import { txExplorerUrl } from "../../lib/explorer";
import { formatBps, formatNav, formatUsdc, shortenAddress } from "../../lib/format";
import { RegistrationFrame, SerialStamp, WaxSeal } from "../engraving";
import { Button } from "../ui/Button";
import { ArrowUpRightIcon, CloseIcon } from "../ui/Icons";
import { useToast } from "../ui/Toast";

const STEP_LABELS: Record<FixtureBeatId, { title: string; summary: string }> = {
  B01: { title: "Seed lending pool", summary: "2,000,000 USDC deposited" },
  B02a: { title: "Pre-authorize Oriel address", summary: "Issuer authorizes before deploy" },
  B02b: { title: "Deploy Oriel account", summary: "Deterministic address matches" },
  B02c: { title: "Move in 1,200,000 ORSH", summary: "Shares arrive inside Oriel account" },
  B03: { title: "Refuse lookalike token", summary: "UnknownIssuer #300 in simulation" },
  B04: { title: "Open Loan #1", summary: "1,000,000 USDC drawn . LTV 83.54%" },
  B05: { title: "Refuse pledged move", summary: "LienActive #100 on-chain" },
  B06: { title: "NAV marks to $0.9550", summary: "LTV 87.47% . At risk" },
  B07: { title: "Refuse 5.76% NAV jump", summary: "StepTooLarge #401 guard" },
  B08: { title: "Override NAV to $0.9000", summary: "LTV 92.82% . Foreclosable" },
  B09: { title: "Atomic keeper foreclosure", summary: "0 bad debt . 40,177.45 returned" },
  B10: { title: "Move out residual shares", summary: "Lien cleared . Alice withdraws" },
};

/**
 * Operator Demo Console (revamp-v2 section 7.7 & section 9):
 * - Desktop: docked right-edge 420px panel; Mobile: thumb-reachable bottom sheet.
 * - Houses Story (12-beat stepper), Issuer (NAV 5% step guard + override), and Keeper
 *   (watchlist + atomic Foreclose with outcome receipt).
 * - Checks GET /api/demo/status through @oriel/sdk/demo createDemoClient(); uses live
 *   routes when enabled, otherwise runs cleanly on SDK fixture snapshots and labels it.
 */
export function DemoConsole() {
  const {
    activeBeat,
    setActiveBeat,
    consoleOpen,
    consoleTab,
    closeConsole,
    setConsoleTab,
  } = useAppSession();
  const fixtureScenario = useOrielScenario();
  const devState = useDevStateParam();
  const effectiveBeat: FixtureBeatId =
    devState === "foreclosable"
      ? "B08"
      : devState === "at-risk"
        ? "B06"
        : devState === "foreclosed"
          ? "B09"
          : activeBeat;
  const { data: nav } = useOrielNav(effectiveBeat);
  const { data: position } = useOrielPosition(effectiveBeat);
  const { push } = useToast();

  const [demoStatus, setDemoStatus] = useState<DemoStatus | null>(null);
  const [operatorToken, setOperatorToken] = useState("");
  const [navInput, setNavInput] = useState("0.9000");
  const [overrideFlag, setOverrideFlag] = useState(false);
  const [navRefusal, setNavRefusal] = useState<string | null>(null);
  const [navBusy, setNavBusy] = useState(false);
  const [forecloseBusy, setForecloseBusy] = useState(false);
  const [forecloseOutcome, setForecloseOutcome] = useState<
    Extract<ForecloseResult, { kind: "success" }> | null
  >(null);

  const panelRef = useRef<HTMLDivElement | null>(null);

  // Query GET /api/demo/status via @oriel/sdk/demo whenever console opens
  useEffect(() => {
    if (!consoleOpen) return;
    let mounted = true;
    const client = createDemoClient();
    void client.status().then((st) => {
      if (mounted) setDemoStatus(st);
    });
    return () => {
      mounted = false;
    };
  }, [consoleOpen]);

  // Escape closes the console
  useEffect(() => {
    if (!consoleOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeConsole();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [consoleOpen, closeConsole]);

  const currentNavNum = Number(formatNav(nav?.price ?? 10_000_000n));
  const targetNavNum = Number.parseFloat(navInput);
  const stepPct = useMemo(() => {
    if (!Number.isFinite(targetNavNum) || targetNavNum <= 0 || currentNavNum <= 0) return 0;
    return (Math.abs(targetNavNum - currentNavNum) / currentNavNum) * 100;
  }, [targetNavNum, currentNavNum]);
  const breachesStepLimit = stepPct > 5.0;

  const isLive = Boolean(demoStatus?.enabled);
  const steps = fixtureScenario.steps;
  const beatIdx = Math.max(
    0,
    steps.findIndex((s) => s.id === activeBeat),
  );

  const ltvBps = position?.ltvBps ?? 0;
  const isForeclosable = Boolean(position && position.closeReason === null && ltvBps >= 9000);

  const handlePublishNav = async () => {
    setNavRefusal(null);
    if (!/^\d+\.\d{4}$/.test(navInput.trim())) {
      setNavRefusal("Enter a positive NAV with four decimal places (for example 0.9550).");
      return;
    }

    if (breachesStepLimit && !overrideFlag) {
      setNavRefusal(
        `StepTooLarge (#401): ${stepPct.toFixed(2)}% move exceeds the 5.00% step guard. Tick explicit override to proceed.`,
      );
      if (!isLive) setActiveBeat("B07");
      push({
        title: "StepTooLarge (#401) refused NAV jump",
        description: `${stepPct.toFixed(2)}% step from $${currentNavNum.toFixed(4)} to $${navInput} blocked without override.`,
        serial: "NO. B07 . GUARD",
        tone: "danger",
      });
      return;
    }

    setNavBusy(true);
    try {
      if (isLive) {
        const client = createDemoClient({ operatorToken: operatorToken || undefined });
        const res = await client.setNav({ nav: navInput.trim(), override: overrideFlag });
        if (res.kind === "success") {
          push({
            title: `Live testnet NAV set to $${res.nav}`,
            description: `Confirmed at ledger ${res.ledger}.`,
            serial: `LEDGER ${res.ledger}`,
            href: txExplorerUrl(res.hash),
            tone: "ok",
          });
        } else if (res.kind === "refused") {
          setNavRefusal(`${res.name} (#${res.code}): step exceeds limit without override.`);
        } else {
          setNavRefusal(res.kind === "disabled" ? res.reason : res.message);
        }
      } else {
        // Fixture path: align to the exact corresponding testnet beat
        const nextBeat: FixtureBeatId =
          targetNavNum <= 0.905 ? "B08" : targetNavNum <= 0.96 ? "B06" : "B04";
        setActiveBeat(nextBeat);
        push({
          title: `Fixture NAV updated to $${navInput}`,
          description:
            nextBeat === "B08"
              ? "Override applied. Loan #1 is now Foreclosable at 92.82% LTV."
              : nextBeat === "B06"
                ? "Loan #1 transitioned to At risk at 87.47% LTV."
                : "Loan #1 healthy at 83.54% LTV.",
          serial: `BEAT ${nextBeat}`,
          tone: nextBeat === "B08" ? "warn" : "ok",
        });
      }
    } finally {
      setNavBusy(false);
    }
  };

  const handleForeclose = async () => {
    setForecloseBusy(true);
    try {
      if (isLive) {
        const client = createDemoClient({ operatorToken: operatorToken || undefined });
        const res = await client.foreclose({ loanId: V03_OPEN_LOANS.bob.loanId });
        if (res.kind === "success") {
          setForecloseOutcome(res);
          push({
            title: `Live foreclosure settled (Loan #${V03_OPEN_LOANS.bob.loanId})`,
            description: `Bad debt ${res.badDebt}; ${res.sharesReturned} ORSH returned.`,
            serial: `LEDGER ${res.ledger}`,
            href: txExplorerUrl(res.hash),
            tone: "ok",
          });
        } else {
          push({
            title: "Foreclosure did not execute",
            description:
              res.kind === "refused"
                ? `${res.name} (#${res.code})`
                : res.kind === "disabled"
                  ? res.reason
                  : res.message,
            tone: "danger",
          });
        }
      } else {
        const b09 = V03_RECEIPTS.beats.find((b) => b.beatId === "B09");
        setActiveBeat("B09");
        setForecloseOutcome({
          kind: "success",
          hash: b09?.txHash ?? "3508016194ec37b24138d544f24975d918ae1e86d9f5a1382b2bd3f17813f736",
          ledger: b09?.ledger ?? 6349333,
          sharesSold: "1,159,822.52",
          repaid: "1,012,525.06",
          fee: "10,025.00",
          badDebt: "0",
          sharesReturned: "40,177.48",
        });
        push({
          title: "Atomic foreclosure settled (v0.3 Beat B09)",
          description: "0 bad debt. 40,177.48 ORSH returned to owner account.",
          serial: `NO. B09 . LEDGER ${b09?.ledger ?? 6349333}`,
          href: txExplorerUrl(
            b09?.txHash ?? "3508016194ec37b24138d544f24975d918ae1e86d9f5a1382b2bd3f17813f736",
          ),
          tone: "ok",
        });
      }
    } finally {
      setForecloseBusy(false);
    }
  };

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <AnimatePresence>
          {consoleOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Oriel Demo Console"
              className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end"
            >
          {/* Soft scrim */}
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={closeConsole}
            aria-hidden="true"
            className="fixed inset-0 bg-basalt/40"
          />

          {/* Docked 420px right sheet on desktop; bottom sheet on mobile */}
          <m.div
            ref={panelRef}
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ type: "spring", duration: 0.32, bounce: 0 }}
            className="relative z-10 flex h-[86dvh] md:h-full w-full md:w-[420px] flex-col bg-vellum border-t md:border-t-0 md:border-l border-hairline shadow-[var(--shadow-overlay)]"
            style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-hairline px-5 py-4 bg-paper/70">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono-label text-ink">DEMO CONSOLE</span>
                  <WaxSeal label="Simulated actors" tone="sim" size="sm" />
                </div>
                <p className="mt-1 font-mono text-[10.5px] text-muted">
                  {isLive
                    ? "Live testnet demo routes active"
                    : `Fixture snapshots (${demoStatus && !demoStatus.enabled ? demoStatus.reason : "live demo routes disabled"})`}
                </p>
              </div>
              <button
                type="button"
                onClick={closeConsole}
                aria-label="Close demo console"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--r-pill)] border border-hairline text-ink hover:border-ink cursor-pointer"
              >
                <CloseIcon size={14} />
              </button>
            </div>

            {/* 3 operator tabs: Story, Issuer, Keeper */}
            <div
              role="tablist"
              aria-label="Demo console sections"
              className="grid grid-cols-3 border-b border-hairline bg-vellum"
            >
              {(
                [
                  { id: "story", label: "Story (12)" },
                  { id: "issuer", label: "Issuer" },
                  { id: "keeper", label: "Keeper" },
                ] as const
              ).map((t) => {
                const active = consoleTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setConsoleTab(t.id)}
                    className={cn(
                      "min-h-11 font-mono text-[11px] font-medium uppercase tracking-[0.08em] border-b-2 transition-colors cursor-pointer",
                      active
                        ? "border-ink text-ink bg-paper/45"
                        : "border-transparent text-muted hover:text-ink",
                    )}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Optional operator token input ONLY when live routes are enabled */}
            {isLive && demoStatus?.enabled && (
              <div className="border-b border-hairline bg-paper px-5 py-3 space-y-2">
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                  <span>Issuer {shortenAddress(demoStatus.actors.issuer, 5, 4)}</span>
                  <span>Keeper {shortenAddress(demoStatus.actors.keeper, 5, 4)}</span>
                </div>
                <input
                  type="password"
                  value={operatorToken}
                  onChange={(e) => setOperatorToken(e.target.value)}
                  placeholder="Operator header token (x-oriel-operator)"
                  aria-label="Operator token for live demo mutations"
                  className="w-full border border-hairline bg-vellum px-3 py-1.5 font-mono text-[12px] text-ink focus:border-ink focus:outline-none"
                />
              </div>
            )}

            {/* Scrollable body */}
            <div className="flex-1 overflow-y-auto p-5 oriel-scroll space-y-5">
              {/* TAB 1: STORY STEPPER (12 BEATS) */}
              {consoleTab === "story" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted tabular-nums">
                      STEP {beatIdx + 1} OF {steps.length} . {activeBeat}
                    </span>
                    <div className="flex gap-1.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={beatIdx <= 0}
                        onClick={() => {
                          const prev = steps[beatIdx - 1];
                          if (prev) setActiveBeat(prev.id);
                        }}
                      >
                        Prev
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={beatIdx >= steps.length - 1}
                        onClick={() => {
                          const next = steps[beatIdx + 1];
                          if (next) setActiveBeat(next.id);
                        }}
                      >
                        Next
                      </Button>
                    </div>
                  </div>

                  <ol className="divide-y divide-hairline border border-hairline">
                    {steps.map((step) => {
                      const info = STEP_LABELS[step.id];
                      const active = step.id === activeBeat;
                      return (
                        <li key={step.id}>
                          <button
                            type="button"
                            onClick={() => setActiveBeat(step.id)}
                            className={cn(
                              "flex w-full items-start justify-between gap-3 px-3.5 py-3 text-left transition-colors cursor-pointer",
                              active ? "bg-ink text-bone" : "bg-vellum text-ink hover:bg-paper-2/70",
                            )}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span
                                  className={cn(
                                    "font-mono text-[10.5px] font-medium uppercase tracking-[0.08em]",
                                    active ? "text-gilt-200" : "text-muted",
                                  )}
                                >
                                  {step.id}
                                </span>
                                <span className="font-serif text-[17px] leading-tight truncate">
                                  {info.title}
                                </span>
                              </div>
                              <p
                                className={cn(
                                  "mt-0.5 text-[12.5px]",
                                  active ? "text-bone/75" : "text-ink-2",
                                )}
                              >
                                {info.summary}
                              </p>
                            </div>
                            <span
                              className={cn(
                                "shrink-0 font-mono text-[10px] uppercase tracking-[0.08em]",
                                step.outcome === "refused"
                                  ? active
                                    ? "text-gilt-200"
                                    : "text-oxblood"
                                  : active
                                    ? "text-bone/75"
                                    : "text-muted",
                              )}
                            >
                              {step.outcome === "refused" ? "Refused" : step.recordedLedger ?? "Sim"}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}

              {/* TAB 2: SIMULATED ISSUER NAV CONSOLE */}
              {consoleTab === "issuer" && (
                <div className="space-y-5">
                  <RegistrationFrame surface="paper" className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-label text-muted">CURRENT ISSUER NAV</span>
                      <WaxSeal label="Simulated" tone="sim" size="sm" />
                    </div>
                    <div className="font-display-num text-[42px] leading-none text-ink">
                      ${currentNavNum.toFixed(4)}
                    </div>
                    <p className="font-mono text-[11px] text-muted">
                      Step limit 5.00% (#401) . Staleness ceiling 72h (#402)
                    </p>
                  </RegistrationFrame>

                  <div className="space-y-3">
                    <label htmlFor="console-nav-input" className="block font-mono-label text-ink">
                      NEW NAV (4 DECIMALS)
                    </label>
                    <input
                      id="console-nav-input"
                      type="text"
                      inputMode="decimal"
                      value={navInput}
                      onChange={(e) => {
                        setNavInput(e.target.value);
                        setNavRefusal(null);
                      }}
                      className="w-full border border-hairline bg-paper px-3.5 py-2.5 font-mono text-[18px] text-ink tabular-nums focus:border-ink focus:outline-none"
                    />

                    {/* Quick scenario presets */}
                    <div className="flex flex-wrap gap-2">
                      {[
                        { val: "1.0000", note: "Healthy" },
                        { val: "0.9550", note: "-4.50% (Warn)" },
                        { val: "0.9000", note: "Stress (#401)" },
                      ].map((preset) => (
                        <button
                          key={preset.val}
                          type="button"
                          onClick={() => {
                            setNavInput(preset.val);
                            setNavRefusal(null);
                          }}
                          className="border border-hairline bg-paper px-2.5 py-1.5 font-mono text-[10.5px] text-ink hover:border-ink cursor-pointer"
                        >
                          ${preset.val} ({preset.note})
                        </button>
                      ))}
                    </div>

                    {/* Step delta readout */}
                    <p
                      className={cn(
                        "font-mono text-[11px] tabular-nums",
                        breachesStepLimit ? "text-oxblood font-medium" : "text-muted",
                      )}
                    >
                      Move from current NAV: {stepPct.toFixed(2)}%{" "}
                      {breachesStepLimit ? "(exceeds 5.00% step limit)" : "(within 5.00% guard)"}
                    </p>

                    {/* Explicit override toggle */}
                    <label className="flex items-start gap-2.5 border border-hairline bg-paper p-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={overrideFlag}
                        onChange={(e) => setOverrideFlag(e.target.checked)}
                        className="mt-0.5 size-4 accent-oxblood"
                      />
                      <span className="text-[13px] leading-snug text-ink-2">
                        <strong className="text-ink">Explicit issuer override</strong> (bypasses the
                        5.00% StepTooLarge #401 ceiling for emergency stress marks)
                      </span>
                    </label>

                    {navRefusal && (
                      <div className="border border-oxblood/40 bg-danger-fill/60 p-3.5 space-y-2">
                        <WaxSeal label="StepTooLarge" code="#401" tone="oxblood" size="sm" />
                        <p className="text-[13px] text-ink">{navRefusal}</p>
                      </div>
                    )}

                    <Button
                      variant={breachesStepLimit && overrideFlag ? "danger" : "primary"}
                      size="md"
                      loading={navBusy}
                      onClick={() => void handlePublishNav()}
                      className="w-full"
                    >
                      {isLive ? "Publish live testnet NAV" : "Apply simulated NAV mark"}
                    </Button>
                  </div>
                </div>
              )}

              {/* TAB 3: SIMULATED KEEPER / LIQUIDATOR WATCHLIST */}
              {consoleTab === "keeper" && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-label text-muted">LOAN WATCHLIST</span>
                    <WaxSeal label="Simulated liquidator" tone="sim" size="sm" />
                  </div>

                  {/* Mobile-safe horizontal scroll table with fade edge */}
                  <div className="relative border border-hairline bg-paper">
                    <div className="overflow-x-auto oriel-scroll">
                      <table className="w-full min-w-[360px] border-collapse text-left font-mono text-[11.5px] tabular-nums">
                        <thead>
                          <tr className="border-b border-hairline bg-paper-2/70 text-[10px] uppercase tracking-[0.08em] text-muted">
                            <th className="px-3 py-2.5">Loan</th>
                            <th className="px-3 py-2.5">LTV</th>
                            <th className="px-3 py-2.5">Debt</th>
                            <th className="px-3 py-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="border-b border-hairline">
                            <td className="px-3 py-3 text-ink font-medium">
                              #{V03_OPEN_LOANS.bob.loanId} Bob (v0.3)
                            </td>
                            <td className="px-3 py-3 text-ink">
                              {isLive ? "Live" : "75.2%"}
                            </td>
                            <td className="px-3 py-3 text-ink-2">450,000 USDC</td>
                            <td className="px-3 py-3">
                              <span className="uppercase font-medium text-gilt-600">
                                {isLive ? "Live target" : "600k ORSH"}
                              </span>
                            </td>
                          </tr>
                          <tr className="border-b border-hairline last:border-b-0">
                            <td className="px-3 py-3 text-muted font-medium">#1 Alice (replay)</td>
                            <td className="px-3 py-3 text-ink">
                              {position?.ltvBps ? formatBps(position.ltvBps) : "0.00%"}
                            </td>
                            <td className="px-3 py-3 text-ink-2">
                              {position ? formatUsdc(position.debt, 0) : "0 USDC"}
                            </td>
                            <td className="px-3 py-3">
                              <span
                                className={cn(
                                  "uppercase font-medium",
                                  isForeclosable ? "text-oxblood" : "text-muted",
                                )}
                              >
                                {position?.status ?? "None"}
                              </span>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Foreclose action */}
                  <div className="space-y-2.5">
                    <Button
                      variant="danger"
                      size="md"
                      loading={forecloseBusy}
                      disabled={!isLive && !isForeclosable}
                      disabledReason="NotForeclosable: loan LTV must be at or above 90.00%."
                      onClick={() => void handleForeclose()}
                      className="w-full"
                    >
                      {isLive
                        ? `Foreclose Loan #${V03_OPEN_LOANS.bob.loanId} (Bob · 3% discount)`
                        : "Foreclose fixture replay (3% discount)"}
                    </Button>

                    {!isForeclosable && (
                      <p className="text-[13px] text-ink-2">
                        Loan #1 is currently{" "}
                        <strong>{position?.status ?? "not open"}</strong>. Mark NAV to{" "}
                        <button
                          type="button"
                          onClick={() => {
                            setConsoleTab("issuer");
                            setNavInput("0.9000");
                            setOverrideFlag(true);
                          }}
                          className="font-mono text-[12px] text-ink underline underline-offset-4 hover:text-gilt-600 cursor-pointer"
                        >
                          $0.9000 in Issuer tab
                        </button>{" "}
                        to reach 92.82% LTV first.
                      </p>
                    )}
                  </div>

                  {/* Atomic foreclosure outcome receipt */}
                  {forecloseOutcome && (
                    <RegistrationFrame surface="paper" className="space-y-3">
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-hairline">
                        <WaxSeal label="Settled" tone="ok" size="sm" />
                        <SerialStamp
                          serial="FORECLOSURE"
                          ledger={forecloseOutcome.ledger}
                          href={txExplorerUrl(forecloseOutcome.hash)}
                        />
                      </div>
                      <dl className="space-y-1.5 font-mono text-[12px] tabular-nums">
                        <div className="flex justify-between">
                          <dt className="text-muted">Shares sold</dt>
                          <dd className="text-ink">{forecloseOutcome.sharesSold} ORSH</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-muted">Pool repaid</dt>
                          <dd className="text-ink">{forecloseOutcome.repaid} USDC</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-muted">Fee (1%)</dt>
                          <dd className="text-ink">{forecloseOutcome.fee} USDC</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-muted">Bad debt</dt>
                          <dd className="text-ok font-medium">{forecloseOutcome.badDebt} USDC</dd>
                        </div>
                        <div className="flex justify-between border-t border-hairline pt-1.5">
                          <dt className="text-muted">Returned to Alice</dt>
                          <dd className="text-gilt-600 font-medium">
                            {forecloseOutcome.sharesReturned} ORSH
                          </dd>
                        </div>
                      </dl>
                      <a
                        href={txExplorerUrl(forecloseOutcome.hash)}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.08em] text-ink underline underline-offset-4 hover:text-gilt-600"
                      >
                        <span>Verify on Stellar Expert</span>
                        <ArrowUpRightIcon size={12} />
                      </a>
                    </RegistrationFrame>
                  )}
                </div>
              )}
            </div>
          </m.div>
        </div>
      )}
        </AnimatePresence>
      </MotionConfig>
    </LazyMotion>
  );
}
