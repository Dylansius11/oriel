import "server-only";

import { setTimeout as delay } from "node:timers/promises";
import { decodeSimulationRefusal } from "@oriel/sdk";
import type { DemoFailed, DemoRefused } from "@oriel/sdk/demo";
import { type Account, Address, authorizeEntry, type Keypair, Networks, rpc, type Transaction, TransactionBuilder, type xdr } from "@stellar/stellar-sdk";

type MutationFailure = DemoFailed | DemoRefused;

type Prepared = {
  kind: "ready";
  raw: Transaction;
  simulation: rpc.Api.SimulateTransactionSuccessResponse & { result: rpc.Api.SimulateHostFunctionResult };
};

type Landed = { kind: "landed"; hash: string; ledger: number; returnValue?: xdr.ScVal };

const locks = new Map<string, Promise<void>>();

/** Hold all participating signer queues from sequence lookup to confirmation. */
export async function withDemoAccounts<T>(accounts: string[], work: () => Promise<T>): Promise<T> {
  const keys = [...new Set(accounts)];
  const previous = keys.map((key) => locks.get(key));
  const { promise: held, resolve: unlock } = Promise.withResolvers<void>();
  for (const key of keys) locks.set(key, held);
  try {
    await Promise.all(previous);
    return await work();
  } finally {
    unlock();
    for (const key of keys) if (locks.get(key) === held) locks.delete(key);
  }
}

function failure(message: string): DemoFailed {
  return { kind: "failed", message };
}

function simulationFailure(diagnostics: Parameters<typeof decodeSimulationRefusal>[0], message: string): MutationFailure {
  const refused = decodeSimulationRefusal(diagnostics);
  if (refused?.code === 401) return { kind: "refused", code: 401, name: "StepTooLarge" };
  return failure(refused?.kind === "known" ? refused.humanTitle : message);
}

export async function prepareDemoTransaction(
  server: rpc.Server,
  source: string | Account,
  operation: xdr.Operation,
): Promise<Prepared | MutationFailure> {
  const account = typeof source === "string" ? await server.getAccount(source) : source;
  const raw = new TransactionBuilder(account, { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(operation)
    .setTimeout(60)
    .build();
  const simulation = await server.simulateTransaction(raw, undefined, "record");
  if (rpc.Api.isSimulationError(simulation)) return simulationFailure(simulation, "Demo transaction simulation failed.");
  if (rpc.Api.isSimulationRestore(simulation) || !simulation.result) {
    return failure("Demo contract needs restoration or did not return a simulation result.");
  }
  return { kind: "ready", raw, simulation: { ...simulation, result: simulation.result } };
}

export async function submitDemoTransaction(
  server: rpc.Server,
  prepared: Prepared,
  source: Keypair,
  extraSigner?: Keypair,
): Promise<Landed | MutationFailure> {
  const { raw, simulation } = prepared;
  const auth: xdr.SorobanAuthorizationEntry[] = [];
  const expiry = simulation.latestLedger + 100;
  for (const entry of simulation.result.auth) {
    const credentials = entry.credentials;
    if (credentials.type === "sorobanCredentialsSourceAccount") {
      auth.push(entry);
      continue;
    }
    if ((credentials.type !== "sorobanCredentialsAddress" && credentials.type !== "sorobanCredentialsAddressV2")
      || !extraSigner || Address.fromScAddress(credentials.value.address).toString() !== extraSigner.publicKey()) {
      return failure("Demo transaction requires an unexpected signer.");
    }
    auth.push(await authorizeEntry(entry, extraSigner, expiry, Networks.TESTNET));
  }

  const withAuth = { ...simulation, result: { ...simulation.result, auth } };
  let transaction = rpc.assembleTransaction(raw, withAuth).build();
  if (extraSigner) {
    const enforced = await server.simulateTransaction(transaction, undefined, "enforce");
    if (rpc.Api.isSimulationError(enforced)) return simulationFailure(enforced, "Demo authorization simulation failed.");
    if (rpc.Api.isSimulationRestore(enforced) || !enforced.result) return failure("Demo authorization could not be verified.");
    transaction = rpc.assembleTransaction(transaction, enforced).build();
  }
  transaction.sign(source);
  return confirmDemoTransaction(server, transaction);
}

export async function confirmDemoTransaction(server: rpc.Server, transaction: Transaction): Promise<Landed | MutationFailure> {
  const sent = await server.sendTransaction(transaction);
  if (sent.status === "ERROR") return simulationFailure({ events: sent.diagnosticEvents }, "Demo transaction was rejected.");
  if (sent.status === "TRY_AGAIN_LATER") return failure("Testnet is busy. Check Demo Console state before retrying.");

  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const confirmed = await server.getTransaction(sent.hash);
    if (confirmed.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return { kind: "landed", hash: sent.hash, ledger: confirmed.ledger, returnValue: confirmed.returnValue };
    }
    if (confirmed.status === rpc.Api.GetTransactionStatus.FAILED) {
      return simulationFailure({ events: confirmed.diagnosticEventsXdr }, "Demo transaction failed on testnet.");
    }
    await delay(1000);
  }
  return failure("Confirmation timed out. Check Demo Console state before retrying.");
}
