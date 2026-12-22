import type { WalletSession } from "@oriel/sdk";
import type {
  OwnerCallBuildResult,
  OwnerCallSignResult,
  OwnerCallSubmitResult,
  PreparedOwnerCall,
} from "@oriel/sdk/owner-call";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import {
  describeOwnerAction,
  formatStroopsXlm,
  getPreparedStrategyWithdrawal,
  isAutopilotActionKind,
  isRouteActionKind,
  normalizeDecimalInput,
  type OwnerActionRequest,
  OwnerCallController,
  type OwnerCallState,
} from "./owner-call-machine";
import { V03_FOUNDER } from "./v03-proofs";

const MOCK_SESSION: WalletSession = {
  owner: V03_FOUNDER.owner,
  walletId: "varial",
  networkPassphrase: "Test SDF Network ; September 2015",
};

const MOCK_PREPARED: PreparedOwnerCall = {
  kind: "ready",
  unsignedXdr: "AAAA_MOCK_UNSIGNED_XDR",
  account: V03_FOUNDER.account,
  result: 4n,
  simulatedLedger: 6359909,
  estimate: {
    totalFee: 42_180n,
    minResourceFee: 42_080n,
    instructions: 2_845_120,
    diskReadBytes: 4_620,
    writeBytes: 1_240,
  },
};

describe("OwnerCallController (LD-15 state machine)", () => {
  it("transitions idle -> building -> review(ready) -> signing -> submitting -> landed and invalidates queries", async () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const phases: string[] = [];

    const controller = new OwnerCallController({
      build: vi.fn(async (): Promise<OwnerCallBuildResult> => MOCK_PREPARED),
      sign: vi.fn(async (): Promise<OwnerCallSignResult> => ({
        kind: "signed",
        signedXdr: "AAAA_MOCK_SIGNED_XDR",
      })),
      submit: vi.fn(async (): Promise<OwnerCallSubmitResult> => ({
        kind: "landed",
        hash: "f9b013643cf4be3b8f5e1791967981430ff33d4d7faad7dd96b1d24753be26f0",
        ledger: 6359915,
        events: [
          {
            contractId: V03_FOUNDER.account,
            topics: ["OwnerCallExecuted", "open_loan"],
            data: null,
            ownerAction: "open_loan",
          },
        ],
      })),
      onLanded: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["oriel", "testnet", "account"] }),
          queryClient.invalidateQueries({ queryKey: ["oriel", "testnet", "position"] }),
          queryClient.invalidateQueries({ queryKey: ["oriel", "testnet", "nav"] }),
          queryClient.invalidateQueries({ queryKey: ["oriel", "testnet", "pool"] }),
        ]);
      },
    });

    controller.subscribe((next: OwnerCallState) => {
      phases.push(next.phase === "review" ? `review:${next.outcome}` : next.phase);
    });

    const built = await controller.simulate(MOCK_SESSION, {
      kind: "open_loan",
      asset: "CAN35HV6O3K7BRXEGCI3UFQYOZK5OCADSJ7EA6ZZZZ6M7OYK2GWFDXWR",
      pledge: "1200000",
      draw: "1000000",
    });
    expect(built.phase).toBe("review");

    const finalState = await controller.approveAndSubmit();
    expect(finalState.phase).toBe("landed");
    if (finalState.phase === "landed") {
      expect(finalState.ledger).toBe(6359915);
      expect(finalState.ownerAction).toBe("open_loan");
    }

    expect(phases).toEqual(["building", "review:ready", "signing", "submitting", "landed"]);
    expect(invalidateSpy).toHaveBeenCalledTimes(4);
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["oriel", "testnet", "account"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["oriel", "testnet", "position"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["oriel", "testnet", "nav"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["oriel", "testnet", "pool"] });
  });

  it("stops at review(refused) on LienActive #100 and never calls sign or submit", async () => {
    const signMock = vi.fn();
    const submitMock = vi.fn();

    const controller = new OwnerCallController({
      build: vi.fn(async (): Promise<OwnerCallBuildResult> => ({
        kind: "refused",
        stage: "simulate",
        refusal: {
          kind: "known",
          code: 100,
          name: "LienActive",
          contract: "oriel-account",
          humanTitle: "These shares are pledged",
          humanHint: "Repay and close the loan before moving its collateral.",
        },
      })),
      sign: signMock,
      submit: submitMock,
    });

    const state = await controller.simulate(MOCK_SESSION, {
      kind: "transfer_asset",
      asset: "CAN35HV6O3K7BRXEGCI3UFQYOZK5OCADSJ7EA6ZZZZ6M7OYK2GWFDXWR",
      to: MOCK_SESSION.owner,
      amount: "100000",
    });

    expect(state.phase).toBe("review");
    if (state.phase === "review" && state.outcome === "refused") {
      expect(state.refusal.code).toBe(100);
      expect(state.refusal.humanTitle).toBe("These shares are pledged");
      expect(state.refusal.humanHint).toContain("Repay and close");
    }
    expect(signMock).not.toHaveBeenCalled();
    expect(submitMock).not.toHaveBeenCalled();
  });

  it("handles wallet-rejected cleanly during signing without calling submit", async () => {
    const submitMock = vi.fn();

    const controller = new OwnerCallController({
      build: vi.fn(async () => MOCK_PREPARED),
      sign: vi.fn(async (): Promise<OwnerCallSignResult> => ({
        kind: "failed",
        stage: "sign",
        reason: "wallet-rejected",
        message: "The wallet did not approve signing this transaction.",
      })),
      submit: submitMock,
    });

    await controller.simulate(MOCK_SESSION, {
      kind: "repay",
      loanId: "2",
      amount: "250000",
    });
    const res = await controller.approveAndSubmit();

    expect(res.phase).toBe("failed");
    if (res.phase === "failed") {
      expect(res.stage).toBe("sign");
      expect(res.reason).toBe("wallet-rejected");
      expect(res.uncertain).toBe(false);
    }
    expect(submitMock).not.toHaveBeenCalled();
  });

  it("marks timeout and submission-unknown as uncertain while preserving the tx hash", async () => {
    const txHash = "c3e932dec764397929282ec2026453bcb8667456f8c5e09117803967e0ec17f1";
    const onLandedMock = vi.fn();

    for (const reason of ["timeout", "submission-unknown"] as const) {
      const controller = new OwnerCallController({
        build: vi.fn(async () => MOCK_PREPARED),
        sign: vi.fn(async () => ({ kind: "signed" as const, signedXdr: "SIGNED" })),
        submit: vi.fn(async (): Promise<OwnerCallSubmitResult> => ({
          kind: "failed",
          stage: "submit",
          reason,
          hash: txHash,
          message: "Confirmation timed out. Check this hash before retrying.",
        })),
        onLanded: onLandedMock,
      });

      await controller.simulate(MOCK_SESSION, {
        kind: "repay_and_close",
        loanId: "2",
        maxAmount: "1002500",
      });
      const res = await controller.approveAndSubmit();

      expect(res.phase).toBe("failed");
      if (res.phase === "failed") {
        expect(res.uncertain).toBe(true);
        expect(res.hash).toBe(txHash);
        expect(res.reason).toBe(reason);
      }
    }

    expect(onLandedMock).not.toHaveBeenCalled();
  });

  it("supports cancel before submit and discards late simulation results", async () => {
    const deferred: { resolve?: (res: OwnerCallBuildResult) => void } = {};

    const controller = new OwnerCallController({
      build: () =>
        new Promise<OwnerCallBuildResult>((resolve) => {
          deferred.resolve = resolve;
        }),
      sign: vi.fn(),
      submit: vi.fn(),
    });

    const pending = controller.simulate(MOCK_SESSION, {
      kind: "add_collateral",
      loanId: "2",
      amount: "50000",
    });

    expect(controller.getState().phase).toBe("building");
    expect(controller.cancel()).toBe(true);
    expect(controller.getState().phase).toBe("idle");

    deferred.resolve?.(MOCK_PREPARED);
    await pending;
    expect(controller.getState().phase).toBe("idle");
  });

  it("formats XLM stroop estimates and normalizes decimal display amounts", () => {
    expect(formatStroopsXlm(42_180n)).toBe("0.004218 XLM");
    expect(formatStroopsXlm(10_000_000n)).toBe("1 XLM");
    expect(normalizeDecimalInput("$1,000,000.50")).toBe("1000000.50");
  });

  it("describes all five Wave 2 Autopilot actions and reads withdrawal metadata", () => {
    const usdc = 10_000_000n;
    const arm = describeOwnerAction(
      {
        kind: "arm_protect",
        buffer: 4_000n * usdc,
        perCall: 2_000n * usdc,
        dailyCap: 4_000n * usdc,
        warningBps: 8700,
      },
      V03_FOUNDER.owner,
    );
    expect(arm.title).toBe("Arm Protect");
    expect(arm.amounts.some((a) => a.value.includes("4,000"))).toBe(true);
    expect(arm.amounts.some((a) => a.value === "87.00%")).toBe(true);
    expect(isAutopilotActionKind("arm_protect")).toBe(true);

    const disarm = describeOwnerAction({ kind: "disarm_protect" }, V03_FOUNDER.owner);
    expect(disarm.title).toBe("Disarm Protect");
    expect(isAutopilotActionKind("disarm_protect")).toBe(true);

    const limit = describeOwnerAction(
      {
        kind: "set_earn_limit",
        strategy: "safe-strategy",
        strategyName: "Safe",
        cap: 2_000n * usdc,
        totalCap: 2_000n * usdc,
      },
      V03_FOUNDER.owner,
    );
    expect(limit.title).toContain("Safe");
    expect(limit.summary).toContain("2,000");

    const dep = describeOwnerAction(
      {
        kind: "strategy_deposit",
        strategy: "safe-strategy",
        strategyName: "Safe",
        amount: 500n * usdc,
      },
      V03_FOUNDER.owner,
    );
    expect(dep.summary).toContain("simulated");

    const wd = describeOwnerAction(
      {
        kind: "strategy_withdraw",
        strategy: "zenex-strategy",
        strategyName: "Zenex",
        all: true,
      },
      V03_FOUNDER.owner,
    );
    expect(wd.title).toBe("Withdraw all from Zenex");

    const withMeta = {
      ...MOCK_PREPARED,
      withdrawal: {
        strategy: "CC5L7G3TVG6YATNHPEKDFHH4KD2HW3WEKA3BFEHUJZRFLTGJ5R5576T3",
        requested: 500n * usdc,
        fullExit: true,
        quotedValue: 500n * usdc,
        quoteLedger: 6379118,
      },
    };
    expect(getPreparedStrategyWithdrawal(withMeta)?.quoteLedger).toBe(6379118);
    expect(getPreparedStrategyWithdrawal(MOCK_PREPARED)).toBeNull();
  });

  it("describes all seven Route actions with their exact amounts", () => {
    const route = "CAVHCFFN2GVUNPXH26UCFGGZLPULR6NOD6WRGXLZYRMS3PRWTO6K3YAG";
    const payee = V03_FOUNDER.owner;
    const requests: OwnerActionRequest[] = [
      { kind: "create_route", predictedAddress: route },
      { kind: "set_payee", payee, cap: "250.5", expiresAt: 1_798_000_000 },
      { kind: "remove_payee", payee },
      { kind: "set_auto_repay", loanId: 2n, sweepBps: 5000 },
      { kind: "send_to_route", amount: "1000", routeAddress: route },
      { kind: "route_pay", to: payee, amount: "0.0000396" },
      {
        kind: "route_sweep",
        amountDisplay: "750.00 test USDC",
        loanId: 2n,
        debtBeforeDisplay: "750.00 test USDC",
        debtAfterDisplay: "0.00 test USDC",
        closesLoan: true,
      },
    ];
    const described = requests.map((request) => describeOwnerAction(request, V03_FOUNDER.owner));

    expect(described.map((d) => d.kind)).toEqual(requests.map((r) => r.kind));
    expect(requests.every((r) => isRouteActionKind(r.kind))).toBe(true);
    for (const d of described) {
      expect(d.title).not.toBe("");
      expect(d.summary).not.toBe("");
    }
    expect(described[1].amounts).toContainEqual({ label: "Total limit", value: "250.5 test USDC" });
    expect(described[5].amounts).toContainEqual({ label: "Amount", value: "0.0000396 test USDC" });
    expect(described[6].note).toContain("closes the loan");
  });
});
