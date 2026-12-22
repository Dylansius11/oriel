"use client";

import { useState } from "react";
import {
  formatRoutePlain7,
  formatRouteUsdc,
  planTakeMoneyBack,
} from "../../../lib/data/route/logic";
import type { PayeeRule, RouteActionRequest, RouteReadStatus } from "../../../lib/data/route/types";
import { parseUnits } from "../../../lib/format";
import { Button } from "../../ui/Button";
import { CheckIcon } from "../../ui/Icons";
import { chipClass, INPUT_CLASS, PanelTitle, TEXT_BUTTON_CLASS } from "./RouteFields";

export function RouteTakeBack({
  balance,
  payees,
  payeesStatus,
  ownerAddress,
  nowUnix,
  pending,
  onStart,
  onContinue,
  onDismiss,
}: {
  balance: bigint;
  payees: ReadonlyArray<PayeeRule>;
  payeesStatus: RouteReadStatus;
  ownerAddress: string | null;
  nowUnix: number;
  /** The payment still to sign after the first signature landed. */
  pending: Extract<RouteActionRequest, { kind: "route_pay" }> | null;
  onStart: (steps: ReadonlyArray<RouteActionRequest>) => void;
  onContinue: () => void;
  onDismiss: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const amount = typed ?? (balance > 0n ? formatRoutePlain7(balance) : "");
  const plan = planTakeMoneyBack({
    owner: ownerAddress,
    amountInput: amount,
    routeBalance: balance,
    payees,
    nowUnix,
  });

  return (
    <div className="space-y-3">
      <PanelTitle
        aside={
          !pending && (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className={TEXT_BUTTON_CLASS}
            >
              {open ? "Hide" : "How it works"}
            </button>
          )
        }
      >
        Take money back
      </PanelTitle>

      {pending ? (
        <div role="status" className="space-y-2.5 border border-gilt-600/50 bg-paper p-3.5">
          <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.07em] text-ok">
            <CheckIcon size={12} />
            Signature 1 of 2 confirmed
          </p>
          <p className="text-[13px] leading-relaxed text-ink">
            Your wallet is now on the list. The second signature sends{" "}
            {formatRouteUsdc(parseUnits(pending.amount) ?? 0n)} to it.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="md" onClick={onContinue}>
              Continue (signature 2 of 2)
            </Button>
            <Button variant="quiet" size="md" onClick={onDismiss}>
              Not now
            </Button>
          </div>
        </div>
      ) : (
        open && (
          <div className="space-y-3">
            <p className="text-[13px] leading-relaxed text-ink-2">
              A Route has no withdraw button on purpose: money only leaves to a listed payee or your
              loan. So you add your own wallet to the list, then pay it.
            </p>
            {payeesStatus !== "ready" ? (
              <p className="font-mono text-[11px] text-muted">
                This needs your payee limits, which are not read yet.
              </p>
            ) : (
              <>
                <label htmlFor="route-take-back-amt" className="sr-only">
                  Test USDC to return to your wallet
                </label>
                <input
                  id="route-take-back-amt"
                  type="text"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder="Amount"
                  aria-invalid={(!plan.ok && balance > 0n) || undefined}
                  aria-describedby="route-take-back-note"
                  className={INPUT_CLASS}
                />
                {balance > 0n && (
                  <button type="button" onClick={() => setTyped(null)} className={chipClass(typed === null)}>
                    All ({formatRouteUsdc(balance)})
                  </button>
                )}
                <div id="route-take-back-note">
                  {plan.ok ? (
                    <div className="space-y-1 border border-hairline bg-paper p-3 font-mono text-[11px]">
                      <span className="block font-medium uppercase tracking-[0.07em] text-ink">
                        {plan.signatureCount === 2
                          ? "2 wallet signatures"
                          : "Your wallet is already listed: 1 signature"}
                      </span>
                      <ol className="text-ink-2">
                        {plan.stepLabels.map((label, i) => (
                          <li key={label}>
                            {i + 1}. {label}
                          </li>
                        ))}
                      </ol>
                    </div>
                  ) : (
                    <p className="font-mono text-[11px] text-muted">{plan.message}</p>
                  )}
                </div>
                {plan.ok && (
                  <Button variant="secondary" size="md" onClick={() => onStart(plan.steps)}>
                    Take money back
                  </Button>
                )}
              </>
            )}
          </div>
        )
      )}
    </div>
  );
}
