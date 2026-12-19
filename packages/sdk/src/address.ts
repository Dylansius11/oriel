import { Address, hash, StrKey, xdr } from "@stellar/stellar-sdk";
import type { ContractAddress, OwnerAddress } from "./domain.js";
import type { DeploymentManifest } from "./manifest.js";

/** Mirrors the factory's address_of view without RPC or account deployment. */
export function deriveOrielAddress(owner: OwnerAddress, manifest: DeploymentManifest): ContractAddress {
  const factory = manifest.contracts["oriel-factory"].contractId;
  if (!StrKey.isValidEd25519PublicKey(owner) || !StrKey.isValidContract(factory)) {
    throw new RangeError("Expected a Stellar G-address owner and C-address factory");
  }

  // SMART-CONTRACT.md section 5: hash the full owner ScVal XDR, including its tag.
  const salt = hash(new Address(owner).toScVal().toXDR());
  const contractIdPreimage = xdr.ContractIdPreimage.contractIdPreimageFromAddress(
    new xdr.ContractIdPreimageFromAddress({ address: new Address(factory).toScAddress(), salt }),
  );
  const networkId = hash(new TextEncoder().encode(manifest.networkPassphrase));
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({ networkId, contractIdPreimage }),
  );
  return StrKey.encodeContract(hash(preimage.toXDR()));
}
