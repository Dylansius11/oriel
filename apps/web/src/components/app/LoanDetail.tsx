"use client";

import Link from "next/link";
import { useState } from "react";
import {
  CONTRACT_REFUSAL_EXPLAINER,
  FIXTURE_AMOUNTS,
  FIXTURE_ASSET,
  FIXTURE_LOOKALIKE,
  FIXTURE_RECEIPTS,
  FIXTURE_USDC,
} from "../../content/fixtures";
import type { FixtureBeatId } from "../../lib/data/client";
import { useDevStateParam, useFixturePosition } from "../../lib/data/hooks";
import { txExplorerUrl } from "../../lib/explorer";
import {
  computeLiquidationNav,
  formatBps,
  formatNav,
  formatShares,
  formatUsdc,
  shortenAddress,
  shortenHash,
} from "../../lib/format";
import { AmountInput } from "../ui/AmountInput";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Dial } from "../ui/Dial";
import { ExternalLinkIcon, LockIcon, ShieldIcon } from "../ui/Icons";
import { ReceiptCard } from "../ui/ReceiptCard";
import { SimulatedBadge } from "../ui/SimulatedBadge";
import { type LoanStatusKind, StatusBadge } from "../ui/StatusBadge";
import { Stepper, type TxStepState } from "../ui/Stepper";
import { Tabs } from "../ui/Tabs";
import { useToast } from "../ui/Toast";

type LoanScreenState = "active" | "at-risk" | "foreclosable" | "closed" | "foreclosed" | "refused";

const STATE_TO_BEAT: Record<LoanScreenState, FixtureBeatId> = {
  active: "B04",
  "at-risk": "B06",
  foreclosable: "B08",
  closed: "B09",
  foreclosed: "B09",
  refused: "B05",
};

export function LoanDetail() {
  const devParam = useDevStateParam() as LoanScreenState | null;
  const effectiveState: LoanScreenState = devParam ?? "active";
  const beat = STATE_TO_BEAT[effectiveState];

  const { data: position } = useFixturePosition(beat);
  const { push } = useToast();

  const [actionTab, setActionTab] = useState<"repay" | "add" | "close">("repay");
  const [actionAmount, setActionAmount] = useState("250,000");
  const [txState, setTxState] = useState<TxStepState>("idle");
  const [activeRefusal, setActiveRefusal] = useState<"lien" | "lookalike" | null>(
    effectiveState === "refused" ? "lien" : null,
  );

  const isClosed = effectiveState === "closed" || effectiveState === "foreclosed";
  const debt = isClosed ? 0n : position?.debt ?? FIXTURE_AMOUNTS.debtWithFee;
  const pledged = isClosed ? 0n : position?.pledgedShares ?? FIXTURE_AMOUNTS.aliceShares;
  const navPrice =
    effectiveState === "at-risk"
      ? FIXTURE_AMOUNTS.navWarning
      : effectiveState === "foreclosable" || effectiveState === "foreclosed"
        ? FIXTURE_AMOUNTS.navStress
        : position?.nav?.price ?? FIXTURE_AMOUNTS.navInitial;

  const ltvBps =
    effectiveState === "at-risk"
      ? 8747
      : effectiveState === "foreclosable"
        ? 9282
        : isClosed
          ? 0
          : position?.ltvBps ?? 8354;

  const liqNav = computeLiquidationNav(debt, pledged, FIXTURE_ASSET.liquidationBps);

  const badgeStatus: LoanStatusKind =
    effectiveState === "at-risk"
      ? "at-risk"
      : effectiveState === "foreclosable"
        ? "foreclosable"
        : isClosed
          ? "closed"
          : "active";

  const badgeLabel =
    effectiveState === "foreclosed"
      ? "Foreclosed"
      : effectiveState === "closed"
        ? "Repaid & closed"
        : effectiveState === "foreclosable"
          ? "Foreclosable"
          : effectiveState === "at-risk"
            ? "At risk"
            : "Active";

  const triggerAction = () => {
    setTxState("building");
    window.setTimeout(() => setTxState("awaiting-signature"), 300);
    window.setTimeout(() => setTxState("submitted"), 850);
    window.setTimeout(() => {
      setTxState("confirmed");
      push({
        title:
          actionTab === "repay"
            ? "Repayment submitted (fixture)"
            : actionTab === "add"
              ? "Collateral added (fixture)"
              : "Loan repaid and lien released (fixture)",
        tone: "ok",
      });
    }, 1400);
  };

  const loanHistory = FIXTURE_RECEIPTS.filter((r) =>
    ["B02c", "B04", "B05", "B06", "B08", "B09", "B10"].includes(r.beatId),
  );

  return (
    <div className="space-y-6">
      {/* Lead number (UX rule 2) */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
            Loan #1 · {FIXTURE_ASSET.code} ({shortenAddress(FIXTURE_ASSET.issuer, 5, 4)})
          </p>
          <h2 className="mt-2 font-display text-[32px] sm:text-[44px] font-light text-ink leading-[1.04]">
            Debt {formatUsdc(debt)}, LTV {formatBps(ltvBps)}
          </h2>
          <p className="mt-2 text-[15px] text-ink-2">
            {effectiveState === "foreclosed"
              ? "Settled atomically with 0 bad debt. 40,177.45 ORSH returned to Alice."
              : effectiveState === "closed"
                ? "Debt cleared and lien released. Your 1,200,000 ORSH can move freely."
                : `${formatShares(pledged)} ORSH remain locked inside your own Oriel account.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SimulatedBadge label="Simulated issuer & NAV" size="md" />
          <StatusBadge status={badgeStatus} label={badgeLabel} />
        </div>
      </div>

      {devParam && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--r-sm)] border border-hairline bg-paper-2/70 px-4 py-2 font-ledger text-[11px] text-ink-2">
          <span>Inspecting state: {devParam}</span>
          <div className="flex flex-wrap gap-2">
            {(["active", "at-risk", "foreclosable", "closed", "foreclosed", "refused"] as const).map(
              (s) => (
                <Link
                  key={s}
                  href={`/app/loan?state=${s}`}
                  className={s === devParam ? "font-medium text-ink underline" : "hover:text-ink"}
                >
                  {s}
                </Link>
              ),
            )}
          </div>
        </div>
      )}

      {/* Foreclosed receipt banner */}
      {effectiveState === "foreclosed" && (
        <ReceiptCard
          title="Atomic foreclosure settled: 40,177.45 ORSH returned"
          outcome="success"
          txHash="62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d"
          ledger={6316900}
          simulated
          summary="Sold 1,159,822.55 ORSH for 1,012,525.09 USDC proceeds (incl. 10,025.00 USDC fee). Bad debt: 0 USDC. Residual shares unlocked and returned."
        />
      )}

      {/* Top Grid: Health Dial + Actions */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-5 space-y-6">
          <div className="flex items-center justify-between border-b border-hairline pb-4">
            <span className="font-roman text-[10px] tracking-[0.2em] text-muted">
              Loan health gauge
            </span>
            <span className="font-ledger text-[12px] text-ink-2">
              NAV {formatNav(navPrice)} USDC
            </span>
          </div>

          <div className="flex justify-center">
            <Dial ltvPercent={ltvBps / 100} size={244} surface="paper" />
          </div>

          <dl className="divide-y divide-hairline border-t border-hairline text-[14px]">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-ink-2">Principal drawn</dt>
              <dd className="font-ledger text-ink">
                {isClosed ? "0.00 USDC" : formatUsdc(FIXTURE_AMOUNTS.drawUsdc)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-ink-2">Origination fee (0.25%)</dt>
              <dd className="font-ledger text-ink-2">
                {isClosed ? "0.00 USDC" : formatUsdc(FIXTURE_AMOUNTS.originationFee)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-ink-2">Pledged collateral</dt>
              <dd className="font-ledger font-medium text-ink">
                {formatShares(pledged)} {FIXTURE_ASSET.code}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-ink-2">Liquidation NAV (90%)</dt>
              <dd className="font-ledger text-danger font-medium">
                {liqNav > 0n ? `${formatNav(liqNav)} USDC` : "None"}
              </dd>
            </div>
          </dl>
        </Card>

        {/* Right: Loan management + Refusal proofs */}
        <div className="xl:col-span-7 space-y-6">
          <Card className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-editorial text-[24px] font-light text-ink">Manage loan</h3>
              <Tabs
                value={actionTab}
                onChange={(val) => {
                  setActionTab(val);
                  setTxState("idle");
                }}
                options={[
                  { value: "repay", label: "Repay" },
                  { value: "add", label: "Add collateral" },
                  { value: "close", label: "Repay & close" },
                ]}
              />
            </div>

            {actionTab === "close" ? (
              <div className="rounded-[var(--r-sm)] border border-hairline bg-paper p-4 space-y-2">
                <p className="text-[14px] text-ink font-medium">
                  Full payoff: {formatUsdc(debt)}
                </p>
                <p className="text-[13px] text-ink-2">
                  Paying the full debt clears the lien in one signature. Your {formatShares(pledged)}{" "}
                  ORSH stay in your Oriel account and become freely movable immediately.
                </p>
              </div>
            ) : (
              <AmountInput
                label={actionTab === "repay" ? "Repayment amount" : "Additional collateral"}
                value={actionAmount}
                onChange={setActionAmount}
                assetCode={actionTab === "repay" ? FIXTURE_USDC.code : FIXTURE_ASSET.code}
                assetIssuer={actionTab === "repay" ? FIXTURE_USDC.issuer : FIXTURE_ASSET.issuer}
                maxLabel={actionTab === "repay" ? formatUsdc(debt) : "1,200,000 ORSH"}
                onMax={() =>
                  setActionAmount(actionTab === "repay" ? formatShares(debt, 2) : "200,000")
                }
                disabled={isClosed}
              />
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" size="md" disabled={isClosed} onClick={triggerAction}>
                {actionTab === "repay"
                  ? `Repay ${actionAmount} USDC`
                  : actionTab === "add"
                    ? `Add ${actionAmount} ORSH`
                    : "Repay & release lien"}
              </Button>
              <Button variant="ghost" size="md" href="/app/borrow">
                Borrow more
              </Button>
            </div>

            <Stepper state={txState} />
          </Card>

          {/* Refusal proofs section (UX rule 3: refusals are features!) */}
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldIcon size={16} className="text-gilt-600" />
                <h3 className="font-editorial text-[24px] font-light text-ink">
                  Refusal proofs (on-chain guardrails)
                </h3>
              </div>
              <SimulatedBadge label="Demo checks" />
            </div>

            <p className="text-[14px] leading-relaxed text-ink-2">
              Test the two security invariants that make Oriel non-custodial. Every refusal decodes
              by fixed contract error number.
            </p>

            <div className="flex flex-wrap gap-3">
              <Button
                variant="danger"
                size="md"
                onClick={() => {
                  setActiveRefusal("lien");
                  push({
                    title: "Refused as designed: LienActive (#100)",
                    description: "Outgoing transfer of pledged ORSH blocked by __check_auth.",
                    tone: "danger",
                  });
                }}
              >
                <LockIcon size={14} /> Try to move pledged shares
              </Button>

              <Button
                variant="ghost"
                size="md"
                onClick={() => {
                  setActiveRefusal("lookalike");
                  push({
                    title: "Refused as designed: UnknownIssuer (#300)",
                    description: "Lookalike ORSH token rejected in simulation.",
                    tone: "warn",
                  });
                }}
              >
                Try a lookalike token ({FIXTURE_LOOKALIKE.code} · {shortenAddress(FIXTURE_LOOKALIKE.issuer, 4, 4)})
              </Button>
            </div>

            {activeRefusal === "lien" && (
              <ReceiptCard
                title="Attempted transfer of 100,000 pledged ORSH"
                outcome="refused"
                refusalCode="LienActive (#100)"
                reason={CONTRACT_REFUSAL_EXPLAINER.LienActive.reason}
                txHash="2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c"
                ledger={6316891}
                simulated
                summary="Recorded on Stellar Testnet as a failed transaction (Beat B05). Account share balance stayed 1,200,000 ORSH."
              />
            )}

            {activeRefusal === "lookalike" && (
              <ReceiptCard
                title={`Borrow quote against lookalike ${FIXTURE_LOOKALIKE.code}`}
                outcome="refused"
                refusalCode="UnknownIssuer (#300)"
                reason={CONTRACT_REFUSAL_EXPLAINER.UnknownIssuer.reason}
                ledger={null}
                simulated
                summary="Rejected during preflight simulation (Beat B03). No on-chain transaction hash is claimed by design."
              />
            )}
          </Card>
        </div>
      </div>

      {/* History timeline */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-4">
          <h3 className="font-editorial text-[24px] font-light text-ink">
            Recorded loan history
          </h3>
          <span className="font-ledger text-[12px] text-muted">
            Stellar Testnet · Run g2-tier0-20261218
          </span>
        </div>

        <ol className="mt-4 divide-y divide-hairline">
          {loanHistory.map((item) => (
            <li
              key={item.beatId}
              className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-roman text-[10px] tracking-[0.18em] text-gilt-600">
                    {item.beatId}
                  </span>
                  <span className="text-[14px] font-medium text-ink">{item.label}</span>
                  <StatusBadge
                    status={item.outcome === "REFUSED" ? "refused" : "active"}
                    label={item.outcome === "REFUSED" ? `${item.refusalName}` : "Success"}
                  />
                </div>
                <p className="text-[13px] text-ink-2">{item.summary}</p>
              </div>

              <div className="flex shrink-0 items-center gap-3 font-ledger text-[12px]">
                <span className="text-muted">
                  {item.ledger ? `#${item.ledger}` : "Sim"} · {shortenHash(item.txHash, 6, 4)}
                </span>
                {item.txHash && (
                  <a
                    href={txExplorerUrl(item.txHash)}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 text-cobalt hover:underline"
                  >
                    Explorer <ExternalLinkIcon size={12} />
                  </a>
                )}
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
