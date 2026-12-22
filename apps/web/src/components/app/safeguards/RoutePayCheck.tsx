"use client";

import { useEffect, useState } from "react";
import { UNLISTED_FALLBACK_ADDRESS } from "../../../lib/data/route/client";
import {
  buildQuickTryOverLimit,
  buildQuickTryUnlisted,
  formatRoutePlain7,
} from "../../../lib/data/route/logic";
import { isValidStellarAddress } from "../../../lib/data/route/storage";
import type {
  PayeeRule,
  RouteActionRequest,
  RoutePaymentCheck,
  RouteReadStatus,
  TestPayee,
} from "../../../lib/data/route/types";
import { ledgerExplorerUrl } from "../../../lib/explorer";
import { parseUnits } from "../../../lib/format";
import { SerialStamp, WaxSeal } from "../../engraving";
import { Button } from "../../ui/Button";
import { chipClass, INPUT_CLASS, PanelTitle } from "./RouteFields";

export interface RoutePayCheckProps {
  routeBalance: bigint;
  payees: ReadonlyArray<PayeeRule>;
  payeesStatus: RouteReadStatus;
  ownerAddress: string | null;
  testPayees: readonly TestPayee[];
  labelFor: (address: string) => string;
  initialForm?: { to: string; amount: string };
  onCheckPayment: (input: { to: string; amount: string }) => Promise<RoutePaymentCheck>;
  onAction: (request: RouteActionRequest) => void;
  onRenewPayee: (address: string) => void;
}

/** Pay someone. The contract answers before any wallet prompt; a refusal has no sign button. */
export function RoutePayCheck({
  routeBalance,
  payees,
  payeesStatus,
  ownerAddress,
  testPayees,
  labelFor,
  initialForm,
  onCheckPayment,
  onAction,
  onRenewPayee,
}: RoutePayCheckProps) {
  const [to, setTo] = useState(initialForm?.to ?? "");
  const [amount, setAmount] = useState(initialForm?.amount ?? "");
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ key: string; check: RoutePaymentCheck } | null>(null);

  const trimmedTo = to.trim();
  const parsed = parseUnits(amount, 7);
  const toBad = trimmedTo.length > 0 && !isValidStellarAddress(trimmedTo);
  const plainAmount =
    isValidStellarAddress(trimmedTo) && parsed !== null && parsed > 0n
      ? formatRoutePlain7(parsed)
      : null;
  const rule = payees.find((p) => p.payee === trimmedTo);
  // An answer only holds for the inputs and the chain state it was asked about.
  const key = plainAmount
    ? [trimmedTo, plainAmount, routeBalance, rule?.cap, rule?.spent, rule?.expiresAt, attempt].join("|")
    : null;
  const check = answer && answer.key === key ? answer.check : null;

  useEffect(() => {
    if (!key || !plainAmount) return;
    let stale = false;
    const timer = window.setTimeout(() => {
      void onCheckPayment({ to: trimmedTo, amount: plainAmount })
        .catch(
          (): RoutePaymentCheck => ({
            kind: "failed",
            message: "Testnet RPC could not check this payment.",
          }),
        )
        .then((result) => {
          if (!stale) setAnswer({ key, check: result });
        });
    }, 350);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [key, trimmedTo, plainAmount, onCheckPayment]);

  const overTry = payeesStatus === "ready" ? buildQuickTryOverLimit({ payees }) : null;
  const overBlocked = overTry
    ? null
    : payeesStatus !== "ready"
      ? "Over the limit needs your payee limits."
      : payees.length === 0
        ? "Allow a payee first to try going over their limit."
        : "Set a new end date first to try going over a limit.";

  const fill = (next: { to: string; amount: string }) => {
    setTo(next.to);
    setAmount(next.amount);
  };

  return (
    <div className="space-y-3.5">
      <PanelTitle>PAY SOMEONE</PanelTitle>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
          Quick tries
        </span>
        <button
          type="button"
          disabled={!overTry}
          aria-describedby={overBlocked ? "route-over-blocked" : undefined}
          onClick={() => overTry && fill(overTry)}
          className={`${chipClass(false)} disabled:cursor-not-allowed disabled:opacity-40`}
        >
          Over the limit
        </button>
        <button
          type="button"
          onClick={() =>
            fill(
              buildQuickTryUnlisted({
                payees,
                owner: ownerAddress,
                testPayees,
                fallbackAddress: UNLISTED_FALLBACK_ADDRESS,
              }),
            )
          }
          className={chipClass(false)}
        >
          Someone not on the list
        </button>
      </div>
      {overBlocked && (
        <p id="route-over-blocked" className="font-mono text-[10.5px] text-muted">
          {overBlocked}
        </p>
      )}

      <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="route-pay-to" className="block font-mono-label text-muted">
              TO ADDRESS
            </label>
            <input
              id="route-pay-to"
              type="text"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="G... or C..."
              aria-invalid={toBad || undefined}
              aria-describedby={toBad ? "route-pay-to-error" : undefined}
              className={INPUT_CLASS}
            />
            {toBad && (
              <p id="route-pay-to-error" className="font-mono text-[10.5px] text-oxblood">
                Enter a 56-character Stellar G... or C... address.
              </p>
            )}
            {payees.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {payees.map((p) => (
                  <button
                    key={p.payee}
                    type="button"
                    aria-pressed={trimmedTo === p.payee}
                    onClick={() => setTo(p.payee)}
                    className={chipClass(trimmedTo === p.payee)}
                  >
                    {labelFor(p.payee)}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="space-y-1">
            <label htmlFor="route-pay-amount" className="block font-mono-label text-muted">
              AMOUNT (TEST USDC)
            </label>
            <input
              id="route-pay-amount"
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="250"
              aria-invalid={parsed === null || undefined}
              aria-describedby={parsed === null ? "route-pay-amount-error" : undefined}
              className={INPUT_CLASS}
            />
            {parsed === null && (
              <p id="route-pay-amount-error" className="font-mono text-[10.5px] text-oxblood">
                Enter a number with at most seven decimals.
              </p>
            )}
          </div>
        </div>

        <div
          aria-live="polite"
          data-testid="route-payment-check"
          className="flex min-h-[168px] flex-col justify-between gap-3 border border-hairline bg-paper p-4"
        >
          {!key ? (
            <p className="text-[13px] leading-relaxed text-ink-2">
              The contract answers here before your wallet asks for anything.
            </p>
          ) : !check ? (
            <p className="text-[13px] leading-relaxed text-ink-2">Asking the contract...</p>
          ) : check.kind === "allowed" ? (
            <>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <WaxSeal label="Allowed" tone="ok" size="sm" />
                  <SerialStamp serial="ROUTE" ledger={check.ledger} href={ledgerExplorerUrl(check.ledger)} />
                </div>
                <p className="text-[13px] leading-relaxed text-ink-2">
                  Within this payee's total limit and before the end date.
                </p>
              </div>
              <Button
                variant="primary"
                size="md"
                onClick={() =>
                  plainAmount &&
                  onAction({
                    kind: "route_pay",
                    to: trimmedTo,
                    amount: plainAmount,
                    label: labelFor(trimmedTo),
                  })
                }
              >
                Pay {plainAmount} (1 signature)
              </Button>
            </>
          ) : check.kind === "refused" ? (
            <>
              <div className="space-y-2.5">
                <WaxSeal
                  label="Refused by contract"
                  code={`${check.name} #${check.code}`}
                  tone="oxblood"
                  size="sm"
                />
                <p className="text-[13.5px] leading-relaxed text-ink">{check.message}</p>
                <p className="font-mono text-[10.5px] text-muted tabular-nums">
                  Checked at{" "}
                  <a
                    href={ledgerExplorerUrl(check.ledger)}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="-my-4 inline-block py-4 underline underline-offset-4 hover:text-ink"
                  >
                    ledger {check.ledger}
                  </a>
                  . Nothing was signed or spent.
                </p>
              </div>
              {check.code === 802 && (
                <Button variant="primary" size="md" onClick={() => onRenewPayee(trimmedTo)}>
                  Set new end date
                </Button>
              )}
            </>
          ) : (
            <>
              <div className="space-y-2">
                <WaxSeal label="Not checked" tone="ochre" size="sm" />
                <p className="text-[13px] leading-relaxed text-ink-2">{check.message}</p>
              </div>
              <Button variant="secondary" size="md" onClick={() => setAttempt((n) => n + 1)}>
                Check again
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
