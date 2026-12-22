"use client";

import { useState } from "react";
import { formatRoutePlain7 } from "../../../lib/data/route/logic";
import { isValidStellarAddress } from "../../../lib/data/route/storage";
import type { RouteActionRequest, TestPayee } from "../../../lib/data/route/types";
import { parseUnits } from "../../../lib/format";
import { Button } from "../../ui/Button";
import { chipClass, DEFAULT_EXPIRY_SECONDS, EndDatePicker, INPUT_CLASS, StepHead } from "./RouteFields";

export function RouteAllowPayeeForm({
  initialAddress,
  testPayees,
  labelFor,
  nowUnix,
  onAction,
  onClose,
  closable,
}: {
  initialAddress: string;
  testPayees: readonly TestPayee[];
  labelFor: (address: string) => string;
  nowUnix: number;
  onAction: (request: RouteActionRequest) => void;
  onClose: () => void;
  closable: boolean;
}) {
  const [address, setAddress] = useState(initialAddress);
  const [cap, setCap] = useState("1000");
  const [duration, setDuration] = useState(DEFAULT_EXPIRY_SECONDS);

  const trimmed = address.trim();
  const addressBad = trimmed.length > 0 && !isValidStellarAddress(trimmed);
  const parsedCap = parseUnits(cap, 7);
  const capBad = parsedCap === null || parsedCap <= 0n;
  const valid = isValidStellarAddress(trimmed) && !capBad;

  return (
    <form
      className="space-y-4 p-4 sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid || parsedCap === null) return;
        onAction({
          kind: "set_payee",
          payee: trimmed,
          cap: formatRoutePlain7(parsedCap),
          expiresAt: nowUnix + duration,
          label: labelFor(trimmed),
        });
        onClose();
      }}
    >
      <StepHead
        title="STEP 3 OF 3 . ALLOW A PAYEE"
        aside={
          closable && (
            <Button variant="quiet" size="md" onClick={onClose}>
              Close
            </Button>
          )
        }
      />

      <div className="space-y-1.5">
        <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
          Test accounts that can receive test USDC
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {testPayees.map((tp) => (
            <button
              key={tp.address}
              type="button"
              aria-pressed={trimmed === tp.address}
              onClick={() => setAddress(tp.address)}
              className={chipClass(trimmed === tp.address)}
            >
              {tp.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <div className="space-y-1 lg:col-span-5">
          <label htmlFor="route-payee-addr" className="block font-mono-label text-muted">
            PAYEE ADDRESS
          </label>
          <input
            id="route-payee-addr"
            type="text"
            // biome-ignore lint/a11y/noAutofocus: opened from "Allow payee" lower on the page
            autoFocus={closable}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            aria-invalid={addressBad || undefined}
            aria-describedby="route-payee-addr-help"
            placeholder="G... or C..."
            className={INPUT_CLASS}
          />
          <p
            id="route-payee-addr-help"
            className={addressBad ? "font-mono text-[10.5px] text-oxblood" : "font-mono text-[10.5px] text-muted"}
          >
            {addressBad
              ? "Enter a 56-character Stellar G... or C... address."
              : "Pick a test account or paste an address."}
          </p>
        </div>

        <div className="space-y-1 lg:col-span-3">
          <label htmlFor="route-payee-cap" className="block font-mono-label text-muted">
            TOTAL LIMIT
          </label>
          <input
            id="route-payee-cap"
            type="text"
            inputMode="decimal"
            value={cap}
            onChange={(e) => setCap(e.target.value)}
            aria-invalid={capBad || undefined}
            aria-describedby="route-payee-cap-help"
            className={INPUT_CLASS}
          />
          <p
            id="route-payee-cap-help"
            className={capBad ? "font-mono text-[10.5px] text-oxblood" : "font-mono text-[10.5px] text-ink-2"}
          >
            {capBad
              ? "Enter an amount above zero."
              : "Test USDC across all payments together, not per payment."}
          </p>
        </div>

        <div className="lg:col-span-4">
          <EndDatePicker value={duration} onChange={setDuration} nowUnix={nowUnix} />
        </div>
      </div>

      <Button variant="primary" size="md" type="submit" disabled={!valid}>
        Allow payee (1 signature)
      </Button>
    </form>
  );
}

