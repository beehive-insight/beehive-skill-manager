/**
 * Workspace 写入操作集合（module of functions）。
 *
 * 只做"产物生产"相关的写操作：把 skill 从外部目录导入 workspace / 把 workspace skill 打成 tgz artifact。
 * 按 server-architecture-design.md §3.1，无状态、无需 class 化。
 */
import fs from "node:fs/promises";
import path from "node:path";

import {
  createTempDir,
  ensureDir,
  fileExists,
  getWorkspacePackagesDir,
  getWorkspacePackageSkillDir,
  getWorkspaceStorageArtifactPath,
  packDirToTgzFile,
  removeTempDir,
  sha256File
} from "@beehive-insight/skills-core";
import type { WorkspaceImportResponse, WorkspacePublishResponse } from "@beehive-insight/skills-contracts";

import { badRequest } from "../../shared/http.js";
import { loadWorkspaceConfig, safeCopyDir } from "../../shared/workspace.js";
import { validateSkillId } from "../../shared/validation.js";

import { computeContentHash, readDeclJson, readDecl, writeDeclJson } from "./workspace-content-service.js";

/** POST /api/workspace/import */
export async function importSkill({ skillId, fromDir }: { skillId: string; fromDir: string }): Promise<WorkspaceImportResponse> {
  const skillIdClean = validateSkillId(skillId);
  const fromDirClean = fromDir.trim();
  if (!fromDirClean) throw badRequest("fromDir 缺失");

  const absFrom = path.resolve(fromDirClean);
  const statOk = await fs
    .stat(absFrom)
    .then((s) => s.isDirectory())
    .catch(() => false);
  if (!statOk) throw badRequest(`fromDir 不存在或不是目录: ${absFrom}`);

  const declPath = path.join(absFrom, "beehive-skill.json");
  if (!(await fileExists(declPath))) throw badRequest(`fromDir 缺少 beehive-skill.json: ${declPath}`);
  const raw = await fs.readFile(declPath, "utf8");
  const json = JSON.parse(raw) as unknown;
  if (!json || typeof json !== "object" || Array.isArray(json)) throw badRequest(`beehive-skill.json 非对象: ${declPath}`);
  const objDecl = json as Record<string, unknown>;
  if (String(objDecl["id"] ?? "").trim() !== skillIdClean) throw badRequest(`beehive-skill.json id 不匹配: ${objDecl["id"]} != ${skillIdClean}`);

  const { workspaceDir } = await loadWorkspaceConfig();
  const packagesDir = getWorkspacePackagesDir({ workspaceDir });
  const targetDir = getWorkspacePackageSkillDir({ workspaceDir, skillId: skillIdClean });
  await ensureDir(packagesDir);

  let backupDir: string | undefined;
  if (await fileExists(targetDir)) {
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    backupDir = `${targetDir}.backup.${ts}`;
    await fs.rename(targetDir, backupDir);
  }

  try {
    await fs.rm(targetDir, { recursive: true, force: true });
    await safeCopyDir({ fromDir: absFrom, toDir: targetDir });
    const declJson = await readDeclJson(targetDir);
    declJson.updatedAt = new Date().toISOString();
    declJson.contentHash = await computeContentHash(targetDir);
    await writeDeclJson(targetDir, declJson);
  } catch (e) {
    await fs.rm(targetDir, { recursive: true, force: true });
    if (backupDir && (await fileExists(backupDir))) {
      await fs.rename(backupDir, targetDir);
      backupDir = undefined;
    }
    throw e;
  }

  return { skillId: skillIdClean, fromDir: absFrom, targetDir, backupDir };
}

/** POST /api/workspace/publish */
export async function publishSkill({ skillId }: { skillId: string }): Promise<WorkspacePublishResponse> {
  const skillIdClean = validateSkillId(skillId);

  const { workspaceDir } = await loadWorkspaceConfig();
  const packagesDir = getWorkspacePackagesDir({ workspaceDir });
  const decl = await readDecl({ packagesDir, skillId: skillIdClean });
  const version = decl.version;
  const sourceDir = getWorkspacePackageSkillDir({ workspaceDir, skillId: skillIdClean });
  const artifactPath = getWorkspaceStorageArtifactPath({ workspaceDir, skillId: skillIdClean, version });

  await ensureDir(path.dirname(artifactPath));
  const tempDir = await createTempDir("beehive-publish-");
  try {
    const declJson = await readDeclJson(sourceDir);
    declJson.contentHash = await computeContentHash(sourceDir);
    await writeDeclJson(sourceDir, declJson);

    const tmpFile = path.join(tempDir, `${skillIdClean}@${version}.tgz`);
    await packDirToTgzFile({ sourceDir, outFile: tmpFile, declFiles: decl.files });

    if (await fileExists(artifactPath)) {
      const oldHash = await sha256File(artifactPath);
      const newHash = await sha256File(tmpFile);
      if (oldHash.sha256 !== newHash.sha256) throw badRequest(`版本不可变冲突：artifact 已存在且内容不同: ${artifactPath}`);
      return {
        skillId: skillIdClean,
        version,
        artifactPath,
        sha256: oldHash.sha256,
        size: oldHash.size,
        status: "unchanged"
      };
    }

    await fs.copyFile(tmpFile, artifactPath);
    await fs.rm(tmpFile, { force: true });
    const hash = await sha256File(artifactPath);
    return { skillId: skillIdClean, version, artifactPath, sha256: hash.sha256, size: hash.size, status: "created" };
  } finally {
    await removeTempDir(tempDir);
  }
}
