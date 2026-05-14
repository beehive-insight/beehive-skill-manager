import crypto from "node:crypto";

import type { ProjectRef } from "@beehive-insight/skills-contracts";

import { getWorkspaceStorage } from "./storage.js";

export type SkillsManagerStore = { projects: ProjectRef[] };

const PROJECTS_KEY = "projects/list.json";
const LEGACY_PROJECTS_KEY = "projects.json";

function sha256Hex(s: string): string {
  return crypto.createHash("sha256").update(s).digest("hex");
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function projectId(absProjectDir: string): string {
  return sha256Hex(absProjectDir).slice(0, 12);
}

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

export async function saveStore(params: { workspaceDir: string; store: SkillsManagerStore }): Promise<void> {
  const storage = await getWorkspaceStorage({ workspaceDir: params.workspaceDir });
  const normalized = normalizeStore(params.store);
  await storage.setItemRaw(PROJECTS_KEY, `${JSON.stringify(normalized, null, 2)}\n`);
}
