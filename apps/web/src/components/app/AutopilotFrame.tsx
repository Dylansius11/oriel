"use client";

import { FIXTURE_AMOUNTS } from "../../content/fixtures";
import type { ArtManifest } from "../../lib/art-catalog";
import { formatUsdc } from "../../lib/format";
import { Art } from "../ui/Art";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { ClockIcon, LockIcon, ShieldIcon } from "../ui/Icons";
import { SimulatedBadge } from "../ui/SimulatedBadge";
import { StatusBadge } from "../ui/StatusBadge";

/**
 * SC-04 Autopilot (Tier 1 frame and empty state per docs/screens/app.md).
 */
export function AutopilotFrame({ manifest }: { manifest: ArtManifest }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
            Tier 1 module · Preview frame
          </p>
          <h2 className="mt-2 font-display text-[32px] sm:text-[44px] font-light text-ink leading-[1.04]">
            Rescue armed at 87% LTV
          </h2>
          <p className="mt-2 max-w-[58ch] text-[15px] text-ink-2">
            Autopilot Protect lets a restricted helper key repay from a dedicated USDC buffer if NAV
            dips while you are away. Policy changes lock automatically while any loan is active.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SimulatedBadge label="Tier 1 preview" size="md" />
          <StatusBadge status="closed" label="Not armed" />
        </div>
      </div>

      {/* Policy & Buffer summary */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-roman text-[10px] tracking-[0.2em] text-muted">
              Rescue trigger
            </span>
            <ShieldIcon size={16} className="text-gilt-600" />
          </div>
          <p className="font-ledger text-[30px] font-medium text-ink">87.00% LTV</p>
          <p className="text-[13px] text-ink-2">
            Triggers 300 bps below the 90.00% foreclosure threshold. Refused on stale NAV (
            <code className="font-ledger text-ink">RescueNotAllowed</code>).
          </p>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-roman text-[10px] tracking-[0.2em] text-muted">
              Target rescue buffer
            </span>
            <LockIcon size={16} className="text-gilt-600" />
          </div>
          <p className="font-ledger text-[30px] font-medium text-ink">
            {formatUsdc(FIXTURE_AMOUNTS.rescueBuffer, 0)}
          </p>
          <p className="text-[13px] text-ink-2">
            Earmarked inside your Oriel account. Helper key can only call market repay and add
            collateral (<code className="font-ledger text-ink">HelperScopeViolation</code>{" "}
            otherwise).
          </p>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-roman text-[10px] tracking-[0.2em] text-muted">
              Measured net carry
            </span>
            <ClockIcon size={16} className="text-gilt-600" />
          </div>
          <p className="font-ledger text-[30px] font-medium text-muted">No strategy active</p>
          <p className="text-[13px] text-ink-2">
            Allowed strategy caps and measured carry (strategy yield minus borrow interest) appear
            here once Tier 1 activates. No promised yield.
          </p>
        </Card>
      </div>

      {/* Empty rescue log + A18 bell-jar placeholder */}
      <Card className="flex flex-col items-center gap-6 py-8 text-center sm:flex-row sm:text-left">
        <div className="w-[144px] shrink-0">
          <Art id="A18" manifest={manifest} sizes="144px" />
        </div>
        <div className="space-y-2.5">
          <p className="font-roman text-[10px] tracking-[0.2em] text-gilt-600">
            Rescue & strategy log
          </p>
          <h3 className="font-editorial text-[26px] font-light text-ink">
            No autopilot rescues recorded yet.
          </h3>
          <p className="max-w-[54ch] text-[14px] leading-relaxed text-ink-2">
            Tier 0 core borrowing, lock refusals, NAV guards and atomic foreclosure are live on
            Stellar Testnet first. Autopilot Protect (F11) and Earn (F12) follow in Tier 1.
          </p>
          <div className="flex flex-wrap gap-3 pt-1 justify-center sm:justify-start">
            <Button href="/app/loan" variant="primary" size="sm">
              Inspect active loan
            </Button>
            <Button href="/app/proof" variant="ghost" size="sm">
              View Tier 0 receipts
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
