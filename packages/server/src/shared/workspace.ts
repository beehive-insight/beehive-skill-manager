/**
 * shared/workspace.ts — workspace 配置加载 + 文件系统 helper（跨切关注点）。
 *
 * 来源：原 src/routes/_utils.ts 拆分。
 * 准入原因：workspace / projects / ai 三个特性的 router 都需要从 cwd 加载 beehive-skill-config.yaml 里的 workspace.dir。
 */
import fs from "node:fs/promises";
import path from "node:path";

import { ConfigService, ensureDir, getWorkspacePackagesDir, getWorkspaceStorageDir } from "@beehive-insight/skills-core";

/**
 * 从 cwd 加载 beehive-skill-config.yaml，返回 workspace.dir 的绝对路径；缺失返回 undefined。
 *
 * 注意：cwd 固定用 process.cwd()，不是项目目录或某个请求参数。
 * 原因：项目级 beehive-skill-config.yaml 通常位于工作区根目录（与 .trae 平级），
 * 而不是项目目录内。CLI 启动时 cwd 就是工作区根目录。
 */
export async function loadWorkspaceDirFromCwd(): Promise<string | undefined> {
  const configService = new ConfigService();
  const { config } = await configService.loadEffectiveConfig({ cwd: process.cwd(), cliOverrides: {} });
  const workspaceDir = String(config.workspace?.dir ?? "").trim();
  if (!workspaceDir) return undefined;
  return path.resolve(workspaceDir);
}

/**
 * 加载 workspace 全套目录（workspaceDir / packagesDir / storageDir）。
 * 缺 workspace.dir 时抛出 status=400 Error（被 errorHandler 识别为 400）。
 */
export async function loadWorkspaceConfig(): Promise<{ workspaceDir: string; packagesDir: string; storageDir: string }> {
  const configService = new ConfigService();
  const { config } = await configService.loadEffectiveConfig({ cwd: process.cwd(), cliOverrides: {} });
  const workspaceDir = String(config.workspace?.dir ?? "").trim();
  if (!workspaceDir) {
    const e = new Error("workspace.dir 缺失") as Error & { status: number };
    e.status = 400;
    throw e;
  }
  const abs = path.resolve(workspaceDir);
  const packagesDir = getWorkspacePackagesDir({ workspaceDir: abs });
  const storageDir = getWorkspaceStorageDir({ workspaceDir: abs });
  return { workspaceDir: abs, packagesDir, storageDir };
}

/** 递归复制目录（被 workspace-pack-service.importSkill 用） */
export async function safeCopyDir(params: { fromDir: string; toDir: string }): Promise<void> {
  const root = path.resolve(params.fromDir);
  const target = path.resolve(params.toDir);
  await ensureDir(target);

  async function walk(rel: string): Promise<void> {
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
