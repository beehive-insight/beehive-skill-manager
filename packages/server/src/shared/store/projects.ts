/**
 * shared/store/projects.ts — projects store 持久化（读 / 写 / 哈希化 id / 迁移）。
 *
 * 来源：原 src/store/projects.ts。
 *
 * projectId 用绝对路径的 SHA1 前 12 位（hex），保证同一 projectDir 永远得到同一 id。
 * 旧实现用 path.basename —— 不同项目同名会冲突，已废弃。
 */
import crypto from "node:crypto";

import type { ProjectRef } from "@beehive-insight/skills-contracts";

import { getWorkspaceStorage } from "./storage.js";

export type SkillsManagerStore = { projects: ProjectRef[] };

const PROJECTS_KEY = "projects/list.json";
const LEGACY_PROJECTS_KEY = "projects.json";

function sha256Hex(s: string): string {
  return crypto.createHash("sha256").update(s).digest("hex");
}

/** ISO-8601 UTC 当前时间 */
export function nowIso(): string {
  return new Date().toISOString();
}

/** projectDir 的稳定 hash id（hex 12 位） */
export function projectId(absProjectDir: string): string {
  return sha256Hex(absProjectDir).slice(0, 12);
}

/** 规范化 store 结构（丢弃异常条目 + 按 id 排序） */
function normalizeStore(jsonVal: unknown): SkillsManagerStore {
  if (!jsonVal || typeof jsonVal !== "object" || Array.isArray(jsonVal)) return { projects: [] };
  const obj = jsonVal as Record<string, unknown>;
  const projects = Array.isArray(obj.projects) ? (obj.projects as unknown[]) : [];
  const normalized: ProjectRef[] = [];
  for (const item of projects) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const o = item as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.projectDir !== "string") continue;
    normalized.push({
      id: o.id,
      projectDir: o.projectDir,
      label: typeof o.label === "string" ? o.label : undefined,
      addedAt: typeof o.addedAt === "string" ? o.addedAt : nowIso()
    });
  }
  normalized.sort((a, b) => a.id.localeCompare(b.id));
  return { projects: normalized };
}

/**
 * 读 store。优先新路径 projects/list.json；旧路径 projects.json 兼容（首次访问会迁移到新路径）。
 */
export async function loadStore(params: { workspaceDir: string }): Promise<SkillsManagerStore> {
  const storage = await getWorkspaceStorage({ workspaceDir: params.workspaceDir });
  const raw = await storage.getItemRaw(PROJECTS_KEY);
  if (raw != null) {
    const jsonVal = JSON.parse(String(raw)) as unknown;
    return normalizeStore(jsonVal);
  }

  const legacyRaw = await storage.getItemRaw(LEGACY_PROJECTS_KEY);
  if (legacyRaw == null) return { projects: [] };

  const legacyJsonVal = JSON.parse(String(legacyRaw)) as unknown;
  const migrated = normalizeStore(legacyJsonVal);
  await storage.setItemRaw(PROJECTS_KEY, `${JSON.stringify(migrated, null, 2)}\n`);
  await storage.removeItem(LEGACY_PROJECTS_KEY).catch(() => {});
  return migrated;
}

/** 写 store（先 normalize 再写） */
export async function saveStore(params: { workspaceDir: string; store: SkillsManagerStore }): Promise<void> {
  const storage = await getWorkspaceStorage({ workspaceDir: params.workspaceDir });
  const normalized = normalizeStore(params.store);
  await storage.setItemRaw(PROJECTS_KEY, `${JSON.stringify(normalized, null, 2)}\n`);
}
