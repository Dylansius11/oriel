import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(WEB_ROOT, "..", "..");
const RAW_DIR = path.join(REPO_ROOT, "docs", "assets", "raw-not-named-yet");
const OUT_DIR = path.join(WEB_ROOT, "public", "art");

function loadSharp() {
  const pnpmDir = path.join(REPO_ROOT, "node_modules", ".pnpm");
  const candidates = [];
  if (fs.existsSync(pnpmDir)) {
    for (const entry of fs.readdirSync(pnpmDir)) {
      if (entry.startsWith("sharp@")) {
        candidates.push(path.join(pnpmDir, entry, "node_modules", "sharp"));
      }
    }
  }
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch {
      // Try next candidate
    }
  }
  return require("sharp");
}

const sharp = loadSharp();

const ASSETS = [
  { id: "A01", stamp: "02_52_25", name: "hero-arm-left", transparent: true },
  { id: "A02", stamp: "02_52_41", name: "hero-arm-right", transparent: true },
  { id: "A03", stamp: "02_52_33", name: "coin-face", transparent: true },
  { id: "A04", stamp: "02_53_43", name: "coin-edge", transparent: true },
  { id: "A05", stamp: "02_53_11", name: "og-card", transparent: false, ogCrop: true },
  { id: "A06", stamp: "02_53_17", name: "landscape-valley", transparent: false },
  { id: "A07", stamp: "02_52_56", name: "landscape-coast", transparent: false },
  { id: "A08", stamp: "02_53_30", name: "scholar-tablet", transparent: true },
  { id: "A09", stamp: "02_53_38", name: "obj-signet", transparent: true },
  { id: "A10", stamp: "02_53_53", name: "obj-key", transparent: true },
  { id: "A11", stamp: "02_54_03", name: "obj-scales", transparent: true },
  { id: "A12", stamp: "02_54_10", name: "obj-seal", transparent: true },
  { id: "A13", stamp: "02_54_15", name: "coins-capital", transparent: true },
  { id: "A14", stamp: "02_54_23", name: "hand-clouds", transparent: false },
  { id: "A15", stamp: "02_55_12", name: "keystone-hand", transparent: true },
  { id: "A16", stamp: "02_54_36", name: "arch-blocks", transparent: true },
  { id: "A17", stamp: "02_54_32", name: "plate-vault", transparent: false },
  { id: "A18", stamp: "bell-jar", name: "bell-jar", transparent: true },
];

async function run() {
  if (!fs.existsSync(RAW_DIR)) {
    throw new Error(`Raw art directory not found: ${RAW_DIR}`);
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const rawFiles = fs.readdirSync(RAW_DIR);
  const report = [];

  for (const item of ASSETS) {
    const match = rawFiles.find((file) => file.includes(item.stamp));
    if (!match) {
      throw new Error(`Missing raw file for ${item.id} (${item.name}, stamp ${item.stamp})`);
    }
    const inputPath = path.join(RAW_DIR, match);
    const outputFile = `${item.name}.webp`;
    const outputPath = path.join(OUT_DIR, outputFile);

    if (item.transparent) {
      // Step 1: Trim to alpha bounding box
      const trimmedBuf = await sharp(inputPath)
        .ensureAlpha()
        .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 4 })
        .toBuffer();

      const trimmedMeta = await sharp(trimmedBuf).metadata();
      const tw = trimmedMeta.width ?? 1024;
      const th = trimmedMeta.height ?? 1024;

      // Step 2: Add 2% transparent padding around trimmed bounds
      const padX = Math.max(2, Math.round(tw * 0.02));
      const padY = Math.max(2, Math.round(th * 0.02));

      let pipeline = sharp(trimmedBuf).extend({
        top: padY,
        bottom: padY,
        left: padX,
        right: padX,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      });

      const paddedW = tw + padX * 2;
      const paddedH = th + padY * 2;

      // Step 3: Cap long edge at 2048
      if (Math.max(paddedW, paddedH) > 2048) {
        pipeline = pipeline.resize({
          width: 2048,
          height: 2048,
          fit: "inside",
          withoutEnlargement: true,
        });
      }

      const info = await pipeline
        .webp({ quality: 88, alphaQuality: 100, effort: 5 })
        .toFile(outputPath);

      report.push({
        id: item.id,
        file: outputFile,
        width: info.width,
        height: info.height,
        bytes: info.size,
        transparent: true,
      });
    } else {
      const info = await sharp(inputPath)
        .webp({ quality: 85, effort: 5 })
        .toFile(outputPath);

      report.push({
        id: item.id,
        file: outputFile,
        width: info.width,
        height: info.height,
        bytes: info.size,
        transparent: false,
      });

      if (item.ogCrop) {
        const ogPath = path.join(OUT_DIR, "og-card.jpg");
        const ogInfo = await sharp(inputPath)
          .resize(1200, 630, { fit: "cover", position: "centre" })
          .jpeg({ quality: 88, mozjpeg: true })
          .toFile(ogPath);
        report.push({
          id: "A05-OG",
          file: "og-card.jpg",
          width: ogInfo.width,
          height: ogInfo.height,
          bytes: ogInfo.size,
          transparent: false,
        });
      }
    }
  }

  console.log(JSON.stringify(report, null, 2));
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
