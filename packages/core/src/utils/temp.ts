import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export async function createTempDir(prefix = "beehive-skills-"): Promise<string> {
  const base = path.join(os.tmpdir(), prefix);
  return await fs.mkdtemp(base);
}

export async function removeTempDir(dir: string): Promise<void> {
  await fs.rm(dir, { recursive: true, force: true });
}

