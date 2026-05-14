import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { finished } from "node:stream/promises";

import { ensureDir } from "../utils/fs.js";

export function sanitizeTarEntryPath(entryPath: string): string {
  const s0 = entryPath.replaceAll("\\", "/");
  if (s0.startsWith("//") || s0.startsWith("/")) throw new Error(`tar entry 非法路径: ${entryPath}`);
  const s1 = s0.replace(/^(\.\/)+/, "");
  const s2 = s1.startsWith("package/") ? s1.slice("package/".length) : s1;
  const s = s2.replace(/^(\.\/)+/, "").replace(/^\/+/, "");

  if (!s) return "";
  if (/^[a-zA-Z]:/.test(s) || s.startsWith("\\") || s.startsWith("/")) throw new Error(`tar entry 非法路径: ${entryPath}`);
  if (s.includes("\0")) throw new Error(`tar entry 非法路径: ${entryPath}`);

  const parts = s.split("/").filter(Boolean);
  if (parts.some((p) => p === "..")) throw new Error(`tar entry 路径穿越: ${entryPath}`);

  return parts.join("/");
}

export function assertPathInsideDir(params: { dir: string; relativePath: string; original: string }): void {
  const base = path.resolve(params.dir);
  const target = path.resolve(params.dir, ...params.relativePath.split("/"));
  if (target === base) return;
  const prefix = base.endsWith(path.sep) ? base : `${base}${path.sep}`;
  if (!target.startsWith(prefix)) throw new Error(`tar entry 写出目标目录: ${params.original}`);
}

export async function extractTarballToDir(params: { tarball: Buffer; destDir: string }): Promise<void> {
  await ensureDir(params.destDir);
  const mod = await import("tar");
  // @ts-ignore
  const tar = mod.default ?? (mod as import("tar"));
  const extractor = tar.x({
    cwd: params.destDir,
    gzip: true,
    strip: 1,
    onentry: (e: any) => {
      const rel = sanitizeTarEntryPath(e.path);
      if (!rel) return;
      assertPathInsideDir({ dir: params.destDir, relativePath: rel, original: e.path });
    }
  });
  Readable.from(params.tarball).pipe(extractor);
  await finished(extractor);
}

export async function extractTarballToTempDir(params: { tarball: Buffer; tempDir: string }): Promise<string> {
  const dest = path.join(params.tempDir, "extract");
  await fs.rm(dest, { recursive: true, force: true });
  await ensureDir(dest);
  await extractTarballToDir({ tarball: params.tarball, destDir: dest });
  return dest;
}
