import "server-only";

import { Buffer } from "node:buffer";
import { timingSafeEqual } from "node:crypto";
import type { DemoDisabled, DemoFailed } from "@oriel/sdk/demo";
import { loadManifest } from "@oriel/sdk";
import { Keypair, rpc } from "@stellar/stellar-sdk";

const manifest = loadManifest();

export interface OnboardConfig {
  manifest: typeof manifest;
  rpcUrl: string;
  server: rpc.Server;
  issuer: Keypair;
  liquidator: Keypair;
}

export interface DemoConfig extends OnboardConfig {
  keeper: Keypair;
}

function disabled(reason: string): DemoDisabled {
  return { kind: "disabled", reason };
}

export function testnetDemoGate(): DemoDisabled | undefined {
  if (process.env.ORIEL_NETWORK !== "testnet" || process.env.ORIEL_DEMO_MODE !== "1") {
    return disabled("Demo routes require testnet and demo mode.");
  }
}

export function demoGate(): DemoDisabled | undefined {
  const gate = testnetDemoGate();
  if (gate) return gate;
  if (!process.env.ORIEL_DEMO_OPERATOR_TOKEN) {
    return disabled("The demo operator token is not configured.");
  }
}

export function operatorFailure(request: Request): DemoFailed | undefined {
  const configured = Buffer.from(process.env.ORIEL_DEMO_OPERATOR_TOKEN ?? "");
  const supplied = Buffer.from(request.headers.get("x-oriel-operator") ?? "");
  if (configured.length === 0 || supplied.length !== configured.length || !timingSafeEqual(configured, supplied)) {
    return { kind: "failed", message: "A valid demo operator token is required." };
  }
}

export function onboardConfig(): OnboardConfig | DemoDisabled {
  try {
    const issuer = Keypair.fromSecret(process.env.ORIEL_ISSUER_SECRET ?? "");
    const liquidator = Keypair.fromSecret(process.env.ORIEL_LIQUIDATOR_SECRET ?? "");
    if (issuer.publicKey() !== manifest.roles.issuer || issuer.publicKey() !== manifest.roles.navPublisher
      || liquidator.publicKey() !== manifest.roles.liquidator) {
      return disabled("Demo actors do not match the testnet deployment.");
    }
    const rpcUrl = process.env.ORIEL_RPC_URL ?? manifest.rpcUrl;
    return { manifest, rpcUrl, server: new rpc.Server(rpcUrl, { timeout: 15_000 }), issuer, liquidator };
  } catch {
    return disabled("The testnet demo actors or RPC are not configured.");
  }
}

export function demoConfig(): DemoConfig | DemoDisabled {
  const config = onboardConfig();
  if ("kind" in config) return config;
  try {
    const keeper = Keypair.fromSecret(process.env.ORIEL_KEEPER_SECRET ?? "");
    if (keeper.publicKey() !== manifest.roles.keeper) return disabled("Demo actors do not match the testnet deployment.");
    return { ...config, keeper };
  } catch {
    return disabled("The testnet demo actors or RPC are not configured.");
  }
}
