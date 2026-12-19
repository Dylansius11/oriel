import fs from "node:fs";
import path from "node:path";
import { ART_CATALOG, type ArtId, type ArtManifest } from "./art-catalog";

const PUBLIC_ART_DIR = path.join(process.cwd(), "public", "art");

/**
 * Resolves available artwork at render/build time.
 * Checks canonical `.webp`, then `.png` fallback for any newly dropped asset.
 */
export function resolveArtManifest(): ArtManifest {
  const manifest: ArtManifest = {};

  for (const spec of Object.values(ART_CATALOG)) {
    const primaryPath = path.join(PUBLIC_ART_DIR, spec.file);
    if (fs.existsSync(primaryPath)) {
      manifest[spec.id] = { src: `/art/${spec.file}`, isDraft: false };
      continue;
    }

    const pngAlt = spec.file.replace(/\.webp$/i, ".png");
    const pngPath = path.join(PUBLIC_ART_DIR, pngAlt);
    if (fs.existsSync(pngPath)) {
      manifest[spec.id] = { src: `/art/${pngAlt}`, isDraft: false };
    }
  }

  return manifest;
}

export function resolveArtEntry(id: ArtId) {
  return resolveArtManifest()[id] ?? null;
}
