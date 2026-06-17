/**
 * search-skills-service.ts — Copilot 工具 search_skills 的 service 实现。
 *
 * 职责：在 workspace 真源 + projects 中按 skillId 模糊匹配（substring + case-insensitive）。
 *
 * Scope 口径：
 * - "all"（默认）：同时扫 workspace + projects
 * - "workspace"：只扫 workspace 真源
 * - "projects"：只扫已注册的 projects
 *
 * 性能/安全：
 * 1) query 强校验（trim + 非空 + 长度 ≤ 200）
 * 2) workspace 真源命中 clamp 到 maxWorkspaceSkills
 * 3) projects 命中按 project 数 + 单 project 命中数双层 clamp
 * 4) 不输出 absDir / projectDir；只暴露 projectId / label
 */
import { fileExists, getWorkspacePackagesDir } from "@beehive-insight/skills-core";
import fs from "node:fs/promises";
import type {
  SearchProjectSkillHit,
  SearchProjectsHit,
  SearchSkillsInput,
  SearchSkillsOutput,
  SearchSkillsScope,
  SearchWorkspaceHit
} from "@beehive-insight/skills-contracts";

import { loadWorkspaceDirFromCwd } from "../../../shared/workspace.js";
import { loadStore } from "../../../shared/store/index.js";

import { buildProjectSummary } from "../../projects/projects-service.js";
import { readDecl } from "../../workspace/workspace-content-service.js";

const QUERY_MAX_LEN = 200;
const DEFAULT_MAX_PROJECTS = 30;
const DEFAULT_MAX_WORKSPACE = 100;
const DEFAULT_MAX_PROJECT_SKILLS = 30;
const HARD_MAX_PROJECTS = 100;
const HARD_MAX_WORKSPACE = 200;
const HARD_MAX_PROJECT_SKILLS = 100;

function clampInt(n: unknown, fallback: number, min: number, max: number): number {
  const v = typeof n === "number" && Number.isFinite(n) ? Math.floor(n) : fallback;
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

function normalizeScope(input: SearchSkillsScope | undefined): SearchSkillsScope {
  if (input === "workspace" || input === "projects") return input;
  return "all";
}

/** 转义 RegExp 特殊字符（search 用 include 而非 regex，故未用） */
function normalizeQuery(input: string): { ok: true; query: string } | { ok: false; reason: string } {
  const trimmed = (input ?? "").trim();
  if (!trimmed) return { ok: false, reason: "query is empty" };
  if (trimmed.length > QUERY_MAX_LEN) return { ok: false, reason: `query length exceeds ${QUERY_MAX_LEN}` };
  return { ok: true, query: trimmed };
}

/** 模糊匹配（substring + case-insensitive） */
function matches(skillId: string, q: string): boolean {
  return skillId.toLowerCase().includes(q.toLowerCase());
}

/** 主入口 */
export async function searchSkills(input: SearchSkillsInput): Promise<SearchSkillsOutput> {
  const norm = normalizeQuery(input.query);
  if (!norm.ok) {
    // 空 query / 超长：返回空结构（不抛错，让 AI 自行重试）
    const scope = normalizeScope(input.scope);
    return {
      query: input.query ?? "",
      scope,
      workspace: { matches: [], total: 0 },
      projects: { matches: [] },
      truncated: { projects: false, workspace: false }
    };
  }
  const query = norm.query;
  const scope = normalizeScope(input.scope);
  const maxProjects = clampInt(input.maxProjects, DEFAULT_MAX_PROJECTS, 1, HARD_MAX_PROJECTS);
  const maxWorkspace = clampInt(input.maxWorkspaceSkills, DEFAULT_MAX_WORKSPACE, 1, HARD_MAX_WORKSPACE);
  const maxProjectSkills = clampInt(input.maxProjectSkills, DEFAULT_MAX_PROJECT_SKILLS, 1, HARD_MAX_PROJECT_SKILLS);

  // ── workspace 命中 ─────────────────────────────────
  let workspaceMatches: SearchWorkspaceHit[] = [];
  let workspaceTotal = 0;
  let workspaceTruncated = false;

  if (scope === "all" || scope === "workspace") {
    const workspaceDir = await loadWorkspaceDirFromCwd();
    if (workspaceDir) {
      const packagesDir = getWorkspacePackagesDir({ workspaceDir });
      if (await fileExists(packagesDir)) {
        const ids = (await fs.readdir(packagesDir, { withFileTypes: true }))
          .filter((e) => e.isDirectory())
          .map((e) => e.name)
          .sort();
        const all = ids.filter((id) => matches(id, query));
        workspaceTotal = all.length;
        const top = all.slice(0, maxWorkspace);
        workspaceTruncated = all.length > top.length;

        for (const id of top) {
          try {
            const decl = await readDecl({ packagesDir, skillId: id });
            workspaceMatches.push({
              skillId: id,
              version: decl.version,
              contentHash: decl.contentHash,
              updatedAt: decl.updatedAt
            });
          } catch {
            workspaceMatches.push({ skillId: id });
          }
        }
      }
    }
  }

  // ── projects 命中 ─────────────────────────────────
  const projectsHits: SearchProjectsHit[] = [];
  let projectsTruncated = false;

  if (scope === "all" || scope === "projects") {
    const workspaceDir = await loadWorkspaceDirFromCwd();
    if (workspaceDir) {
      const store = await loadStore({ workspaceDir });
      const projects = store.projects.slice(0, maxProjects);
      projectsTruncated = store.projects.length > projects.length;

      for (const p of projects) {
        try {
          const { summary } = await buildProjectSummary(p);
          const matched: SearchProjectSkillHit[] = [];
          for (const s of summary.skills) {
            if (matches(s.id, query)) {
              matched.push({
                skillId: s.id,
                version: s.version,
                workspaceSyncStatus: s.workspaceSyncStatus,
                drift: s.drift
              });
              if (matched.length >= maxProjectSkills) break;
            }
          }
          if (matched.length > 0) {
            // matchedTotal = summary.skills 中匹配的实际总数（不是被截断的 matched.length）
            const matchedTotal = summary.skills.reduce(
              (n, s) => (matches(s.id, query) ? n + 1 : n),
              0
            );
            projectsHits.push({
              projectId: p.id,
              label: p.label,
              matches: matched,
              matchedTotal
            });
          }
        } catch {
          // 单个 project 失败跳过
        }
      }
    }
  }

  return {
    query,
    scope,
    workspace: { matches: workspaceMatches, total: workspaceTotal },
    projects: { matches: projectsHits },
    truncated: { projects: projectsTruncated, workspace: workspaceTruncated }
  };
}