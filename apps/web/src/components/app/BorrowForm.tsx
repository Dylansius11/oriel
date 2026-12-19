"use client";

import Link from "next/link";
import { useState } from "react";
import {
  CONTRACT_REFUSAL_EXPLAINER,
  FIXTURE_AMOUNTS,
  FIXTURE_ASSET,
  FIXTURE_RATE_MODEL,
  FIXTURE_USDC,
} from "../../content/fixtures";
import type { ArtManifest } from "../../lib/art-catalog";
import {
  useDevStateParam,
  useFixtureNav,
  useFixturePool,
  useFixturePosition,
} from "../../lib/data/hooks";
import {
  computeLiquidationNav,
  computeLtvBps,
  computeMaxBorrow,
  formatBps,
  formatNav,
  formatShares,
  formatUsdc,
  parseUnits,
  shortenAddress,
} from "../../lib/format";
import { AmountInput } from "../ui/AmountInput";
import { Art } from "../ui/Art";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Dial } from "../ui/Dial";
import { ArrowRightIcon, LockIcon, OctagonAlertIcon, TriangleAlertIcon } from "../ui/Icons";
import { ReceiptCard } from "../ui/ReceiptCard";
import { SimulatedBadge } from "../ui/SimulatedBadge";
import { Slider } from "../ui/Slider";
import { StatusBadge } from "../ui/StatusBadge";
import { Stepper, type TxStepState } from "../ui/Stepper";
import { useToast } from "../ui/Toast";

type BorrowScreenState = "default" | "no-position" | "over-limit" | "stale-nav" | "submitting" | "success";

export function BorrowForm({ manifest }: { manifest: ArtManifest }) {
  const devParam = useDevStateParam() as BorrowScreenState | null;
  const { data: navReading } = useFixtureNav("B04");
  const { data: position } = useFixturePosition("B04");
  const { data: pool } = useFixturePool("B04");
  const { push } = useToast();

  const effectiveState: BorrowScreenState = devParam ?? "default";

  const collateralShares =
    effectiveState === "no-position"
      ? 0n
      : position?.pledgedShares ?? FIXTURE_AMOUNTS.aliceShares;

  const navPrice = navReading?.price ?? FIXTURE_AMOUNTS.navInitial;
  const navStale = effectiveState === "stale-nav" || Boolean(navReading?.stale);

  const maxBorrow = computeMaxBorrow(
    collateralShares,
    navPrice,
    FIXTURE_ASSET.maxLtvBps,
    FIXTURE_ASSET.originationBps,
  );

  const [amountStr, setAmountStr] = useState(
    effectiveState === "over-limit" ? "1,080,000" : "1,000,000",
  );
  const [txState, setTxState] = useState<TxStepState>("idle");
  const [confirmed, setConfirmed] = useState(false);

  const parsedDraw = parseUnits(
    effectiveState === "over-limit" && amountStr === "1,000,000" ? "1,080,000" : amountStr,
  );
  const drawAmount = parsedDraw ?? 0n;
  const feeAmount = (drawAmount * BigInt(FIXTURE_ASSET.originationBps)) / 10_000n;
  const resultingDebt = drawAmount + feeAmount;
  const resultingLtvBps = computeLtvBps(resultingDebt, collateralShares, navPrice);
  const liqNav = computeLiquidationNav(resultingDebt, collateralShares, FIXTURE_ASSET.liquidationBps);

  const isOverLimit = drawAmount > maxBorrow && collateralShares > 0n;
  const poolCash = pool?.availableCash ?? FIXTURE_AMOUNTS.poolDeposited;
  const isOverCash = drawAmount > poolCash;

  const activeStepper: TxStepState =
    effectiveState === "submitting"
      ? "awaiting-signature"
      : effectiveState === "success" || confirmed
        ? "confirmed"
        : txState;

  const maxSliderWhole = Number(maxBorrow / 10_000_000n);
  const currentSliderWhole = Math.min(maxSliderWhole, Math.max(0, Number(drawAmount / 10_000_000n)));

  const handleBorrow = () => {
    if (navStale || isOverLimit || drawAmount <= 0n) return;
    setConfirmed(false);
    setTxState("building");
    window.setTimeout(() => setTxState("awaiting-signature"), 300);
    window.setTimeout(() => setTxState("submitted"), 900);
    window.setTimeout(() => {
      setTxState("confirmed");
      setConfirmed(true);
      push({
        title: "Borrowed USDC in one signature",
        description: `${formatUsdc(drawAmount)} credited to your Oriel account (fixture).`,
        tone: "ok",
      });
    }, 1450);
  };

  if (effectiveState === "no-position") {
    return (
      <div className="max-w-[780px] space-y-6">
        <Card className="flex flex-col items-center gap-6 py-10 text-center sm:flex-row sm:text-left">
          <div className="w-[150px] shrink-0">
            <Art id="A18" manifest={manifest} sizes="150px" />
          </div>
          <div className="space-y-3">
            <p className="font-roman text-[10px] tracking-[0.2em] text-gilt-600">
              No collateral in account
            </p>
            <h2 className="font-display text-[32px] font-light text-ink leading-tight">
              Move ORSH into your Oriel account first.
            </h2>
            <p className="max-w-[46ch] text-[15px] text-ink-2">
              Your shares stay inside your own smart account before and after borrowing. Move shares
              in on Account to see your max USDC credit line.
            </p>
            <div className="pt-1">
              <Button href="/app" variant="primary" size="md">
                Go to Account <ArrowRightIcon size={15} />
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Lead number (UX rule 2) */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
            Available credit at 85.00% max LTV
          </p>
          <h2 className="mt-2 font-display text-[32px] sm:text-[44px] font-light text-ink leading-[1.04]">
            Borrow up to {formatUsdc(maxBorrow)}
          </h2>
          <p className="mt-2 text-[15px] text-ink-2">
            Your {formatShares(collateralShares)} shares stay in your account.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SimulatedBadge label="Simulated NAV & USDC" size="md" />
          <StatusBadge status={navStale ? "stale" : "fresh"} label={navStale ? "NAV Stale" : "NAV Fresh · 12s"} />
        </div>
      </div>

      {devParam && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--r-sm)] border border-hairline bg-paper-2/70 px-4 py-2 font-ledger text-[11px] text-ink-2">
          <span>Inspecting state: {devParam}</span>
          <div className="flex flex-wrap gap-2">
            {(["default", "no-position", "over-limit", "stale-nav", "submitting", "success"] as const).map(
              (s) => (
                <Link
                  key={s}
                  href={`/app/borrow?state=${s}`}
                  className={s === devParam ? "font-medium text-ink underline" : "hover:text-ink"}
                >
                  {s}
                </Link>
              ),
            )}
          </div>
        </div>
      )}

      {/* Stale NAV hard block banner */}
      {navStale && (
        <div
          role="alert"
          className="rounded-[var(--r-md)] border border-warn/45 bg-warn-fill/75 p-5 text-ink"
        >
          <div className="flex items-center gap-2 text-warn font-medium text-[15px]">
            <TriangleAlertIcon size={17} />
            <span>Borrowing paused: NavStale (#302)</span>
          </div>
          <p className="mt-1.5 max-w-[68ch] text-[14px] leading-relaxed text-ink-2">
            {CONTRACT_REFUSAL_EXPLAINER.NavStale.reason} Repaying debt and adding collateral remain
            available.
          </p>
          <div className="mt-3">
            <Button href="/app/issuer" variant="ghost" size="sm">
              Publish fresh NAV in Issuer console
            </Button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Collateral + Amount input + Slider + CTA */}
        <div className="xl:col-span-7 space-y-5">
          {/* Collateral identity row (UX rule 6: code plus issuer, never ticker alone) */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="font-roman text-[10px] tracking-[0.2em] text-muted">
                  Pinned collateral
                </span>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <span className="font-ledger text-[18px] font-medium text-ink">
                    {formatShares(collateralShares)} {FIXTURE_ASSET.code}
                  </span>
                  <SimulatedBadge />
                </div>
                <p className="mt-0.5 font-ledger text-[12px] text-muted">
                  Issuer {shortenAddress(FIXTURE_ASSET.issuer, 8, 6)} · Lookalike tickers refused (#300)
                </p>
              </div>

              <div className="text-left sm:text-right">
                <span className="font-roman text-[10px] tracking-[0.2em] text-muted">
                  Issuer NAV
                </span>
                <p className="mt-1 font-ledger text-[20px] font-medium text-ink">
                  {formatNav(navPrice)} <span className="text-[12px] text-muted">USDC</span>
                </p>
                <p className="font-ledger text-[11px] text-ok">
                  {navStale ? "Age > 72h (paused)" : "Age 12s · Step guard 5.00%"}
                </p>
              </div>
            </div>
          </Card>

          <Card className="space-y-6">
            <AmountInput
              label="Borrow amount"
              value={amountStr}
              onChange={(val) => {
                setAmountStr(val);
                setTxState("idle");
                setConfirmed(false);
              }}
              assetCode={FIXTURE_USDC.code}
              assetIssuer={FIXTURE_USDC.issuer}
              maxLabel={formatUsdc(maxBorrow)}
              onMax={() => setAmountStr(formatShares(maxBorrow, 2))}
              disabled={navStale}
              error={
                isOverLimit
                  ? `OverMaxLtv (#303): resulting LTV ${formatBps(resultingLtvBps)} exceeds the 85.00% borrow cap.`
                  : isOverCash
                    ? `PoolCashLow (#304): exceeds available pool liquidity (${formatUsdc(poolCash)}).`
                    : null
              }
              helperText="One signature records the lien inside your Oriel account and credits USDC."
            />

            <Slider
              label="Borrow amount slider"
              min={0}
              max={Math.max(1, maxSliderWhole)}
              step={10_000}
              value={currentSliderWhole}
              disabled={navStale}
              onChange={(whole) => setAmountStr(whole.toLocaleString("en-US"))}
              marks={[
                { value: Math.round(maxSliderWhole * 0.25), label: "25%" },
                { value: Math.round(maxSliderWhole * 0.5), label: "50%" },
                { value: Math.round(maxSliderWhole * 0.75), label: "75%" },
                { value: maxSliderWhole, label: "Max 85% LTV" },
              ]}
            />

            {/* Inline over-limit refusal explanation before signing */}
            {isOverLimit && (
              <div
                role="alert"
                className="rounded-[var(--r-sm)] border border-danger/40 bg-danger-fill/55 p-4 text-[13px]"
              >
                <div className="flex items-center gap-2 font-ledger font-medium text-danger">
                  <OctagonAlertIcon size={15} />
                  <span>Preflight refusal · OverMaxLtv (#303)</span>
                </div>
                <p className="mt-1 text-ink-2">{CONTRACT_REFUSAL_EXPLAINER.OverMaxLtv.reason}</p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-5">
              <div className="flex items-center gap-2 text-[13px] text-ink-2">
                <LockIcon size={15} className="text-gilt-600 shrink-0" />
                <span>Your {formatShares(collateralShares)} shares stay in your account.</span>
              </div>

              <Button
                variant="primary"
                size="lg"
                disabled={navStale || isOverLimit || isOverCash || drawAmount <= 0n}
                onClick={handleBorrow}
              >
                Borrow {drawAmount > 0n ? formatUsdc(drawAmount, 0) : "USDC"}
              </Button>
            </div>

            <Stepper
              state={activeStepper}
              detail={
                activeStepper === "awaiting-signature"
                  ? "Approve CAP-71 delegated authorization in Freighter (1 prompt)."
                  : activeStepper === "confirmed"
                    ? "1,000,000 USDC credited to your Oriel account. Shares remain locked in place."
                    : undefined
              }
            />

            {(effectiveState === "success" || confirmed) && (
              <ReceiptCard
                title="Loan opened: 1,000,000 USDC disbursed"
                outcome="success"
                txHash="d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811"
                ledger={6316889}
                simulated
                summary="Beat B04 receipt: Debt 1,002,500.00 USDC (includes 0.25% origination fee), LTV 83.54%. 1,200,000 ORSH stayed in Alice's account."
              />
            )}
          </Card>
        </div>

        {/* Right: Live preview card with LTV Dial */}
        <div className="xl:col-span-5">
          <Card className="sticky top-6 space-y-6">
            <div className="flex items-center justify-between gap-2 border-b border-hairline pb-4">
              <span className="font-roman text-[10px] tracking-[0.2em] text-muted">
                Live loan preview
              </span>
              <StatusBadge
                status={
                  resultingLtvBps >= 9000
                    ? "foreclosable"
                    : resultingLtvBps >= 8700
                      ? "at-risk"
                      : "active"
                }
                label={
                  resultingLtvBps > 8500
                    ? "Over borrow cap"
                    : resultingLtvBps === 0
                      ? "Ready"
                      : "Healthy"
                }
              />
            </div>

            <div className="flex justify-center">
              <Dial ltvPercent={resultingLtvBps / 100} size={236} surface="paper" />
            </div>

            <dl className="divide-y divide-hairline border-t border-hairline text-[14px]">
              <div className="flex items-center justify-between py-3">
                <dt className="text-ink-2">New debt (incl. 0.25% fee)</dt>
                <dd className="font-ledger font-medium text-ink">{formatUsdc(resultingDebt)}</dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-ink-2">Origination fee (0.25%)</dt>
                <dd className="font-ledger text-ink-2">{formatUsdc(feeAmount)}</dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-ink-2">Liquidation NAV (90% LTV)</dt>
                <dd className="font-ledger font-medium text-danger">
                  {liqNav > 0n ? `${formatNav(liqNav)} USDC` : "None"}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-ink-2">Current borrow APR</dt>
                <dd className="font-ledger text-ink">
                  {formatBps(pool?.aprBps ?? FIXTURE_RATE_MODEL.borrowAprBps)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-ink-2">Wallet prompts</dt>
                <dd className="font-ledger text-ok font-medium">1 signature</dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
}
