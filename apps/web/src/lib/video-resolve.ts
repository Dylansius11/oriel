import fs from "node:fs";
import path from "node:path";

export type VideoId = "V01" | "V02" | "V03";

export interface ResolvedVideo {
  mp4?: string;
  webm?: string;
}

export type VideoManifest = Partial<Record<VideoId, ResolvedVideo>>;

const VIDEO_BASENAMES: Record<VideoId, string> = {
  V01: "sky-loop",
  V02: "coin-turn",
  V03: "vault-light",
};

/**
 * Checks public/video/ at request/build time so optional founder video loops
 * activate automatically when dropped in, with zero 404s when absent.
 */
export function resolveVideoManifest(): VideoManifest {
  const dir = path.join(process.cwd(), "public", "video");
  const out: VideoManifest = {};

  for (const [id, base] of Object.entries(VIDEO_BASENAMES) as Array<[VideoId, string]>) {
    const mp4Path = path.join(dir, `${base}.mp4`);
    const webmPath = path.join(dir, `${base}.webm`);
    const entry: ResolvedVideo = {};
    if (fs.existsSync(mp4Path)) entry.mp4 = `/video/${base}.mp4`;
    if (fs.existsSync(webmPath)) entry.webm = `/video/${base}.webm`;
    if (entry.mp4 || entry.webm) {
      out[id] = entry;
    }
  }

  return out;
}
