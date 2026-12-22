"use client";

import { useState } from "react";
import { formatRoutePlain7, formatRouteUsdc } from "../../../lib/data/route/logic";
import type { PayeeRule, RouteActionRequest, RouteReadStatus } from "../../../lib/data/route/types";
import { formatUtcTimestamp } from "../../../lib/data/safeguards/logic";
import { accountExplorerUrl, contractExplorerUrl } from "../../../lib/explorer";
import { parseUnits } from "../../../lib/format";
import { WaxSeal } from "../../engraving";
import { Button } from "../../ui/Button";
import { ArrowUpRightIcon } from "../../ui/Icons";
import { ReadErrorStrip, ValueSkeleton } from "../../ui/LiveDataPrimitives";
import {
  DEFAULT_EXPIRY_SECONDS,
  EndDatePicker,
  INPUT_CLASS,
  PanelTitle,
  TEXT_BUTTON_CLASS,
} from "./RouteFields";

function PayeeEditor({
  rule,
  name,
  nowUnix,
  onAction,
  onClose,
}: {
  rule: PayeeRule;
  name: string;
  nowUnix: number;
  onAction: (request: RouteActionRequest) => void;
  onClose: () => void;
}) {
  const [cap, setCap] = useState(formatRoutePlain7(rule.cap));
  const [duration, setDuration] = useState(DEFAULT_EXPIRY_SECONDS);
  const parsed = parseUnits(cap, 7);
  const valid = parsed !== null && parsed > 0n && parsed >= rule.spent;
  const id = `edit-cap-${rule.payee}`;

  return (
    <form
      className="space-y-3 border border-hairline bg-paper p-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid || parsed === null) return;
        onAction({
          kind: "set_payee",
          payee: rule.payee,
          cap: formatRoutePlain7(parsed),
          expiresAt: nowUnix + duration,
          label: name,
        });
        onClose();
      }}
    >
      <div className="space-y-1">
        <label htmlFor={id} className="block font-mono-label text-muted">
          Total limit
        </label>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          // biome-ignore lint/a11y/noAutofocus: the person just pressed "Change limit"
          autoFocus={!rule.expired}
          value={cap}
          onChange={(e) => setCap(e.target.value)}
          aria-invalid={!valid || undefined}
          aria-describedby={`${id}-help`}
          className={INPUT_CLASS}
        />
        <p id={`${id}-help`} className={valid ? "font-mono text-[10.5px] text-muted" : "font-mono text-[10.5px] text-oxblood"}>
          {valid
            ? `Includes the ${formatRouteUsdc(rule.spent)} already paid.`
            : rule.spent > 0n
              ? `Enter at least ${formatRouteUsdc(rule.spent)}, the amount already paid.`
              : "Enter an amount above zero."}
        </p>
      </div>
      <EndDatePicker value={duration} onChange={setDuration} nowUnix={nowUnix} autoFocus={rule.expired} />
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="md" type="submit" disabled={!valid}>
          Save (1 signature)
        </Button>
        <Button variant="quiet" size="md" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function RoutePayees({
  payees,
  status,
  nowUnix,
  labelFor,
  editing,
  onEdit,
  onAdd,
  onAction,
  onRetry,
}: {
  payees: ReadonlyArray<PayeeRule>;
  status: RouteReadStatus;
  nowUnix: number;
  labelFor: (address: string) => string;
  editing: string | null;
  onEdit: (address: string | null) => void;
  onAdd: () => void;
  onAction: (request: RouteActionRequest) => void;
  onRetry: () => void;
}) {
  return (
    <div className="space-y-3">
      <PanelTitle
        aside={
          <button type="button" onClick={onAdd} className={TEXT_BUTTON_CLASS}>
            Allow payee
          </button>
        }
      >
        Your payees
      </PanelTitle>

      {status === "loading" ? (
        <ValueSkeleton className="h-14 w-full" />
      ) : status === "error" ? (
        <ReadErrorStrip message="Could not read your payee limits." onRetry={onRetry} />
      ) : payees.length === 0 ? (
        <p className="border border-hairline bg-paper px-4 py-3 text-[13px] text-muted">
          Nobody is on the list, so your Route can pay nobody.
        </p>
      ) : (
        <ul className="divide-y divide-hairline border-y border-hairline">
          {payees.map((rule) => {
            const name = labelFor(rule.payee);
            return (
              <li key={rule.payee} className="space-y-2.5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={
                      rule.payee.startsWith("C")
                        ? contractExplorerUrl(rule.payee)
                        : accountExplorerUrl(rule.payee)
                    }
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex min-h-11 items-center gap-1 text-[14px] font-medium text-ink hover:text-gilt-600"
                  >
                    {name}
                    <ArrowUpRightIcon size={11} />
                  </a>
                  <WaxSeal label={rule.expired ? "Expired" : "Active"} tone={rule.expired ? "ochre" : "ok"} size="sm" />
                </div>
                <p className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-ink-2 tabular-nums">
                  <span>Paid: {formatRouteUsdc(rule.spent)}</span>
                  <span className="font-medium text-ink">Left: {formatRouteUsdc(rule.remaining)}</span>
                  <span className="text-muted">
                    {rule.expired ? "Ended" : "Ends"} {formatUtcTimestamp(rule.expiresAt)}
                  </span>
                </p>
                {editing === rule.payee ? (
                  <PayeeEditor
                    rule={rule}
                    name={name}
                    nowUnix={nowUnix}
                    onAction={onAction}
                    onClose={() => onEdit(null)}
                  />
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant={rule.expired ? "primary" : "secondary"}
                      size="md"
                      onClick={() => onEdit(rule.payee)}
                    >
                      {rule.expired ? "Set new end date" : "Change limit"}
                    </Button>
                    <Button
                      variant="quiet"
                      size="md"
                      onClick={() => onAction({ kind: "remove_payee", payee: rule.payee, label: name })}
                    >
                      Remove
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
