import { afterEach, expect, it, vi } from "vitest";
import { createDemoClient } from "../src/demo.js";

afterEach(() => vi.unstubAllGlobals());

it("reads status without sending the operator token", async () => {
  const status = { enabled: true, network: "testnet", actors: { issuer: "issuer", keeper: "keeper" } };
  const fetch = vi.fn().mockResolvedValue(Response.json(status));
  vi.stubGlobal("fetch", fetch);

  await expect(createDemoClient({ operatorToken: "test-token" }).status()).resolves.toEqual(status);
  expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/demo/status", { cache: "no-store" });
});

it("posts the exact bodies and preserves typed results on non-2xx responses", async () => {
  const refused = { kind: "refused", code: 401, name: "StepTooLarge" };
  const disabled = { kind: "disabled", reason: "Not on testnet." };
  const success = { kind: "success", hash: "hash", ledger: 123, shares: "1200000", usdc: "0" };
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(refused, { status: 422 }))
    .mockResolvedValueOnce(Response.json(disabled, { status: 503 }))
    .mockResolvedValueOnce(Response.json(success));
  vi.stubGlobal("fetch", fetch);
  const client = createDemoClient({ baseUrl: "https://oriel.example/", operatorToken: "test-token" });
  const nav = { nav: "0.9000", override: false };
  const foreclose = { loanId: "1" };
  const fund = { owner: "holder" };

  await expect(client.setNav(nav)).resolves.toEqual(refused);
  await expect(client.foreclose(foreclose)).resolves.toEqual(disabled);
  await expect(client.fund(fund)).resolves.toEqual(success);
  for (const [index, [path, input]] of ([["nav", nav], ["foreclose", foreclose], ["fund", fund]] as const).entries()) {
    expect(fetch).toHaveBeenNthCalledWith(index + 1, `https://oriel.example/api/demo/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-oriel-operator": "test-token" },
      body: JSON.stringify(input),
    });
  }
});

it("omits an unconfigured token and handles unavailable routes", async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(new Response("not JSON"));
  vi.stubGlobal("fetch", fetch);
  const client = createDemoClient();

  await expect(client.status()).resolves.toMatchObject({ enabled: false });
  await expect(client.setNav({ nav: "1.0000" })).resolves.toMatchObject({ kind: "failed" });
  expect(fetch).toHaveBeenLastCalledWith("/api/demo/nav", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: '{"nav":"1.0000"}',
  });
});
