import fs from "node:fs/promises";
import path from "node:path";

import type { BeehiveSkillMeta, Config, SkillFileGroups } from "../types.js";
import { fileExists } from "../utils/fs.js";

export const SKILL_META_FILENAME = "beehive-skill.meta.json";
export const SKILL_DECL_FILENAME = "beehive-skill.json";
export const SKILL_LOCAL_SENTINEL_FILENAME = "SKILL.local.md";

export function getSkillIdFromPackageName(packageName: string): string {
  const unscoped = packageName.startsWith("@") ? packageName.split("/")[1] : packageName;
  if (!unscoped) throw new Error(`非法 packageName: ${packageName}`);
  return unscoped;
}

export function getSkillsRootDir(params: { projectDir: string; target: string; config: Config }): string {
  const skillsDir =
    (params.config?.targets?.[params.target as keyof NonNullable<Config["targets"]>] as { skillsDir?: string } | undefined)?.skillsDir ??
    params.config?.targets?.trae?.skillsDir ??
    ".trae/skills";

  return path.resolve(params.projectDir, skillsDir);
}

export function getSkillDir(params: { projectDir: string; target: string; config: Config; skillId: string }): string {
  const root = getSkillsRootDir(params);
  return path.join(root, params.skillId);
}

export function normalizeRelativePath(p: string): string {
  const s = p.replaceAll("\\", "/");
  return s.replace(/^(\.\/)+/, "").replace(/^\/+/, "");
}

export async function listFilesRecursive(dir: string): Promise<string[]> {
  const out: string[] = [];
  if (!(await fileExists(dir))) return out;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await listFilesRecursive(abs)));
      continue;
    }
    if (entry.isFile()) out.push(abs);
  }
  return out;
}

export async function classifySkillFiles(params: { skillDir: string; meta?: BeehiveSkillMeta }): Promise<SkillFileGroups> {
  const toolSet = new Set<string>([SKILL_META_FILENAME, SKILL_LOCAL_SENTINEL_FILENAME].map(normalizeRelativePath));
  const managedSet = new Set<string>((params.meta?.baseline?.files ?? []).map((f) => normalizeRelativePath(f.path)));

  const files = await listFilesRecursive(params.skillDir);
  const groups: SkillFileGroups = { managed: [], tool: [], unmanaged: [] };

  for (const abs of files) {
    const rel = normalizeRelativePath(path.relative(params.skillDir, abs).split(path.sep).join("/"));
    if (toolSet.has(rel)) {
      groups.tool.push(rel);
      continue;
    }
    if (managedSet.has(rel)) {
      groups.managed.push(rel);
      continue;
    }
    groups.unmanaged.push(rel);
  }

  groups.managed.sort();
  groups.tool.sort();
  groups.unmanaged.sort();
  return groups;
}
