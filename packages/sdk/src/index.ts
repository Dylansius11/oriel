import { z } from "zod";

const manifestHeader = z.object({
  schemaVersion: z
    .string()
    .regex(/^1(?:\.|$)/, "Expected schema major version 1"),
  network: z.literal("testnet"),
  protocol: z.literal(30),
});

export function loadManifest(input: unknown) {
  return manifestHeader.parse(input);
}
