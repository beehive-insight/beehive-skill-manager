import fs from "node:fs/promises";
import path from "node:path";

import type { BaselineFile, BeehiveSkillBaseline } from "../types.js";
import { listFilesRecursive, normalizeRelativePath, SKILL_LOCAL_SENTINEL_FILENAME, SKILL_META_FILENAME } from "./layout.js";
import { parseBeehiveSkillDecl, readSkillDeclJsonFromSkillDir, normalizeSkillDeclJsonForContentHash } from "./decl.js";
import { computeBaselineContentHash, sha256Buffer, sha256File, sha256String } from "./hash.js";
import { resolveSkillFilesWithExistence } from "../sources/pack-files.js";

async function listManagedFilesForBaseline(skillDir: string): Promise<string[]> {
  try {
    const declJson = await readSkillDeclJsonFromSkillDir(skillDir);
    if (Object.prototype.hasOwnProperty.call(declJson, "files")) {
      const decl = parseBeehiveSkillDecl(declJson, { declPath: path.join(skillDir, "beehive-skill.json") });
      // 使用 resolveSkillFilesWithExistence 而非 resolveSkillFiles：
      // 后者会强制加入 SKILL.md / beehive-skill.json，即使磁盘上不存在；
      // computeContentShaForPath 对不存在的文件 readFile 会抛 ENOENT。
      // resolveSkillFilesWithExistence 返回的 files 仍包含 missing，必须用 missing 数组显式过滤。
      const { files, missing } = await resolveSkillFilesWithExistence({ skillDir, declFiles: decl.files });
      return files.filter((f) => !missing.includes(f));
    }
  } catch {
    // fall through to backward-compatible full scan
  }

  const absFiles = await listFilesRecursive(skillDir);
  const toolSet = new Set<string>([SKILL_META_FILENAME, SKILL_LOCAL_SENTINEL_FILENAME].map(normalizeRelativePath));
  return absFiles
    .map((abs) => normalizeRelativePath(path.relative(skillDir, abs).split(path.sep).join("/")))
    .filter((rel) => !toolSet.has(rel))
    .sort((a, b) => a.localeCompare(b));
}

async function computeContentShaForPath(params: { skillDir: string; relPath: string }): Promise<string> {
  const abs = path.join(params.skillDir, ...params.relPath.split("/"));
  if (params.relPath === "beehive-skill.json") {
    const declJson = await readSkillDeclJsonFromSkillDir(params.skillDir);
    return sha256String(normalizeSkillDeclJsonForContentHash(declJson));
  }
  const raw = await fs.readFile(abs);
  return sha256Buffer(raw);
}

export async function computeSkillContentHashFromSkillDir(params: {
  skillDir: string;
  files?: string[];
}): Promise<string> {
  const relFiles = (params.files ?? (await listManagedFilesForBaseline(params.skillDir))).slice().sort((a, b) => a.localeCompare(b));
  const contentFiles: Array<{ path: string; sha256: string }> = [];
  for (const rel of relFiles) {
    const sha256 = await computeContentShaForPath({ skillDir: params.skillDir, relPath: rel });
    contentFiles.push({ path: rel, sha256 });
  }
  return computeBaselineContentHash(contentFiles);
}

export async function buildBaselineFromSkillDir(params: { skillDir: string }): Promise<BeehiveSkillBaseline> {
  const relFiles = await listManagedFilesForBaseline(params.skillDir);

  const files: BaselineFile[] = [];
  for (const rel of relFiles) {
    const abs = path.join(params.skillDir, ...rel.split("/"));
    const { sha256, size } = await sha256File(abs);
    files.push({ path: rel, sha256, size });
  }

  const contentHash = await computeSkillContentHashFromSkillDir({ skillDir: params.skillDir, files: relFiles });
  return { files, contentHash };
}

