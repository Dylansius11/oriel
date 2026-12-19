import { Buffer } from "node:buffer";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const secretNames = [
  "ORIEL_DEMO_OPERATOR_TOKEN",
  "ORIEL_OPERATOR_TOKEN",
  "ORIEL_ISSUER_SECRET",
  "ORIEL_KEEPER_SECRET",
  "ORIEL_LIQUIDATOR_SECRET",
  "ORIEL_DEPLOYER_SECRET",
];
const web = fileURLToPath(new URL("../../../", import.meta.url));
const root = join(web, "../..");
const staticDir = join(web, ".next/static");
const envs = [process.env];
for (const dir of [web, root]) {
  for (const name of [".env.production.local", ".env.local", ".env.production", ".env"]) {
    const path = join(dir, name);
    if (existsSync(path)) envs.push(parseEnv(readFileSync(path, "utf8")));
  }
}
const values = new Set(secretNames.flatMap((name) => envs.map((env) => env[name]).filter(Boolean)));
const needles = [...secretNames, ...values].map((value) => Buffer.from(value));
const files = readdirSync(staticDir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
if (files.length === 0) throw new Error("No built client assets found. Run pnpm build first.");
for (const file of files) {
  const asset = readFileSync(join(file.parentPath, file.name));
  if (needles.some((needle) => asset.includes(needle))) {
    throw new Error("A server-only environment name or value was found in a built client asset.");
  }
}
console.log(`Scanned ${files.length} client assets for ${secretNames.length} secret names and ${values.size} configured values.`);
