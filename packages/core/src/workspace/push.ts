import fs from "node:fs/promises";
import path from "node:path";

import type { BaselineFile, BeehiveSkillDeclFiles, BeehiveSkillMeta } from "../types.js";
import { ensureDir, fileExists } from "../utils/fs.js";
import { computeSkillContentHashFromSkillDir } from "../skills/baseline.js";
import {
  listFilesRecursive,
  normalizeRelativePath,
  SKILL_DECL_FILENAME,
  SKILL_LOCAL_SENTINEL_FILENAME,
  SKILL_META_FILENAME
} from "../skills/layout.js";
import { readSkillDeclJsonFromSkillDir, writeSkillDeclJsonToSkillDir } from "../skills/decl.js";
import { resolveSkillFilesWithExistence } from "../sources/pack-files.js";
import { getWorkspacePackageSkillDir } from "./storage.js";

function assertSafeRelativePath(p: string): string {
  const rel = normalizeRelativePath(p);
  if (!rel) throw new Error("非法文件路径");
  const parts = rel.split("/").filter(Boolean);
  if (parts.some((x) => x === "..")) throw new Error(`路径穿越: ${p}`);
  if (/^[a-zA-Z]:/.test(rel) || rel.startsWith("/") || rel.startsWith("\\")) throw new Error(`非法路径: ${p}`);
  return parts.join("/");
}

function getWorkspaceSkillDir(params: { workspaceDir: string; meta: BeehiveSkillMeta }): string {
  const skillId = params.meta.id;
  if (!skillId) throw new Error("meta.id 缺失");
  return getWorkspacePackageSkillDir({ workspaceDir: params.workspaceDir, skillId });
}

async function resolvePushFileList(skillDir: string, metaBaselineFiles?: BaselineFile[]): Promise<string[]> {
  const toolSet = new Set<string>([SKILL_META_FILENAME, SKILL_LOCAL_SENTINEL_FILENAME].map(normalizeRelativePath));
  const declPath = path.join(skillDir, SKILL_DECL_FILENAME);

  if (await fileExists(declPath)) {
    const raw = await fs.readFile(declPath, "utf8");
    const json = JSON.parse(raw) as Record<string, unknown>;

    if ("files" in json) {
      const rawFiles = json["files"];
      const declFiles: BeehiveSkillDeclFiles = Array.isArray(rawFiles)
        ? rawFiles.filter((v): v is string => typeof v === "string" && v.trim().length > 0).map((v) => v.trim())
        : [];
      // 使用 WithExistence + 过滤 missing：与 pack.ts / baseline.ts 同根因修复
      const { files, missing } = await resolveSkillFilesWithExistence({ skillDir, declFiles });
      return files.filter((f) => !missing.includes(f));
    }
  }

  if (metaBaselineFiles && metaBaselineFiles.length > 0) {
    return metaBaselineFiles.map((f) => normalizeRelativePath(f.path));
  }

  const absFiles = await listFilesRecursive(skillDir);
  return absFiles.map((abs) => normalizeRelativePath(path.relative(skillDir, abs).split(path.sep).join("/"))).filter((rel) => !toolSet.has(rel));
}

export async function pushManagedFilesToWorkspace(params: {
  workspaceDir: string;
  skillDir: string;
  meta: BeehiveSkillMeta;
  overwrite: boolean;
}): Promise<{ targetDir: string; copied: string[]; updatedAt?: string; contentHash?: string }> {
  const toolSet = new Set<string>([SKILL_META_FILENAME, SKILL_LOCAL_SENTINEL_FILENAME].map(normalizeRelativePath));
  const fileList = await resolvePushFileList(params.skillDir, params.meta.baseline?.files);
  if (fileList.length === 0) throw new Error("未找到需要 push 的文件");

  const targetDir = getWorkspaceSkillDir({ workspaceDir: params.workspaceDir, meta: params.meta });

  if ((await fileExists(targetDir)) && !params.overwrite) throw new Error(`目标已存在且未允许覆盖: ${targetDir}`);
  await ensureDir(targetDir);

  const copied: string[] = [];
  for (const rel of fileList) {
    const safeRel = assertSafeRelativePath(rel);
    if (toolSet.has(safeRel)) continue;
    const from = path.join(params.skillDir, ...safeRel.split("/"));
    const to = path.join(targetDir, ...safeRel.split("/"));
    await ensureDir(path.dirname(to));
    await fs.copyFile(from, to);
    copied.push(safeRel);
  }

  let updatedAt: string | undefined;
  let contentHash: string | undefined;
  const targetDeclPath = path.join(targetDir, SKILL_DECL_FILENAME);
  if (await fileExists(targetDeclPath)) {
    contentHash = await computeSkillContentHashFromSkillDir({ skillDir: targetDir });
    updatedAt = new Date().toISOString();
    const declJson = await readSkillDeclJsonFromSkillDir(targetDir);
    declJson.updatedAt = updatedAt;
    declJson.contentHash = contentHash;
    await writeSkillDeclJsonToSkillDir(targetDir, declJson);
  }

  copied.sort();
  return { targetDir, copied, updatedAt, contentHash };
}
