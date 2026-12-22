import type { Refusal, WalletSession } from "@oriel/sdk";
import type {
  OwnerCallBuildResult,
  OwnerCallEvent,
  OwnerCallSignResult,
  OwnerCallSubmitResult,
  PreparedOwnerCall,
} from "@oriel/sdk/owner-call";
import type {
  ClawbackClock,
  ClockAction,
  Guardian,
  GuardianKey,
  GuardianKeyImportFailure,
  QueuedPayment,
  SafeguardsRefusal,
  SafeguardsResult,
  TimedStatus,
  TouchstoneInput,
  TouchstonePool,
  TouchstoneResult,
  TouchstoneStatus,
} from "@oriel/sdk/safeguards";

export type {
  ClawbackClock,
  ClockAction,
  Guardian,
  GuardianKey,
  GuardianKeyImportFailure,
  QueuedPayment,
  SafeguardsRefusal,
  SafeguardsResult,
  TimedStatus,
  TouchstoneInput,
  TouchstonePool,
  TouchstoneResult,
  TouchstoneStatus,
};

export type TouchstonePoolWithLimits = Extract<TouchstoneStatus, { enabled: true }>["pools"][number];

export interface ClawbackSimulateResult {
  actionId: string;
  outcome: "ready" | "refused" | "failed";
  code?: number;
  name?: string;
  ledger?: number;
  message: string;
}

export type SafeguardActionRequest =
  | {
      kind: "set_guardian";
      publicKey: Uint8Array;
      threshold: string;
      delaySeconds: number;
      fingerprint: string;
    }
  | { kind: "clear_guardian" }
  | { kind: "queue_payment"; to: string; amount: string; waitsInQueue: boolean; delaySeconds: number }
  | {
      kind: "cancel_payment";
      account: string;
      id: string;
      amountDisplay: string;
      guardianKey: GuardianKey;
    }
  | { kind: "execute_payment"; account: string; id: string; amountDisplay: string; recipient: string };

export interface SafeguardActionDescriptor {
  kind: SafeguardActionRequest["kind"];
  title: string;
  summary: string;
  amounts: ReadonlyArray<{ label: string; value: string }>;
  owner: string;
  note?: string;
}

export type SafeguardCallState =
  | { phase: "idle" }
  | { phase: "building"; descriptor: SafeguardActionDescriptor }
  | {
      phase: "review";
      outcome: "ready";
      descriptor: SafeguardActionDescriptor;
      prepared: PreparedOwnerCall;
    }
  | {
      phase: "review";
      outcome: "refused";
      descriptor: SafeguardActionDescriptor;
      refusal: Refusal;
    }
  | {
      phase: "review";
      outcome: "failed";
      descriptor: SafeguardActionDescriptor;
      stage: "build" | "simulate";
      reason: string;
      message: string;
    }
  | {
      phase: "signing";
      descriptor: SafeguardActionDescriptor;
      prepared: PreparedOwnerCall;
    }
  | {
      phase: "submitting";
      descriptor: SafeguardActionDescriptor;
      prepared: PreparedOwnerCall;
    }
  | {
      phase: "landed";
      descriptor: SafeguardActionDescriptor;
      prepared: PreparedOwnerCall;
      hash: string;
      ledger: number;
      events: readonly OwnerCallEvent[];
      ownerAction: string | null;
    }
  | {
      phase: "failed";
      descriptor: SafeguardActionDescriptor;
      prepared: PreparedOwnerCall;
      stage: "sign" | "submit";
      reason: string;
      message: string;
      hash?: string;
      ledger?: number;
      refusal?: Refusal;
      uncertain: boolean;
    };

export interface SafeguardCallBindings {
  build: (session: WalletSession, request: SafeguardActionRequest) => Promise<OwnerCallBuildResult>;
  sign: (prepared: PreparedOwnerCall) => Promise<OwnerCallSignResult>;
  submit: (signedXdr: string) => Promise<OwnerCallSubmitResult>;
  onLanded?: (result: Extract<SafeguardCallState, { phase: "landed" }>) => void | Promise<void>;
}
