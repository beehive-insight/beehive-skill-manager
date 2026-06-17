/**
 * projects 特性 upgrade 操作（prepareUpgrade / applyUpgrade）。
 *
 * 来源：原 src/ops/upgrade.ts。
 */
import fs from "node:fs/promises";
import path from "node:path";

import {
  createTempDir,
  detectDrift,
  extractTarballToTempDir,
  fileExists,
  getDirTarball,
  getSkillDir,
  getWorkspaceTarball,
  installFilesFromExtractedDir,
  pushManagedFilesToWorkspace,
  readDirSkillVersion,
  readSkillMeta,
  removeTempDir,
  SKILL_META_FILENAME,
  updateProjectStateFromDisk
} from "@beehive-insight/skills-core";
import type { SkillArtifact } from "@beehive-insight/skills-core";
import type {
  AllowedConflictAction,
  ApplyItemResult,
  ApplyResponse,
  DriftSummary,
  PrepareItemResult,
  PrepareResponse,
  UpgradeApplyRequest,
  UpgradePrepareRequest
} from "@beehive-insight/skills-contracts";

import { backupDir, loadConfigForProject } from "./common.js";

function summarizeDrift(diff: { added: string[]; modified: string[]; deleted: string[] } | undefined): DriftSummary | undefined {
  if (!diff) return undefined;
  return { added: diff.added, modified: diff.modified, deleted: diff.deleted };
}

function resolutionMap(resolutions: UpgradeApplyRequest["resolutions"]): Map<string, AllowedConflictAction> {
  const m = new Map<string, AllowedConflictAction>();
  for (const r of resolutions ?? []) {
    if (r && typeof r.skillId === "string" && typeof r.action === "string") m.set(r.skillId, r.action);
  }
  return m;
}

async function applyResolution(params: {
  action: AllowedConflictAction;
  skillDir: string;
  workspaceDir?: string;
}): Promise<{ status: "continue" } | { status: "skipped"; message: string }> {
  if (params.action === "abort") return { status: "skipped", message: "已取消" };
  if (params.action === "discard") {
    await fs.rm(params.skillDir, { recursive: true, force: true });
    return { status: "continue" };
  }
  if (params.action === "backup") {
    await backupDir(params.skillDir);
    return { status: "continue" };
  }
  if (params.action === "push") {
    const workspaceDir = params.workspaceDir;
    if (!workspaceDir) throw new Error("workspace.dir 缺失，无法 push");
    const meta = await readSkillMeta(path.join(params.skillDir, SKILL_META_FILENAME));
    if (!meta) throw new Error(`缺少 ${SKILL_META_FILENAME}，无法 push`);
    await pushManagedFilesToWorkspace({ workspaceDir, skillDir: params.skillDir, meta, overwrite: true });
    await fs.rm(params.skillDir, { recursive: true, force: true });
    return { status: "continue" };
  }
  return { status: "skipped", message: `未知 action: ${String(params.action)}` };
}

/** POST /api/projects/:id/upgrade/prepare */
export async function prepareUpgrade(params: { projectDir: string; req: UpgradePrepareRequest }): Promise<PrepareResponse> {
  const { config, target, errors } = await loadConfigForProject({ projectDir: params.projectDir, source: params.req.source });
  const allowBackup = Boolean(config.install?.actions?.allowed?.allowBackup);
  const allowDiscard = Boolean(config.install?.actions?.allowed?.allowDiscard);
  const allowPush = Boolean(config.install?.actions?.allowed?.allowPush);
  const onDrift = String(config.install?.strategy?.onDrift ?? "prompt");
  const source = (params.req.source ?? config.install?.source?.default ?? "workspace") as "workspace" | "dir";

  const items: PrepareItemResult[] = [];
  if (errors.length) {
    const msg = errors.join("; ");
    for (const it of params.req.items ?? []) items.push({ status: "error", skillId: String((it as any)?.skillId ?? ""), error: msg });
    return { items };
  }

  for (const it of params.req.items ?? []) {
    const skillId = typeof it.skillId === "string" ? it.skillId.trim() : "";
    if (!skillId) {
      items.push({ status: "error", skillId: "", error: "skillId 缺失" });
      continue;
    }
    const toVersion = typeof it.toVersion === "string" ? it.toVersion.trim() : undefined;
    if (source === "workspace" && !toVersion) {
      items.push({ status: "error", skillId, error: "source=workspace 时 toVersion 必填" });
      continue;
    }

    const skillDir = getSkillDir({ projectDir: params.projectDir, target, config, skillId });
    if (!(await fileExists(skillDir))) {
      items.push({ status: "error", skillId, error: `未找到 skill: ${skillId}` });
      continue;
    }
    const meta = await readSkillMeta(path.join(skillDir, SKILL_META_FILENAME));
    if (!meta) {
      items.push({ status: "error", skillId, error: `缺少 ${SKILL_META_FILENAME}: ${skillDir}` });
      continue;
    }

    const driftRes = await detectDrift({ skillDir, meta });
    if (driftRes.drift) {
      if (onDrift === "fail") {
        items.push({ status: "error", skillId, error: "检测到 drift，已拒绝（onDrift=fail）" });
        continue;
      }
      const allowedActions: AllowedConflictAction[] = ["abort"];
      if (allowDiscard) allowedActions.push("discard");
      if (allowBackup) allowedActions.push("backup");
      if (allowPush) allowedActions.push("push");
      items.push({
        status: "conflict",
        skillId,
        conflict: { kind: "drift", allowedActions, driftSummary: summarizeDrift(driftRes.diff) }
      });
      continue;
    }

    items.push({ status: "ready", skillId });
  }

  return { items };
}

/** POST /api/projects/:id/upgrade/apply */
export async function applyUpgrade(params: { projectDir: string; req: UpgradeApplyRequest }): Promise<ApplyResponse> {
  const { config, target, errors } = await loadConfigForProject({ projectDir: params.projectDir, source: params.req.source });
  const allowBackup = Boolean(config.install?.actions?.allowed?.allowBackup);
  const allowDiscard = Boolean(config.install?.actions?.allowed?.allowDiscard);
  const allowPush = Boolean(config.install?.actions?.allowed?.allowPush);
  const onDrift = String(config.install?.strategy?.onDrift ?? "prompt");
  const source = (params.req.source ?? config.install?.source?.default ?? "workspace") as "workspace" | "dir";
  const workspaceDir = typeof config.workspace?.dir === "string" ? config.workspace.dir : undefined;

  const items: ApplyItemResult[] = [];
  if (errors.length) {
    const msg = errors.join("; ");
    for (const it of params.req.items ?? []) items.push({ status: "error", skillId: String((it as any)?.skillId ?? ""), error: msg });
    return { items };
  }

  const resMap = resolutionMap(params.req.resolutions);

  for (const it of params.req.items ?? []) {
    const skillId = typeof it.skillId === "string" ? it.skillId.trim() : "";
    if (!skillId) {
      items.push({ status: "error", skillId: "", error: "skillId 缺失" });
      continue;
    }

    try {
      const skillDir = getSkillDir({ projectDir: params.projectDir, target, config, skillId });
      if (!(await fileExists(skillDir))) throw new Error(`未找到 skill: ${skillId}`);

      const meta = await readSkillMeta(path.join(skillDir, SKILL_META_FILENAME));
      if (!meta) throw new Error(`缺少 ${SKILL_META_FILENAME}: ${skillDir}`);

      let toVersion = typeof it.toVersion === "string" ? it.toVersion.trim() : undefined;
      if (source === "dir") {
        const dirVersion = await readDirSkillVersion({ rootDir: String(config.install?.source?.dir), skillId });
        if (toVersion && toVersion !== dirVersion) throw new Error(`dir skill 版本不一致: ${skillId}（参数=${toVersion}，目录=${dirVersion}）`);
        toVersion = dirVersion;
      }
      if (source === "workspace" && !toVersion) throw new Error("source=workspace 时 toVersion 必填");

      const driftRes = await detectDrift({ skillDir, meta });
      if (driftRes.drift) {
        if (onDrift === "fail") throw new Error("检测到 drift，已拒绝（onDrift=fail）");
        const action = resMap.get(skillId);
        if (!action) throw new Error("检测到 drift，需要 resolution");
        const allowed = new Set<AllowedConflictAction>(["abort"]);
        if (allowDiscard) allowed.add("discard");
        if (allowBackup) allowed.add("backup");
        if (allowPush) allowed.add("push");
        if (!allowed.has(action)) throw new Error(`resolution 不被允许: ${action}`);
        const res = await applyResolution({ action, skillDir, workspaceDir });
        if (res.status === "skipped") {
          items.push({ status: "skipped", skillId, message: res.message });
          continue;
        }
      }

      if (!driftRes.drift && String(toVersion) === String(meta.version)) {
        items.push({ status: "skipped", skillId, message: "已是目标版本" });
        continue;
      }

      if (await fileExists(skillDir)) await fs.rm(skillDir, { recursive: true, force: true });

      let tarball: Buffer;
      let artifact: SkillArtifact | undefined;
      if (source === "workspace") {
        const r = await getWorkspaceTarball({ workspaceDir: String(workspaceDir), skillId, version: String(toVersion) });
        tarball = r.tarball;
        artifact = r.artifact;
      } else {
        const r = await getDirTarball({ rootDir: String(config.install?.source?.dir), skillId });
        tarball = r.tarball;
      }

      const tempDir = await createTempDir("beehive-upgrade-");
      try {
        const extracted = await extractTarballToTempDir({ tarball, tempDir });
        await installFilesFromExtractedDir({
          extractedDir: extracted,
          projectDir: params.projectDir,
          target,
          config,
          skillId,
          version: String(toVersion),
          source,
          artifact
        });
      } finally {
        await removeTempDir(tempDir);
      }

      const stateRes = await updateProjectStateFromDisk({ projectDir: params.projectDir, target, config });
      if (stateRes.errors.length) throw new Error("state 写入时无法读取部分 meta");

      items.push({ status: "ok", skillId });
    } catch (e) {
      items.push({ status: "error", skillId, error: String((e as Error | undefined)?.message ?? e) });
    }
  }

  return { items };
}
