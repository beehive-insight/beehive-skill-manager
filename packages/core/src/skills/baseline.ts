import fs from "node:fs/promises";
import path from "node:path";

import type { BaselineFile, BeehiveSkillBaseline } from "../types.js";
import { listFilesRecursive, normalizeRelativePath, SKILL_LOCAL_SENTINEL_FILENAME, SKILL_META_FILENAME } from "./layout.js";
import { parseBeehiveSkillDecl, readSkillDeclJsonFromSkillDir, normalizeSkillDeclJsonForContentHash } from "./decl.js";
import { computeBaselineContentHash, sha256Buffer, sha256File, sha256String } from "./hash.js";
import { resolveSkillFiles } from "../sources/pack-files.js";

async function listManagedFilesForBaseline(skillDir: string): Promise<string[]> {
  try {
    const declJson = await readSkillDeclJsonFromSkillDir(skillDir);
    if (Object.prototype.hasOwnProperty.call(declJson, "files")) {
      const decl = parseBeehiveSkillDecl(declJson, { declPath: path.join(skillDir, "beehive-skill.json") });
      return await resolveSkillFiles({ skillDir, declFiles: decl.files });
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

