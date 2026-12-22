import type { WalletSession } from "@oriel/sdk";
import { formatUnits, parseUnits, shortenAddress } from "../../format";
import type {
  ClockAction,
  GuardianKey,
  QueuedPayment,
  SafeguardActionDescriptor,
  SafeguardActionRequest,
  SafeguardCallBindings,
  SafeguardCallState,
  TimedStatus,
  TouchstonePoolWithLimits,
  TouchstoneStatus,
} from "./types";

const SCALE_7 = 10_000_000n;
const BPS_DENOM = 10_000n;

export interface CountdownView {
  remainingSeconds: number;
  isReady: boolean;
  formatted: string;
}

/**
 * Computes a countdown strictly from the chain's executeAfter unix timestamp (in seconds)
 * against the current unix time. Never derives countdowns from page-load elapsed time.
 */
export function computeChainCountdown(executeAfterUnix: number, nowUnix: number): CountdownView {
  const remaining = Math.max(0, Math.floor(executeAfterUnix - nowUnix));
  if (remaining === 0) {
    return {
      remainingSeconds: 0,
      isReady: true,
      formatted: "00:00:00",
    };
  }

  const days = Math.floor(remaining / 86_400);
  const hours = Math.floor((remaining % 86_400) / 3_600);
  const minutes = Math.floor((remaining % 3_600) / 60);
  const seconds = remaining % 60;

  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  const formatted = days > 0 ? `${days}d ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
  return {
    remainingSeconds: remaining,
    isReady: false,
    formatted,
  };
}

export function formatUtcTimestamp(unixSeconds: number): string {
  if (!Number.isFinite(unixSeconds) || unixSeconds <= 0) return "Unknown time";
  const iso = new Date(unixSeconds * 1000).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`;
}

export function formatDelayDuration(delaySeconds: number): string {
  if (delaySeconds <= 0) return "0 seconds";
  if (delaySeconds % 86_400 === 0) {
    const days = delaySeconds / 86_400;
    return days === 1 ? "24 hours" : `${days} days`;
  }
  if (delaySeconds % 3_600 === 0) {
    const hours = delaySeconds / 3_600;
    return hours === 1 ? "1 hour" : `${hours} hours`;
  }
  if (delaySeconds % 60 === 0) {
    const mins = delaySeconds / 60;
    return mins === 1 ? "1 minute" : `${mins} minutes`;
  }
  return `${delaySeconds} seconds`;
}

/**
 * Formats long sha256:... guardian key fingerprints concisely so they never overflow on 375px screens.
 */
export function formatFingerprintShort(fingerprint: string): string {
  if (fingerprint.startsWith("sha256:") && fingerprint.length > 20) {
    const hex = fingerprint.slice(7);
    return `sha256:${hex.slice(0, 8)}...${hex.slice(-6)}`;
  }
  if (fingerprint.length > 22) {
    return `${fingerprint.slice(0, 10)}...${fingerprint.slice(-6)}`;
  }
  return fingerprint;
}

export function guardianFileSlug(fingerprint: string): string {
  const clean = fingerprint.replace(/^sha256:/, "").replace(/[^a-zA-Z0-9_-]/g, "");
  return (clean.slice(0, 12) || "key").toLowerCase();
}

/**
 * Derives display status for a Clawback Clock action using chain executeAfter timestamp.
 * Executed and cancelled actions are terminal.
 */
export function deriveClawbackStatus(
  action: Pick<ClockAction, "status" | "executeAfter">,
  nowUnix: number,
): TimedStatus {
  if (action.status === "executed" || action.status === "cancelled") {
    return action.status;
  }
  if (action.status === "ready" || nowUnix >= action.executeAfter) {
    return "ready";
  }
  return "waiting";
}

/**
 * Derives display status for a Guardian queued payment using chain executeAfter timestamp.
 */
export function deriveQueuedPaymentStatus(
  item: Pick<QueuedPayment, "status" | "executeAfter">,
  nowUnix: number,
): TimedStatus {
  if (item.status === "executed" || item.status === "cancelled") {
    return item.status;
  }
  if (item.status === "ready" || nowUnix >= item.executeAfter) {
    return "ready";
  }
  return "waiting";
}

export interface DecodedSafeguardRule {
  code: number;
  name: string;
  headline: string;
  plainRule: string;
}

export function decodeTouchstoneRefusal(code: number, fallbackName?: string): DecodedSafeguardRule {
  switch (code) {
    case 600:
      return {
        code: 600,
        name: "DepthTooThin",
        headline: "Pool is too thin",
        plainRule: "The selected market pool does not hold enough USDC depth to trust its spot price.",
      };
    case 601:
      return {
        code: 601,
        name: "OutsideNavBand",
        headline: "Price is outside the NAV band",
        plainRule: "The market spot price sits too far from the issuer NAV, so the contract rejected it.",
      };
    case 602:
      return {
        code: 602,
        name: "NavStale",
        headline: "Price or NAV is too old",
        plainRule: "Either the issuer NAV or the signed market quote has expired.",
      };
    case 603:
      return {
        code: 603,
        name: "SignatureInvalid",
        headline: "Quote signature refused",
        plainRule: "The quote signer did not match the key registered on touchstone-guard.",
      };
    case 606:
      return {
        code: 606,
        name: "PoolNotRegistered",
        headline: "Pool is not registered",
        plainRule: "This pool id is not configured in touchstone-guard.",
      };
    case 607:
      return {
        code: 607,
        name: "InvalidAmount",
        headline: "Invalid price or depth",
        plainRule: "The requested spot price or pool depth is outside contract bounds.",
      };
    default:
      return {
        code,
        name: fallbackName || "ContractError",
        headline: "Refused by contract",
        plainRule: `touchstone-guard returned contract error #${code}.`,
      };
  }
}

export function decodeClawbackRefusal(code: number, fallbackName?: string): DecodedSafeguardRule {
  switch (code) {
    case 701:
      return {
        code: 701,
        name: "DelayNotElapsed",
        headline: "24-hour Clawback Clock still running",
        plainRule: "The issuer cannot execute this action until the mandatory waiting period ends.",
      };
    case 703:
      return {
        code: 703,
        name: "ActionNotPending",
        headline: "Action is no longer pending",
        plainRule: "This announced action was already executed or cancelled.",
      };
    case 702:
      return {
        code: 702,
        name: "ActionNotFound",
        headline: "Action not found",
        plainRule: "No announced issuer action exists for this identifier.",
      };
    default:
      return {
        code,
        name: fallbackName || "IssuerGateError",
        headline: "Refused by issuer-gate",
        plainRule: `issuer-gate returned contract error #${code}.`,
      };
  }
}

export type TouchstoneModeState =
  | {
      kind: "recorded";
      reason: string;
      canQueryLive: false;
    }
  | {
      kind: "live";
      navPrice: string;
      navUnits: bigint;
      pools: ReadonlyArray<TouchstonePoolWithLimits>;
      canQueryLive: true;
    };

/**
 * Guarantees that when /api/touchstone is disabled, missing, or returns no pools,
 * the UI stays in explicit recorded mode and never pretends to be live.
 */
export function resolveTouchstoneMode(
  config: TouchstoneStatus | null,
  errorMessage?: string | null,
): TouchstoneModeState {
  if (!config?.enabled) {
    return {
      kind: "recorded",
      reason:
        config && !config.enabled
          ? config.reason
          : errorMessage || "Live price check is disabled until the testnet quote signer and pool limits are configured.",
      canQueryLive: false,
    };
  }

  const navUnits = parseUnits(config.navPrice, 7);
  if (navUnits === null || navUnits <= 0n || config.pools.length === 0) {
    return {
      kind: "recorded",
      reason: "Live Touchstone config is incomplete; showing recorded receipts instead.",
      canQueryLive: false,
    };
  }

  return {
    kind: "live",
    navPrice: config.navPrice,
    navUnits,
    pools: config.pools,
    canQueryLive: true,
  };
}

export interface TouchstoneScaleGeometry {
  minUnits: bigint;
  maxUnits: bigint;
  navUnits: bigint;
  bandLowUnits: bigint;
  bandHighUnits: bigint;
  navPercent: number;
  bandLeftPercent: number;
  bandWidthPercent: number;
}

/**
 * Computes exact integer bounds for the Touchstone horizontal price scale
 * given the issuer NAV and the pool's allowed band in basis points.
 */
export function computeTouchstoneScale(
  navUnits: bigint,
  maxBandBps: number,
): TouchstoneScaleGeometry {
  const safeNav = navUnits > 0n ? navUnits : SCALE_7;
  const bandBps = BigInt(Math.max(1, Math.min(5000, Math.round(maxBandBps))));
  const halfSpanBps = BigInt(Math.max(Number(bandBps) * 3, 600));

  const minUnits = (safeNav * (BPS_DENOM - halfSpanBps)) / BPS_DENOM;
  const maxUnits = (safeNav * (BPS_DENOM + halfSpanBps)) / BPS_DENOM;
  const bandLowUnits = (safeNav * (BPS_DENOM - bandBps)) / BPS_DENOM;
  const bandHighUnits = (safeNav * (BPS_DENOM + bandBps)) / BPS_DENOM;

  const span = maxUnits - minUnits;
  const toPct = (v: bigint) => {
    if (span <= 0n) return 50;
    const clamped = v < minUnits ? minUnits : v > maxUnits ? maxUnits : v;
    return Number(((clamped - minUnits) * 10_000n) / span) / 100;
  };

  const bandLeftPercent = toPct(bandLowUnits);
  const bandRightPercent = toPct(bandHighUnits);

  return {
    minUnits,
    maxUnits,
    navUnits: safeNav,
    bandLowUnits,
    bandHighUnits,
    navPercent: toPct(safeNav),
    bandLeftPercent,
    bandWidthPercent: Math.max(1, bandRightPercent - bandLeftPercent),
  };
}

export function priceUnitsToPercent(units: bigint, scale: TouchstoneScaleGeometry): number {
  const span = scale.maxUnits - scale.minUnits;
  if (span <= 0n) return 50;
  const clamped = units < scale.minUnits ? scale.minUnits : units > scale.maxUnits ? scale.maxUnits : units;
  return Number(((clamped - scale.minUnits) * 10_000n) / span) / 100;
}

export function formatUnitsPlain7(units: bigint): string {
  const abs = units < 0n ? -units : units;
  const whole = abs / SCALE_7;
  const frac = (abs % SCALE_7).toString().padStart(7, "0").replace(/0+$/, "");
  return frac ? `${whole.toString()}.${frac}` : whole.toString();
}

export function formatUnitsDisplay4(units: bigint): string {
  return formatUnits(units, { decimals: 7, maxFractionDigits: 4 });
}

/**
 * Pure gating check for Guardian Step 2 (setting or changing the Guardian).
 * Step 2 MUST stay closed until the guardian key file has been downloaded AND
 * account loan, Guardian, and queue reads have succeeded cleanly.
 */
export function canUnlockGuardianStep2(params: {
  hasGeneratedKey: boolean;
  hasDownloadedKey: boolean;
  hasOpenLoan: boolean;
  hasPendingQueue: boolean;
  readsUncertain?: boolean;
}): { unlocked: boolean; reason: string | null } {
  if (params.readsUncertain) {
    return {
      unlocked: false,
      reason:
        "Waiting for loan, Guardian, and payment queue reads to succeed before changing the Guardian.",
    };
  }
  if (params.hasOpenLoan) {
    return {
      unlocked: false,
      reason: "An active loan is open. Repay and close the loan before setting or changing a Guardian.",
    };
  }
  if (params.hasPendingQueue) {
    return {
      unlocked: false,
      reason: "A queued payment is still pending. Execute or cancel it before changing the Guardian.",
    };
  }
  if (!params.hasGeneratedKey) {
    return {
      unlocked: false,
      reason: "Create your guardian key file in Step 1 first.",
    };
  }
  if (!params.hasDownloadedKey) {
    return {
      unlocked: false,
      reason: "Download the guardian key file before continuing to Step 2.",
    };
  }
  return { unlocked: true, reason: null };
}

/**
 * Pure gating check for removing an active Guardian.
 * Refuses to offer removal while loan, Guardian, or payment queue reads are loading or failed.
 */
export function canRemoveGuardianRule(params: {
  guardianActive: boolean;
  hasOpenLoan: boolean;
  hasPendingQueue: boolean;
  canExecuteLive: boolean;
  readsUncertain: boolean;
}): { allowed: boolean; reason: string | null } {
  if (!params.guardianActive) {
    return { allowed: false, reason: "Guardian is not active." };
  }
  if (params.readsUncertain) {
    return {
      allowed: false,
      reason: "Verify loan, Guardian, and queue status before removing",
    };
  }
  if (params.hasOpenLoan) {
    return { allowed: false, reason: "Repay open loan before removing" };
  }
  if (params.hasPendingQueue) {
    return { allowed: false, reason: "Clear queued payments before removing" };
  }
  if (!params.canExecuteLive) {
    return { allowed: false, reason: "Connect live wallet to remove" };
  }
  return { allowed: true, reason: null };
}

export type QueueDisplayState = "loading" | "error" | "empty" | "items";

/**
 * Resolves payment queue UI state so a failed read never falls through to the empty state.
 */
export function resolveQueueDisplayState(params: {
  loading: boolean;
  error: string | null | undefined;
  count: number;
}): QueueDisplayState {
  if (params.loading) return "loading";
  if (params.error) return "error";
  return params.count === 0 ? "empty" : "items";
}

export function classifyGuardianPayment(
  amountUnits: bigint,
  thresholdUnits: bigint,
): { waitsInQueue: boolean; explanation: string } {
  if (amountUnits <= 0n) {
    return {
      waitsInQueue: false,
      explanation: "Enter a USDC amount greater than zero.",
    };
  }
  if (amountUnits >= thresholdUnits) {
    return {
      waitsInQueue: true,
      explanation: "At or above your threshold. This payment enters the queue and waits for the delay.",
    };
  }
  return {
    waitsInQueue: false,
    explanation: "Under your threshold. This payment does not wait and can be executed right away.",
  };
}

/**
 * Overwrites secret key bytes in memory immediately after use.
 */
export function wipeGuardianKey(key: GuardianKey | null | undefined): void {
  if (!key) return;
  key.secretKey.fill(0);
}

/**
 * Single-flight gate for Touchstone POST requests so only one check can be in flight at once,
 * and checks are only fired on release (never during continuous drag).
 */
export class TouchstoneReleaseGate {
  private inFlight = false;
  private requestCount = 0;

  isInFlight(): boolean {
    return this.inFlight;
  }

  getRequestCount(): number {
    return this.requestCount;
  }

  async run<T>(task: () => Promise<T>): Promise<{ executed: true; value: T } | { executed: false }> {
    if (this.inFlight) {
      return { executed: false };
    }
    this.inFlight = true;
    this.requestCount += 1;
    try {
      const value = await task();
      return { executed: true, value };
    } finally {
      this.inFlight = false;
    }
  }
}

export function describeSafeguardAction(
  request: SafeguardActionRequest,
  owner: string,
): SafeguardActionDescriptor {
  switch (request.kind) {
    case "set_guardian":
      return {
        kind: request.kind,
        title: "Activate Guardian",
        summary: `Require outgoing USDC payments of ${request.threshold} USDC or more to wait ${formatDelayDuration(request.delaySeconds)}.`,
        amounts: [
          { label: "Threshold", value: `${request.threshold} test USDC` },
          { label: "Waiting period", value: formatDelayDuration(request.delaySeconds) },
          { label: "Guardian key", value: formatFingerprintShort(request.fingerprint) },
        ],
        owner,
        note: "Only outgoing USDC is covered. Your owner wallet can remove this rule anytime while no loan is open and no payment is queued.",
      };
    case "clear_guardian":
      return {
        kind: request.kind,
        title: "Remove Guardian",
        summary: "Disable the Guardian delay rule on your Oriel account immediately.",
        amounts: [{ label: "Rule change", value: "Remove Guardian" }],
        owner,
        note: "Allowed only when no loan is open and no payment is pending in the queue.",
      };
    case "queue_payment":
      return {
        kind: request.kind,
        title: request.waitsInQueue ? "Queue USDC payment" : "Create immediate USDC payment",
        summary: request.waitsInQueue
          ? `Queue ${request.amount} test USDC to ${shortenAddress(request.to, 7, 5)}. It will wait ${formatDelayDuration(request.delaySeconds)} before execution.`
          : `Submit ${request.amount} test USDC to ${shortenAddress(request.to, 7, 5)}. Because it is under your threshold, it does not wait and can be executed immediately.`,
        amounts: [
          { label: "Amount", value: `${request.amount} test USDC` },
          { label: "Recipient", value: shortenAddress(request.to, 7, 5) },
          {
            label: "Waiting rule",
            value: request.waitsInQueue ? formatDelayDuration(request.delaySeconds) : "Immediate (under threshold)",
          },
        ],
        owner,
      };
    case "cancel_payment":
      return {
        kind: request.kind,
        title: `Cancel queued payment #${request.id}`,
        summary: `Submit the guardian key signature to cancel queued payment #${request.id} (${request.amountDisplay}) before the delay expires.`,
        amounts: [
          { label: "Payment", value: `#${request.id}` },
          { label: "Amount", value: request.amountDisplay },
          { label: "Guardian key", value: formatFingerprintShort(request.guardianKey.fingerprint) },
        ],
        owner,
        note: "Your connected wallet only pays the Stellar network fee. The loaded guardian key signs the cancellation locally.",
      };
    case "execute_payment":
      return {
        kind: request.kind,
        title: `Execute queued payment #${request.id}`,
        summary: `Release ${request.amountDisplay} to ${shortenAddress(request.recipient, 7, 5)} now that the waiting period has ended.`,
        amounts: [
          { label: "Payment", value: `#${request.id}` },
          { label: "Amount", value: request.amountDisplay },
          { label: "Recipient", value: shortenAddress(request.recipient, 7, 5) },
        ],
        owner,
      };
  }
}

const UNCERTAIN_SUBMIT_REASONS = new Set(["timeout", "submission-unknown", "rpc-busy"]);

/**
 * Pure state machine for Guardian wallet actions matching OwnerCallController:
 * idle -> building -> review (ready | refused | failed) -> signing -> submitting -> landed | failed
 */
export class SafeguardCallController {
  private state: SafeguardCallState = { phase: "idle" };
  private seq = 0;
  private listeners = new Set<(next: SafeguardCallState) => void>();

  constructor(private readonly bindings: SafeguardCallBindings) {}

  getState(): SafeguardCallState {
    return this.state;
  }

  subscribe(listener: (next: SafeguardCallState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private setState(next: SafeguardCallState) {
    this.state = next;
    for (const listener of this.listeners) {
      listener(next);
    }
  }

  cancel(): boolean {
    if (this.state.phase === "submitting") return false;
    this.seq += 1;
    this.setState({ phase: "idle" });
    return true;
  }

  async simulate(session: WalletSession, request: SafeguardActionRequest): Promise<SafeguardCallState> {
    const runSeq = ++this.seq;
    const descriptor = describeSafeguardAction(request, session.owner);
    this.setState({ phase: "building", descriptor });

    let built: Awaited<ReturnType<SafeguardCallBindings["build"]>>;
    try {
      built = await this.bindings.build(session, request);
    } finally {
      // Wipe guardian key secret bytes immediately after local signing/build finishes.
      if (request.kind === "cancel_payment") {
        wipeGuardianKey(request.guardianKey);
      }
    }

    if (runSeq !== this.seq) return this.state;

    if (built.kind === "ready") {
      this.setState({ phase: "review", outcome: "ready", descriptor, prepared: built });
    } else if (built.kind === "refused") {
      this.setState({ phase: "review", outcome: "refused", descriptor, refusal: built.refusal });
    } else {
      this.setState({
        phase: "review",
        outcome: "failed",
        descriptor,
        stage: built.stage,
        reason: built.reason,
        message: built.message,
      });
    }
    return this.state;
  }

  async approveAndSubmit(): Promise<SafeguardCallState> {
    const current = this.state;
    if (current.phase !== "review" || current.outcome !== "ready") {
      return current;
    }

    const runSeq = ++this.seq;
    const { descriptor, prepared } = current;
    this.setState({ phase: "signing", descriptor, prepared });

    const signed = await this.bindings.sign(prepared);
    if (runSeq !== this.seq) return this.state;

    if (signed.kind !== "signed") {
      this.setState({
        phase: "failed",
        descriptor,
        prepared,
        stage: "sign",
        reason: signed.reason,
        message: signed.message,
        uncertain: false,
      });
      return this.state;
    }

    this.setState({ phase: "submitting", descriptor, prepared });
    const submitted = await this.bindings.submit(signed.signedXdr);

    if (submitted.kind === "landed") {
      const ownerAction =
        submitted.events.find((ev) => typeof ev.ownerAction === "string")?.ownerAction ?? null;
      const landedState: Extract<SafeguardCallState, { phase: "landed" }> = {
        phase: "landed",
        descriptor,
        prepared,
        hash: submitted.hash,
        ledger: submitted.ledger,
        events: submitted.events,
        ownerAction,
      };
      this.setState(landedState);
      await this.bindings.onLanded?.(landedState);
      return landedState;
    }

    if (submitted.kind === "refused") {
      const refusedFail: SafeguardCallState = {
        phase: "failed",
        descriptor,
        prepared,
        stage: "submit",
        reason: submitted.refusal.name,
        message: submitted.refusal.humanTitle,
        hash: submitted.hash,
        ledger: submitted.ledger,
        refusal: submitted.refusal,
        uncertain: false,
      };
      this.setState(refusedFail);
      return refusedFail;
    }

    const failedState: SafeguardCallState = {
      phase: "failed",
      descriptor,
      prepared,
      stage: "submit",
      reason: submitted.reason,
      message: submitted.message,
      hash: submitted.hash,
      ledger: submitted.ledger,
      uncertain: UNCERTAIN_SUBMIT_REASONS.has(submitted.reason),
    };
    this.setState(failedState);
    return failedState;
  }
}
