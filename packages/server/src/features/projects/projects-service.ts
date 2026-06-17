/**
 * projects-service.ts — projects 特性无状态 service（module of functions）。
 *
 * 来源：原 src/projects.ts（顶层孤儿 service）+ ops/common.ts 的 buildSkillConflict。
 * 关注点：buildProjectSummary（聚合 manifest + skills + drift + workspaceSync） + runDoctor。
 */
import path from "node:path";

import {
  ConfigService,
  detectDrift,
  doctorConfig,
  fileExists,
  findProjectManifest,
  getSkillsRootDir,
  resolveWorkspaceSyncInfo,
  scanInstalledSkills
} from "@beehive-insight/skills-core";
import type { ConfigEntry } from "@beehive-insight/skills-core";
import type { DriftSummary, ProjectRef, ProjectSummary, SkillSummary } from "@beehive-insight/skills-contracts";

export type { ConfigEntry };

function summarizeDrift(diff: { added: string[]; modified: string[]; deleted: string[] } | undefined): DriftSummary | undefined {
  if (!diff) return undefined;
  return { added: diff.added, modified: diff.modified, deleted: diff.deleted };
}

/** 构建项目 summary（含 manifest / skills / drift / workspaceSync / configEntries） */
export async function buildProjectSummary(project: ProjectRef): Promise<{ summary: ProjectSummary; configEntries: ConfigEntry[] }> {
  const configService = new ConfigService();
  const { config, entries } = await configService.loadEffectiveConfigWithEntries({ cwd: project.projectDir, cliOverrides: {} });
  const target = String(config.targets?.default ?? "trae");

  const skillsRootDir = getSkillsRootDir({ projectDir: project.projectDir, target, config });
  const scanRes = await scanInstalledSkills(skillsRootDir);
  const skills: SkillSummary[] = [];
  const errors: ProjectSummary["errors"] = [];

  for (const e of scanRes.errors) {
    errors.push({ kind: "scan", message: String((e.error as Error | undefined)?.message ?? e.error), skillDir: e.skillDir });
  }

  for (const s of scanRes.skills) {
    try {
      const drift = await detectDrift({ skillDir: s.dir, meta: s.meta });
      const sync = await resolveWorkspaceSyncInfo({
        workspaceDir: config.workspace?.dir,
        skillId: s.meta.id,
        meta: s.meta,
        drift: drift.drift
      });
      skills.push({
        id: s.meta.id,
        version: s.meta.version,
        target: s.meta.target,
        installedAt: s.meta.installedAt,
        source: s.meta.source,
        drift: drift.drift,
        driftSummary: summarizeDrift(drift.diff),
        workspaceSyncStatus: sync.status,
        projectContentHash: sync.projectContentHash,
        workspaceContentHash: sync.workspaceContentHash,
        workspaceUpdatedAt: sync.workspaceUpdatedAt,
        workspaceVersion: sync.workspaceVersion,
        dir: s.dir
      });
    } catch (e) {
      errors.push({ kind: "drift", message: String((e as Error | undefined)?.message ?? e), skillDir: s.dir });
      skills.push({
        id: s.meta.id,
        version: s.meta.version,
        target: s.meta.target,
        installedAt: s.meta.installedAt,
        source: s.meta.source,
        drift: true,
        dir: s.dir
      });
    }
  }

  const manifestFound = Boolean(await findProjectManifest({ cwd: project.projectDir }));
  const stateFound =
    (await fileExists(path.join(project.projectDir, "beehive-manifest.state.yaml"))) ||
    (await fileExists(path.join(project.projectDir, "beehive-manifest.state.yml"))) ||
    (await fileExists(path.join(project.projectDir, "beehive-manifest.state.json")));

  return {
    summary: { project, manifestFound, stateFound, skills, errors },
    configEntries: entries
  };
}

/** 跑一次 doctor（基于项目目录的 ConfigService 加载 + doctorConfig） */
export async function runDoctor(projectDir: string) {
  const configService = new ConfigService();
  const { config } = await configService.loadEffectiveConfig({ cwd: projectDir, cliOverrides: {} });
  return doctorConfig(config);
}
