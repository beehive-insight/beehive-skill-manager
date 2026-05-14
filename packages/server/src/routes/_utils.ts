import fs from "node:fs/promises";
import path from "node:path";

import {
  ConfigService,
  ensureDir,
  getWorkspacePackagesDir,
  getWorkspaceStorageDir
} from "@beehive-insight/skills-core";
import type { InstallSource } from "@beehive-insight/skills-contracts";

// ── Type guard ────────────────────────────────────────────────

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

// ── Request body helpers ──────────────────────────────────────

export function readSource(v: unknown): InstallSource | undefined {
  if (v === "workspace" || v === "dir") return v;
  return undefined;
}

// ── Error helpers ─────────────────────────────────────────────

export function badRequest(message: string): Error & { status: number } {
  const e = new Error(message) as Error & { status: number };
  e.status = 400;
  return e;
}

export function respondWorkspaceDirMissing(res: any) {
  res.status(400).json({ error: "bad_request", message: "workspace.dir 缺失" });
}

// ── Validation ────────────────────────────────────────────────

export function validateSkillId(skillId: string): string {
  const id = skillId.trim();
  if (!id) throw badRequest("skillId 缺失");
  if (!/^[a-z0-9][a-z0-9-_]*$/i.test(id)) throw badRequest(`skillId 非法: ${id}`);
  return id;
}

export function validateVersion(version: string): string {
  const v = version.trim();
  if (!v) throw badRequest("version 缺失");
  if (/[\\/]/.test(v) || v.includes("..")) throw badRequest(`version 非法: ${v}`);
  return v;
}

// ── String helpers ────────────────────────────────────────────

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ── Config / workspace 加载 ──────────────────────────────────

export async function loadWorkspaceDirFromCwd(): Promise<string | undefined> {
  const configService = new ConfigService();
  const { config } = await configService.loadEffectiveConfig({ cwd: process.cwd(), cliOverrides: {} });
  const workspaceDir = String(config.workspace?.dir ?? "").trim();
  if (!workspaceDir) return undefined;
  return path.resolve(workspaceDir);
}

export async function loadWorkspaceConfig(): Promise<{ workspaceDir: string; packagesDir: string; storageDir: string }> {
  const configService = new ConfigService();
  const { config } = await configService.loadEffectiveConfig({ cwd: process.cwd(), cliOverrides: {} });
  const workspaceDir = String(config.workspace?.dir ?? "").trim();
  if (!workspaceDir) throw badRequest("workspace.dir 缺失");
  const abs = path.resolve(workspaceDir);
  const packagesDir = getWorkspacePackagesDir({ workspaceDir: abs });
  const storageDir = getWorkspaceStorageDir({ workspaceDir: abs });
  return { workspaceDir: abs, packagesDir, storageDir };
}

// ── File system helpers ───────────────────────────────────────

export async function safeCopyDir(params: { fromDir: string; toDir: string }) {
  const root = path.resolve(params.fromDir);
  const target = path.resolve(params.toDir);
  await ensureDir(target);

  async function walk(rel: string) {
    const absFrom = path.join(root, rel);
    const entries = await fs.readdir(absFrom, { withFileTypes: true });
    for (const ent of entries) {
      if (ent.name === "." || ent.name === "..") continue;
      const nextRel = rel ? path.join(rel, ent.name) : ent.name;
      const from = path.join(root, nextRel);
      const to = path.join(target, nextRel);

      if (ent.isDirectory()) {
        await ensureDir(to);
        await walk(nextRel);
        continue;
      }
      if (ent.isFile()) {
        await ensureDir(path.dirname(to));
        await fs.copyFile(from, to);
        continue;
      }
    }
  }

  await walk("");
}
