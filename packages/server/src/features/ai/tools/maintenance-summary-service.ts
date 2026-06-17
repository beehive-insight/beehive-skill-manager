/**
 * maintenance-summary-service.ts — Copilot v1.x L2 P0 全局维护视图。
 *
 * 协议来源：design.md §14.7.1（tool: getGlobalMaintenanceSummary）。
 *
 * 核心职责：
 *   1) 跨 Projects + Workspace 汇总"现在该维护什么"。
 *   2) 严格遵守 limit/分页/截断预算；不输出 absDir 等本机敏感路径。
 *   3) 默认 scope = global；projectIdContext 仅作为"相关性提示"，不强制收窄。
 *
 * 不做自动驾驶：所有写操作必须由用户显式发起（push/publish 等仅生成 Action 卡片，
 * 不在本 service 触发）。
 */
import fs from "node:fs/promises";
import path from "node:path";

import { fileExists, getWorkspacePackagesDir, getWorkspaceStorageDir } from "@beehive-insight/skills-core";
import type {
  GlobalMaintenanceProjectEntry,
  GlobalMaintenancePublishEntry,
  GlobalMaintenanceSkillEntry,
  GlobalMaintenanceSummary,
  GlobalMaintenanceSummaryInput
} from "@beehive-insight/skills-contracts";

import { loadWorkspaceDirFromCwd } from "../../../shared/workspace.js";
import { timeAsync } from "../../../shared/log/debug-logger.js";
import { loadStore, nowIso } from "../../../shared/store/index.js";

import { buildProjectSummary } from "../../projects/projects-service.js";
import { readDecl } from "../../workspace/workspace-content-service.js";

/** 默认 limit / cursor 起点 */
const DEFAULTS = {
  maxProjects: 30,
  maxSkillsPerProject: 200,
  maxNeedsPushPerProject: 50,
  maxNeedsPublish: 100,
  maxReasonChars: 120
};

function clampInt(n: unknown, fallback: number, min: number, max: number): number {
  const v = typeof n === "number" && Number.isFinite(n) ? Math.floor(n) : fallback;
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

function resolveLimits(input: GlobalMaintenanceSummaryInput | undefined): Required<NonNullable<GlobalMaintenanceSummaryInput["limits"]>> {
  const l = input?.limits;
  return {
    maxProjects: clampInt(l?.maxProjects, DEFAULTS.maxProjects, 1, 500),
    maxSkillsPerProject: clampInt(l?.maxSkillsPerProject, DEFAULTS.maxSkillsPerProject, 1, 1000),
    maxNeedsPushPerProject: clampInt(l?.maxNeedsPushPerProject, DEFAULTS.maxNeedsPushPerProject, 1, 500),
    maxNeedsPublish: clampInt(l?.maxNeedsPublish, DEFAULTS.maxNeedsPublish, 1, 1000),
    maxReasonChars: clampInt(l?.maxReasonChars, DEFAULTS.maxReasonChars, 5, 1000)
  };
}

function truncateReason(s: string, maxChars: number): string {
  if (s.length <= maxChars) return s;
  return s.slice(0, Math.max(0, maxChars - 1)).trimEnd() + "…";
}

function buildReason(params: {
  kind: "drift" | "workspace_changed" | "publish_missing";
  driftSummary?: { added: string[]; modified: string[]; deleted: string[] };
  workspaceChanged?: boolean;
  version?: string;
}): string {
  if (params.kind === "publish_missing") {
    return `workspace 真源版本 ${params.version ?? "?"} 未在 storage 中找到对应 artifact`;
  }
  if (params.kind === "workspace_changed") {
    return "workspace 真源 hash 与 project 不一致，且 project 当前无 drift";
  }
  // drift
  const ds = params.driftSummary;
  if (!ds) return "drift=true（无 diff 摘要）";
  const parts: string[] = [];
  if (ds.added.length > 0) parts.push(`+${ds.added.length}`);
  if (ds.modified.length > 0) parts.push(`~${ds.modified.length}`);
  if (ds.deleted.length > 0) parts.push(`-${ds.deleted.length}`);
  return `drift=true (${parts.join(", ") || "no diff entries"})`;
}

/** 把 project 摘要映射成 §14.7.1 的 project entry（带 limit/截断）
 *
 * skillsTotal 必须等于"项目里 skill 的真实总数"（与 sync 状态无关），
 * 由调用方基于 buildProjectSummary 的 summary.skills.length 传入；
 * 这里不再用 needsPush + workspaceChanged 累加，避免与真实总数不一致。
 */
function mapProjectEntry(params: {
  projectId: string;
  label?: string;
  skillsTotal: number;
  needsPush: number;
  workspaceChanged: number;
  synced: number;
  unknown: number;
  needsPushSkills: GlobalMaintenanceSkillEntry[];
  workspaceChangedSkills: GlobalMaintenanceSkillEntry[];
}): GlobalMaintenanceProjectEntry {
  return {
    projectId: params.projectId,
    label: params.label,
    summary: {
      skillsTotal: params.skillsTotal,
      needsPush: params.needsPush,
      workspaceChanged: params.workspaceChanged,
      synced: params.synced,
      unknown: params.unknown
    },
    needsPushSkills: params.needsPushSkills,
    workspaceChangedSkills: params.workspaceChangedSkills
  };
}

/** base64 简单包装（无敏感信息，仅用于 opaque cursor） */
function encodeCursor(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}
function decodeCursor(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return Buffer.from(value, "base64url").toString("utf8");
  } catch {
    return undefined;
  }
}

/**
 * 主入口：构造全局维护视图。
 *
 * 流程：
 *   1) 解析 limit/cursor。
 *   2) 加载 projects 列表（仅 projectRef，不带 skill 内容）。
 *   3) 并发 buildProjectSummary（受 maxProjects 限制）。
 *   4) 提取 needsPush / workspaceChanged / synced 统计。
 *   5) 扫描 workspace storage，列出 "decl.version 在 storage 中找不到 artifact" 的 skills（needsPublish）。
 *   6) 裁剪 + 截断 + 拼 truncated/nextCursor。
 */
export async function buildGlobalMaintenanceSummary(
  input: GlobalMaintenanceSummaryInput | undefined
): Promise<GlobalMaintenanceSummary> {
  return timeAsync("svc.getGlobalMaintenanceSummary", () => buildGlobalMaintenanceSummaryInner(input), {
    scope: input?.projectIdContext ? "with-project-hint" : "global",
    hasLimits: Boolean(input?.limits)
  });
}

async function buildGlobalMaintenanceSummaryInner(
  input: GlobalMaintenanceSummaryInput | undefined
): Promise<GlobalMaintenanceSummary> {
  const limits = resolveLimits(input);
  const projectIdContext = input?.projectIdContext?.trim() || undefined;
  const projectsCursor = decodeCursor(input?.cursor?.projects);
  const needsPublishCursor = decodeCursor(input?.cursor?.needsPublish);

  const workspaceDir = await loadWorkspaceDirFromCwd();
  // workspace.dir 缺失：仍然返回结构（counts/projects 都为空），不抛错；
  // 这样 Copilot 不会因配置未就绪而彻底失能，AI 也能告知用户先配置 workspace。
  if (!workspaceDir) {
    return {
      scope: { type: "global", projectIdContext },
      generatedAt: nowIso(),
      counts: {
        projectsTotal: 0,
        projectsScanned: 0,
        needsPushProjects: 0,
        needsPushSkills: 0,
        needsPublishSkills: 0
      },
      projects: [],
      workspace: { needsPublish: [] },
      truncated: { projects: false, needsPush: false, needsPublish: false },
      nextCursor: {}
    };
  }

  // 1) projects 列表
  const store = await loadStore({ workspaceDir });
  const allProjects = store.projects;

  // projectIdContext 仅作为"相关性提示"：命中时把该项目排在最前，不命中则忽略。
  const orderedProjects = projectIdContext
    ? [
        ...allProjects.filter((p) => p.id === projectIdContext),
        ...allProjects.filter((p) => p.id !== projectIdContext)
      ]
    : allProjects;

  // 2) cursor：跳过前 N 个 project（仅对 project 维度做分页；skill 维度做 limit 截断）
  const startIdx = projectsCursor ? Math.max(0, parseInt(projectsCursor, 10) || 0) : 0;
  const projectsPage = orderedProjects.slice(startIdx, startIdx + limits.maxProjects);
  const projectsTruncated = startIdx + projectsPage.length < orderedProjects.length;

  // 3) 串行 buildProjectSummary（避免一次开太多 fs 操作；MVP 先稳）
  const projectEntries: GlobalMaintenanceProjectEntry[] = [];
  let needsPushProjects = 0;
  let needsPushSkillsTotal = 0;
  let needsPushTruncated = false;

  for (const p of projectsPage) {
    try {
      const { summary } = await buildProjectSummary(p);
      const needsPushList: GlobalMaintenanceSkillEntry[] = [];
      const workspaceChangedList: GlobalMaintenanceSkillEntry[] = [];
      let needsPush = 0;
      let workspaceChanged = 0;
      let synced = 0;
      let unknown = 0;

      for (let i = 0; i < summary.skills.length; i++) {
        const s = summary.skills[i]!;
        const status = s.workspaceSyncStatus ?? "unknown";
        if (status === "project_modified" && s.drift) {
          needsPush += 1;
          if (i < limits.maxSkillsPerProject && needsPushList.length < limits.maxNeedsPushPerProject) {
            needsPushList.push({
              skillId: s.id,
              version: s.version,
              workspaceSyncStatus: "project_modified",
              drift: true,
              reason: truncateReason(
                buildReason({ kind: "drift", driftSummary: s.driftSummary, version: s.version }),
                limits.maxReasonChars
              )
            });
          }
        } else if (status === "workspace_changed") {
          workspaceChanged += 1;
          if (i < limits.maxSkillsPerProject && workspaceChangedList.length < limits.maxNeedsPushPerProject) {
            workspaceChangedList.push({
              skillId: s.id,
              version: s.version,
              workspaceSyncStatus: "workspace_changed",
              drift: false,
              reason: truncateReason(
                buildReason({ kind: "workspace_changed", version: s.version }),
                limits.maxReasonChars
              )
            });
          }
        } else if (status === "synced") {
          synced += 1;
        } else {
          unknown += 1;
        }
      }

      const entry = mapProjectEntry({
        projectId: p.id,
        label: p.label,
        skillsTotal: summary.skills.length,
        needsPush,
        workspaceChanged,
        synced,
        unknown,
        needsPushSkills: needsPushList,
        workspaceChangedSkills: workspaceChangedList
      });
      projectEntries.push(entry);

      if (needsPush > 0) needsPushProjects += 1;
      needsPushSkillsTotal += needsPush;
      if (summary.skills.length > limits.maxSkillsPerProject) needsPushTruncated = true;
      if (needsPush > needsPushList.length) needsPushTruncated = true;
      if (workspaceChanged > workspaceChangedList.length) needsPushTruncated = true;
    } catch {
      // 单个 project 失败时跳过，不影响整体输出；errors 留给 API 层暴露
    }
  }

  // 4) workspace.needsPublish：扫描 packages/<id>/beehive-skill.json，对照 storage
  const packagesDir = getWorkspacePackagesDir({ workspaceDir });
  const storageDir = getWorkspaceStorageDir({ workspaceDir });
  const needsPublish: GlobalMaintenancePublishEntry[] = [];

  if (await fileExists(packagesDir)) {
    const ids = (await safeReaddir(packagesDir)).sort();
    const startNeedsPublish = needsPublishCursor ? Math.max(0, parseInt(needsPublishCursor, 10) || 0) : 0;
    const pageIds = ids.slice(startNeedsPublish, startNeedsPublish + limits.maxNeedsPublish);
    const needsPublishTruncated = startNeedsPublish + pageIds.length < ids.length;

    for (const id of pageIds) {
      try {
        const decl = await readDecl({ packagesDir, skillId: id });
        const version = decl.version;
        const artifactPath = path.join(storageDir, id, `${id}@${version}.tgz`);
        const exists = await fileExists(artifactPath);
        if (!exists) {
          needsPublish.push({
            skillId: id,
            version,
            reason: truncateReason(buildReason({ kind: "publish_missing", version }), limits.maxReasonChars)
          });
        }
      } catch {
        // decl 解析失败：跳过（不强行暴露细节给 AI）
      }
    }

    return {
      scope: { type: "global", projectIdContext },
      generatedAt: nowIso(),
      counts: {
        projectsTotal: allProjects.length,
        projectsScanned: projectEntries.length,
        needsPushProjects,
        needsPushSkills: needsPushSkillsTotal,
        needsPublishSkills: needsPublish.length
      },
      projects: projectEntries,
      workspace: { needsPublish },
      truncated: {
        projects: projectsTruncated,
        needsPush: needsPushTruncated,
        needsPublish: needsPublishTruncated
      },
      nextCursor: {
        projects: projectsTruncated ? encodeCursor(String(startIdx + projectsPage.length)) : undefined,
        needsPublish: needsPublishTruncated ? encodeCursor(String(startNeedsPublish + pageIds.length)) : undefined
      }
    };
  }

  // packages dir 缺失：projects 维度照常返回，needsPublish 空
  return {
    scope: { type: "global", projectIdContext },
    generatedAt: nowIso(),
    counts: {
      projectsTotal: allProjects.length,
      projectsScanned: projectEntries.length,
      needsPushProjects,
      needsPushSkills: needsPushSkillsTotal,
      needsPublishSkills: 0
    },
    projects: projectEntries,
    workspace: { needsPublish: [] },
    truncated: {
      projects: projectsTruncated,
      needsPush: needsPushTruncated,
      needsPublish: false
    },
    nextCursor: {
      projects: projectsTruncated ? encodeCursor(String(startIdx + projectsPage.length)) : undefined
    }
  };
}

async function safeReaddir(dir: string): Promise<string[]> {
  try {
    const ents = await fs.readdir(dir, { withFileTypes: true });
    return ents.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}