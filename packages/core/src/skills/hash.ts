import crypto from "node:crypto";
import fs from "node:fs/promises";

export function sha256Buffer(buf: Uint8Array): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export async function sha256File(p: string): Promise<{ sha256: string; size: number }> {
  const buf = await fs.readFile(p);
  const sha256 = sha256Buffer(buf);
  return { sha256, size: buf.byteLength };
}

export function sha256String(s: string): string {
  return crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

export function computeBaselineContentHash(files: Array<{ path: string; sha256: string; size?: number }>): string {
  const normalized = files
    .map((f) => ({ path: f.path, sha256: f.sha256, size: f.size }))
    .sort((a, b) => a.path.localeCompare(b.path));
  return sha256String(JSON.stringify(normalized));
}

