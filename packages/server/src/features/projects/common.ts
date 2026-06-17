/**
 * projects 特性内部共享 helper（仅本特性内使用，不属于 shared/）。
 */
import fs from "node:fs/promises";
import path from "node:path";

import { ConfigService, detectDrift, fileExists, readSkillMeta, SKILL_META_FILENAME } from "@beehive-insight/skills-core";
import type { Config } from "@beehive-insight/skills-core";
import type { AllowedConflictAction, DriftSummary, InstallSource, OperationConflict } from "@beehive-insight/skills-contracts";

function summarizeDrift(diff: { added: string[]; modified: string[]; deleted: string[] } | undefined): DriftSummary | undefined {
  if (!diff) return undefined;
  return { added: diff.added, modified: diff.modified, deleted: diff.deleted };
}

/** 把一个已存在的 skill 目录重命名加 .backup.<ts> 后缀，返回 backup 路径 */
export async function backupDir(dir: string): Promise<string> {
  const ts = new Date().toISOString().replaceAll(":", "-");
  const backup = `${dir}.backup.${ts}`;
  await fs.rename(dir, backup);
  return backup;
}

/**
 * 加载某项目用的 ConfigService 配置。
 * cwd 固定用 process.cwd() 而非 params.projectDir。
 * 原因：项目级 beehive-skill-config.yaml 通常位于工作区根目录（与 .trae 平级），
 * 而不是项目目录内。旧实现用 projectDir 读不到，导致 workspace.dir 等关键配置丢失。
 */
export async function loadConfigForProject(params: {
  projectDir: string;
  source?: InstallSource;
}): Promise<{ config: Config; target: string; errors: string[] }> {
  const configService = new ConfigService();
  const cliOverrides: Config = {};
  if (params.source) cliOverrides.install = { ...(cliOverrides.install ?? {}), source: { ...((cliOverrides.install ?? {}).source ?? {}), default: params.source } };
  const { config } = await configService.loadEffectiveConfig({ cwd: process.cwd(), cliOverrides });
  const errors = configService.validateConfig(config);
  const target = String(config.targets?.default ?? "trae");
  return { config, target, errors };
}

export async function buildSkillConflict(params: {
  skillDir: string;
  allowBackup: boolean;
  allowDiscard: boolean;
  allowPush: boolean;
}): Promise<
  | { status: "missing_meta"; message: string }
  | { status: "ok"; metaFound: true; meta: NonNullable<Awaited<ReturnType<typeof readSkillMeta>>>; drift: boolean; conflict?: OperationConflict }
> {
  if (!(await fileExists(params.skillDir))) {
    return { status: "missing_meta", message: `skillDir 不存在: ${params.skillDir}` };
  }
  const meta = await readSkillMeta(path.join(params.skillDir, SKILL_META_FILENAME));
  if (!meta) return { status: "missing_meta", message: `缺少 ${SKILL_META_FILENAME}: ${params.skillDir}` };

  const driftRes = await detectDrift({ skillDir: params.skillDir, meta });
  if (!driftRes.drift) {
    return { status: "ok", metaFound: true, meta, drift: false };
  }

  const allowedActions: AllowedConflictAction[] = ["abort"];
  if (params.allowDiscard) allowedActions.push("discard");
  if (params.allowBackup) allowedActions.push("backup");
  if (params.allowPush) allowedActions.push("push");

  return {
    status: "ok",
    metaFound: true,
    meta,
    drift: true,
    conflict: {
      kind: "drift",
      allowedActions,
      driftSummary: summarizeDrift(driftRes.diff)
    }
  };
}
