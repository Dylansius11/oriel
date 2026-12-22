export { accountKey, decodeSacBalance, sacBalanceKey } from "./sac-balances.js";

export const onboardGrant = { shares: "120000", walletUsdc: "5000", accountUsdc: "6000" } as const;

export type OnboardNext = "fund" | "sign-trustlines" | "move-in" | "done";
export type OnboardStatus =
  | { enabled: false; reason: string }
  | { enabled: true; next: OnboardNext; account: string; grant: typeof onboardGrant };
export type OnboardStep = { id: string; hash?: string; ledger?: number; skipped?: true };
export type OnboardResult =
  | { kind: "success"; next: OnboardNext; account: string; steps: OnboardStep[] }
  | { kind: "rate-limited"; retryAfterSeconds: number }
  | { kind: "disabled" | "failed"; message: string };

export interface DemoActors {
  issuer: string;
  keeper: string;
}

export type DemoStatus =
  | { enabled: true; network: "testnet"; actors: DemoActors }
  | { enabled: false; reason: string };

export interface SetNavInput {
  nav: string;
  override?: boolean;
}

export interface ForecloseInput {
  loanId: string;
}

export interface FundInput {
  owner: string;
}

export type DemoRefused = { kind: "refused"; code: 401; name: "StepTooLarge" };
export type DemoDisabled = { kind: "disabled"; reason: string };
export type DemoFailed = { kind: "failed"; message: string };
export type DemoMutationResult<T> =
  | ({ kind: "success"; hash: string; ledger: number } & T)
  | DemoRefused
  | DemoDisabled
  | DemoFailed;

export type SetNavResult = DemoMutationResult<{ nav: string }>;
export type ForecloseResult = DemoMutationResult<{
  sharesSold: string;
  repaid: string;
  fee: string;
  badDebt: string;
  sharesReturned: string;
}>;
export type FundResult = DemoMutationResult<{ shares: string; usdc: string }>;

export interface DemoClientOptions {
  baseUrl?: string;
  operatorToken?: string;
}

export interface DemoClient {
  status(): Promise<DemoStatus>;
  setNav(input: SetNavInput): Promise<SetNavResult>;
  foreclose(input: ForecloseInput): Promise<ForecloseResult>;
  fund(input: FundInput): Promise<FundResult>;
}

export function createDemoClient({ baseUrl = "", operatorToken }: DemoClientOptions = {}): DemoClient {
  const root = `${baseUrl.replace(/\/+$/, "")}/api/demo`;

  async function mutate<T>(path: string, body: SetNavInput | ForecloseInput | FundInput): Promise<DemoMutationResult<T>> {
    try {
      const response = await fetch(`${root}/${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(operatorToken === undefined ? {} : { "x-oriel-operator": operatorToken }),
        },
        body: JSON.stringify(body),
      });
      return (await response.json()) as DemoMutationResult<T>;
    } catch {
      return { kind: "failed", message: "Demo route could not be reached or returned invalid JSON." };
    }
  }

  return {
    async status() {
      try {
        const response = await fetch(`${root}/status`, { cache: "no-store" });
        return (await response.json()) as DemoStatus;
      } catch {
        return { enabled: false, reason: "Demo status is unavailable." };
      }
    },
    setNav: (input) => mutate("nav", input),
    foreclose: (input) => mutate("foreclose", input),
    fund: (input) => mutate("fund", input),
  };
}
