import { Address, Asset, Keypair, nativeToScVal, scValToNative, StrKey, xdr } from "@stellar/stellar-sdk";

type SacAsset = { code: string; issuer: string; contractId: string };

export function accountKey(holder: string): xdr.LedgerKey {
  return xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(holder).xdrAccountId() }));
}

export function sacBalanceKey(asset: SacAsset, holder: string): xdr.LedgerKey {
  if (StrKey.isValidEd25519PublicKey(holder)) {
    return xdr.LedgerKey.trustline(new xdr.LedgerKeyTrustLine({
      accountId: Keypair.fromPublicKey(holder).xdrAccountId(),
      asset: new Asset(asset.code, asset.issuer).toTrustLineXdrObject(),
    }));
  }
  return xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: new Address(asset.contractId).toScAddress(),
    key: xdr.ScVal.scvVec([nativeToScVal("Balance", { type: "symbol" }), new Address(holder).toScVal()]),
    durability: xdr.ContractDataDurability.fromName("persistent"),
  }));
}

export function decodeSacBalance(entry: xdr.LedgerEntryData | undefined) {
  if (!entry) return { amount: null, authorized: false };
  if (entry.type === "trustline") {
    const line = entry.value;
    return { amount: line.balance, authorized: (line.flags & 1) !== 0 };
  }
  if (entry.type === "contractData") {
    const balance: unknown = scValToNative(entry.value.val);
    if (balance && typeof balance === "object" && "amount" in balance && "authorized" in balance
      && typeof balance.amount === "bigint" && typeof balance.authorized === "boolean") {
      return { amount: balance.amount, authorized: balance.authorized };
    }
  }
  throw new TypeError("Unexpected test token balance entry.");
}
