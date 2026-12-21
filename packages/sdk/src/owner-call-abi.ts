import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import type { OwnerCall } from "oriel-account";

// Keep XDR on the SDK's Stellar SDK version. The generated binding uses a different major version.
export function encodeOwnerCall(call: OwnerCall): xdr.ScVal {
  const tag = xdr.ScVal.scvSymbol(call.tag);
  const address = (value: string) => new Address(value).toScVal();
  const i128 = (value: bigint) => nativeToScVal(value, { type: "i128" });
  const u64 = (value: bigint) => nativeToScVal(value, { type: "u64" });
  switch (call.tag) {
    case "OpenLoan":
      return xdr.ScVal.scvVec([tag, address(call.values[0]), i128(call.values[1]), i128(call.values[2])]);
    case "BorrowMore":
    case "AddCollateral":
    case "ReleaseCollateral":
    case "Repay":
    case "RepayAndClose":
      return xdr.ScVal.scvVec([tag, u64(call.values[0]), i128(call.values[1])]);
    case "TransferAsset":
      return xdr.ScVal.scvVec([tag, address(call.values[0]), address(call.values[1]), i128(call.values[2])]);
    case "ApproveAsset":
      return xdr.ScVal.scvVec([tag, address(call.values[0]), address(call.values[1]), i128(call.values[2]), nativeToScVal(call.values[3], { type: "u32" })]);
    case "WithdrawFree":
    case "SendStable":
    case "QueuePayment":
    case "StrategyDeposit":
    case "StrategyWithdraw":
      return xdr.ScVal.scvVec([tag, address(call.values[0]), i128(call.values[1])]);
    case "SetStrategyCap":
      return xdr.ScVal.scvVec([tag, address(call.values[0]), i128(call.values[1]), i128(call.values[2])]);
    case "SetAutopilotPolicy": {
      const { buffer, daily_cap, day_index, day_spent, enabled, helper, per_call, warning_bps } = call.values[0];
      return xdr.ScVal.scvVec([tag, nativeToScVal({ buffer, daily_cap, day_index, day_spent, enabled, helper, per_call, warning_bps }, { type: {
        buffer: ["symbol", "i128"], daily_cap: ["symbol", "i128"], day_index: ["symbol", "u64"], day_spent: ["symbol", "i128"],
        enabled: ["symbol", null], helper: ["symbol", "address"], per_call: ["symbol", "i128"], warning_bps: ["symbol", "u32"],
      } })]);
    }
    case "SetPasskey": {
      const { public_key, rp_id_hash } = call.values[0];
      return xdr.ScVal.scvVec([tag, nativeToScVal({ public_key, rp_id_hash }, { type: {
        public_key: ["symbol", "bytes"], rp_id_hash: ["symbol", "bytes"],
      } })]);
    }
    case "SetGuardian": {
      const { delay_secs, public_key, threshold } = call.values[0];
      return xdr.ScVal.scvVec([tag, nativeToScVal({ delay_secs, public_key, threshold }, { type: {
        delay_secs: ["symbol", "u64"], public_key: ["symbol", "bytes"], threshold: ["symbol", "i128"],
      } })]);
    }
    case "ClearPasskey":
    case "ClearGuardian":
      return xdr.ScVal.scvVec([tag]);
    default: {
      const exhaustive: never = call;
      throw new TypeError(`Unknown owner call: ${JSON.stringify(exhaustive)}`);
    }
  }
}
