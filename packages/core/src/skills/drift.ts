import fs from "node:fs/promises";
import path from "node:path";

import type { BeehiveSkillMeta } from "../types.js";
import { fileExists } from "../utils/fs.js";
import { listFilesRecursive, normalizeRelativePath, SKILL_LOCAL_SENTINEL_FILENAME, SKILL_META_FILENAME } from "./layout.js";
import { sha256File } from "./hash.js";

export type DriftDiff = {
  added: string[];
  modified: string[];
  deleted: string[];
};

export type DriftResult = {
  drift: boolean;
  reason: "baseline" | "sentinel" | "none";
  diff?: DriftDiff;
};

export async function getDriftSentinelPath(skillDir: string): Promise<string> {
  return path.join(skillDir, SKILL_LOCAL_SENTINEL_FILENAME);
}

export async function hasDriftSentinel(skillDir: string): Promise<boolean> {
  return await fileExists(path.join(skillDir, SKILL_LOCAL_SENTINEL_FILENAME));
}

export async function setDriftSentinel(skillDir: string): Promise<void> {
  const p = path.join(skillDir, SKILL_LOCAL_SENTINEL_FILENAME);
  if (await fileExists(p)) return;
  await fs.writeFile(p, "", "utf8");
}

export async function clearDriftSentinel(skillDir: string): Promise<void> {
  const p = path.join(skillDir, SKILL_LOCAL_SENTINEL_FILENAME);
  if (!(await fileExists(p))) return;
  await fs.unlink(p);
}

export async function syncDriftSentinel(skillDir: string, drift: boolean): Promise<void> {
  if (drift) await setDriftSentinel(skillDir);
  else await clearDriftSentinel(skillDir);
}

export async function detectDrift(params: { skillDir: string; meta?: BeehiveSkillMeta }): Promise<DriftResult> {
  const baselineFiles = params.meta?.baseline?.files ?? [];
  const hasBaseline = baselineFiles.length > 0;

  if (!hasBaseline) {
    const sentinel = await hasDriftSentinel(params.skillDir);
    return { drift: sentinel, reason: sentinel ? "sentinel" : "none" };
  }

  const diff: DriftDiff = { added: [], modified: [], deleted: [] };
  const baselineSet = new Set<string>(baselineFiles.map((f) => normalizeRelativePath(f.path)));
  const toolSet = new Set<string>([SKILL_META_FILENAME, SKILL_LOCAL_SENTINEL_FILENAME].map(normalizeRelativePath));

  for (const f of baselineFiles) {
    const rel = normalizeRelativePath(f.path);
    const abs = path.join(params.skillDir, ...rel.split("/"));
    if (!(await fileExists(abs))) {
      diff.deleted.push(rel);
      continue;
    }
    const { sha256, size } = await sha256File(abs);
    if (sha256 !== f.sha256 || size !== f.size) diff.modified.push(rel);
  }

  const allAbsFiles = await listFilesRecursive(params.skillDir);
  for (const abs of allAbsFiles) {
    const rel = normalizeRelativePath(path.relative(params.skillDir, abs).split(path.sep).join("/"));
    if (toolSet.has(rel)) continue;
    if (baselineSet.has(rel)) continue;
    diff.added.push(rel);
  }

  diff.added.sort();
  diff.modified.sort();
  diff.deleted.sort();

  const drift = diff.added.length > 0 || diff.modified.length > 0 || diff.deleted.length > 0;
  return { drift, reason: "baseline", diff };
}

