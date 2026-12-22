import { Address, hash, StrKey, xdr } from "@stellar/stellar-sdk";
import receipts from "../../../deployments/testnet-tier2-receipts.json" with { type: "json" };
import { manifest } from "./transaction-build.js";

/** The installed oriel-route wasm that every Route must run. */
export const routeWasmHash = receipts.wasmHashes["oriel-route"];
export const routeExecutable = xdr.ContractExecutable.contractExecutableWasm(
  new xdr.Hash(Uint8Array.from({ length: 32 }, (_, index) => Number.parseInt(routeWasmHash.slice(index * 2, index * 2 + 2), 16))),
);

const encoder = new TextEncoder();
const salt = hash(encoder.encode("oriel-route-v1"));
const networkId = hash(encoder.encode(manifest.networkPassphrase));

function routePreimage(owner: string): xdr.ContractIdPreimage {
  if (!StrKey.isValidEd25519PublicKey(owner)) throw new RangeError("Expected a Stellar G-address owner.");
  return xdr.ContractIdPreimage.contractIdPreimageFromAddress(
    new xdr.ContractIdPreimageFromAddress({ address: new Address(owner).toScAddress(), salt }),
  );
}

/** The one Route of a wallet: the wallet deploys it with a fixed salt, so no RPC or registry is needed. */
export function routeAddressFor(owner: string): string {
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({ networkId, contractIdPreimage: routePreimage(owner) }),
  );
  return StrKey.encodeContract(hash(preimage.toXDR()));
}

/** The only create-contract call this SDK builds or submits for a wallet. */
export function routeCreateArgs(owner: string): xdr.CreateContractArgsV2 {
  const entry = (key: string, address: string) =>
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val: new Address(address).toScVal() });
  return new xdr.CreateContractArgsV2({
    contractIdPreimage: routePreimage(owner),
    executable: routeExecutable,
    // RouteInit: a contract struct is a map with its field names in sorted order.
    constructorArgs: [xdr.ScVal.scvMap([
      entry("market", manifest.contracts["oriel-market"].contractId),
      entry("owner", owner),
      entry("stablecoin", manifest.assets.usdc.contractId),
    ])],
  });
}
