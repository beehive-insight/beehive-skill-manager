/**
 * Workspace 只读操作集合（module of functions）。
 *
 * 这些函数都是无状态的纯操作：输入 workspaceDir，输出结果，不保留任何调用间状态。
 * 按 server-architecture-design.md §3.1，无需 class 化。
 */
import fs from "node:fs/promises";
import path from "node:path";

import {
  fileExists,
  getWorkspacePackageSkillDir,
  getWorkspaceStorageArtifactPath
} from "@beehive-insight/skills-core";
import type {
  WorkspaceArtifact,
  WorkspaceDocResponse,
  WorkspaceSkill,
  WorkspaceSkillFile,
  WorkspaceSummary
} from "@beehive-insight/skills-contracts";

import { loadWorkspaceConfig } from "../../shared/workspace.js";
import { escapeRegExp, validateSkillId } from "../../shared/validation.js";

import { readDecl } from "./workspace-content-service.js";

/** GET /api/workspace/summary */
export async function getSummary(): Promise<WorkspaceSummary> {
  const { workspaceDir, packagesDir, storageDir } = await loadWorkspaceConfig();
  const packagesExists = await fileExists(packagesDir);
  const storageExists = await fileExists(storageDir);
  return { workspaceDir, packagesDir, storageDir, packagesExists, storageExists };
}

/** GET /api/workspace/skills */
export async function listSkills(): Promise<WorkspaceSkill[]> {
  const { workspaceDir, packagesDir } = await loadWorkspaceConfig();
  if (!(await fileExists(packagesDir))) return [];

  const dirents = await fs.readdir(packagesDir, { withFileTypes: true });
  const skills: WorkspaceSkill[] = [];

  for (const ent of dirents) {
    if (!ent.isDirectory()) continue;
    const id = ent.name;
    if (!/^[a-z0-9][a-z0-9-_]*$/i.test(id)) continue;
    const dir = getWorkspacePackageSkillDir({ workspaceDir, skillId: id });
    const hasDoc = await fileExists(path.join(dir, "SKILL.md"));
    const errors: string[] = [];
    let version: string | undefined;
    let files: string[] | undefined;
    let updatedAt: string | undefined;
    let contentHash: string | undefined;
    try {
      const decl = await readDecl({ packagesDir, skillId: id });
      version = decl.version;
      files = decl.files;
      updatedAt = decl.updatedAt;
      contentHash = decl.contentHash;
    } catch (e) {
      errors.push(String((e as Error | undefined)?.message ?? e));
    }
    skills.push({ id, version, dir, hasDoc, files, updatedAt, contentHash, errors: errors.length > 0 ? errors : undefined });
  }

  skills.sort((a, b) => a.id.localeCompare(b.id));
  return skills;
}

/** GET /api/workspace/artifacts */
export async function listArtifacts(): Promise<WorkspaceArtifact[]> {
  const { storageDir } = await loadWorkspaceConfig();
  if (!(await fileExists(storageDir))) return [];

  const out: WorkspaceArtifact[] = [];
  const skillDirs = await fs.readdir(storageDir, { withFileTypes: true });
  for (const d of skillDirs) {
    if (!d.isDirectory()) continue;
    const skillId = d.name;
    const base = path.join(storageDir, skillId);
    const files = await fs.readdir(base, { withFileTypes: true });
    for (const f of files) {
      if (!f.isFile()) continue;
      const m = new RegExp(`^${escapeRegExp(skillId)}@(.+)\\.tgz$`).exec(f.name);
      if (!m) continue;
      const version = m[1] ?? "";
      const p = path.join(base, f.name);
      const stat = await fs.stat(p);
      out.push({ skillId, version, path: p, size: stat.size, modifiedAt: stat.mtime.toISOString() });
    }
  }
  out.sort((a, b) => (a.skillId === b.skillId ? a.version.localeCompare(b.version) : a.skillId.localeCompare(b.skillId)));
  return out;
}

/** POST /api/workspace/artifacts/delete — 返回是否存在（用于 handler 决定 404 vs 200） */
export async function deleteArtifact({ skillId, version }: { skillId: string; version: string }): Promise<{ deleted: boolean }> {
  const skillIdClean = validateSkillId(skillId);
  const { workspaceDir } = await loadWorkspaceConfig();
  const artifactPath = getWorkspaceStorageArtifactPath({
    workspaceDir,
    skillId: skillIdClean,
    version
  });
  if (!(await fileExists(artifactPath))) {
    return { deleted: false };
  }
  await fs.rm(artifactPath, { force: true });
  return { deleted: true };
}

/** GET /api/workspace/docs/:skillId */
export async function readSkillDoc({
  skillId,
  file,
  limit
}: {
  skillId: string;
  file?: string;
  limit?: number;
}): Promise<WorkspaceDocResponse | { notFound: true }> {
  const skillIdClean = validateSkillId(skillId);
  const { workspaceDir } = await loadWorkspaceConfig();
  const skillDir = getWorkspacePackageSkillDir({ workspaceDir, skillId: skillIdClean });

  const rawFile = (file ?? "").trim();
  const filePath = rawFile ? path.posix.normalize(rawFile.replace(/\\/g, "/")) : "SKILL.md";
  const docPath = path.join(skillDir, ...filePath.split("/"));
  if (!(await fileExists(docPath))) {
    return { notFound: true };
  }

  const stat = await fs.stat(docPath);
  const safeLimit = typeof limit === "number" && Number.isFinite(limit) && limit >= 0 ? Math.floor(limit) : 200_000;

  let content: string;
  let truncated = false;
  if (safeLimit === 0 || stat.size <= safeLimit) {
    content = await fs.readFile(docPath, "utf8");
  } else {
    const fh = await fs.open(docPath, "r");
    try {
      const buf = Buffer.allocUnsafe(safeLimit);
      const { bytesRead } = await fh.read(buf, 0, safeLimit, 0);
      content = buf.subarray(0, bytesRead).toString("utf8");
      truncated = true;
    } finally {
      await fh.close();
    }
  }

  return { skillId: skillIdClean, path: docPath, content, truncated: truncated || undefined, totalSize: stat.size };
}

/** GET /api/workspace/docs/:skillId/files */
export async function listSkillFiles({ skillId }: { skillId: string }): Promise<WorkspaceSkillFile[] | { notFound: true }> {
  const skillIdClean = validateSkillId(skillId);
  const { workspaceDir, packagesDir } = await loadWorkspaceConfig();
  const skillDir = getWorkspacePackageSkillDir({ workspaceDir, skillId: skillIdClean });

  let decl;
  try {
    decl = await readDecl({ packagesDir, skillId: skillIdClean });
  } catch {
    return { notFound: true };
  }

  const files: WorkspaceSkillFile[] = [];
  const seen = new Set<string>();

  const normalize = (p: string) => path.posix.normalize(p.replace(/\\/g, "/"));

  const addFileOrDir = async (relPath: string) => {
    const normalized = normalize(relPath);
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    const abs = path.join(skillDir, ...normalized.split("/"));
    const exists = await fileExists(abs);
    if (!exists) return;
    const stat = await fs.stat(abs);
    if (stat.isDirectory()) {
      files.push({ path: normalized, type: "directory" });
      const entries = await fs.readdir(abs, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name === "." || entry.name === "..") continue;
        await addFileOrDir(`${normalized}/${entry.name}`);
      }
    } else {
      files.push({ path: normalized, type: "file", size: stat.size });
    }
  };

  for (const f of decl.files ?? []) {
    await addFileOrDir(f);
  }

  const hasDoc = await fileExists(path.join(skillDir, "SKILL.md"));
  if (hasDoc && !seen.has("SKILL.md")) {
    const stat = await fs.stat(path.join(skillDir, "SKILL.md"));
    files.push({ path: "SKILL.md", type: "file", size: stat.size });
  }

  files.sort((a, b) => {
    if (a.type !== b.type) return a.type === "directory" ? -1 : 1;
    return a.path.localeCompare(b.path);
  });

  return files;
}
