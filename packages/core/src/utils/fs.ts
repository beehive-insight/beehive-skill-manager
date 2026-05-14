import fs from "node:fs/promises";
import path from "node:path";

export async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export async function ensureDir(p: string): Promise<void> {
  await fs.mkdir(p, { recursive: true });
}

export async function copyDir(src: string, dest: string, opts: { overwrite: boolean }): Promise<void> {
  await ensureDir(dest);
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(from, to, opts);
      continue;
    }
    if (!opts.overwrite && (await fileExists(to))) continue;
    await fs.copyFile(from, to);
  }
}

