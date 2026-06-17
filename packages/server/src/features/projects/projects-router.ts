/**
 * ProjectsRouter — /api/projects/* 路由注册入口。
 *
 * 形态：Router-as-a-Class + 静态 setup(app) + class field handlers。
 * 约定见 server-architecture-design.md §2。
 *
 * URL 前缀 `/api/projects` 直接 inline 在 setup() 内——只此一处使用，提常量无收益。
 */
import fs from "node:fs/promises";
import path from "node:path";

import express, { Router, type Request, type Response, type NextFunction } from "express";
import type {
  InstallApplyRequest,
  InstallPrepareRequest,
  ProjectRef,
  PushRequest,
  UninstallRequest,
  UpgradeApplyRequest,
  UpgradePrepareRequest
} from "@beehive-insight/skills-contracts";

import { badRequest, isPlainObject, readSource, respondWorkspaceDirMissing } from "../../shared/http.js";
import { loadWorkspaceDirFromCwd } from "../../shared/workspace.js";
import { loadStore, nowIso, projectId, saveStore } from "../../shared/store/index.js";

import { buildProjectSummary, runDoctor } from "./projects-service.js";
import { applyInstall, prepareInstall } from "./install.js";
import { applyUpgrade, prepareUpgrade } from "./upgrade.js";
import { applyUninstall } from "./uninstall.js";
import { applyPush } from "./push.js";

type ProjectsServices = {
  buildProjectSummary: typeof buildProjectSummary;
  runDoctor: typeof runDoctor;
  prepareInstall: typeof prepareInstall;
  applyInstall: typeof applyInstall;
  prepareUpgrade: typeof prepareUpgrade;
  applyUpgrade: typeof applyUpgrade;
  applyUninstall: typeof applyUninstall;
  applyPush: typeof applyPush;
};

export class ProjectsRouter {
  private static createServices(): ProjectsServices {
    return { buildProjectSummary, runDoctor, prepareInstall, applyInstall, prepareUpgrade, applyUpgrade, applyUninstall, applyPush };
  }

  static setup(app: express.Express): void {
    const router = Router();
    const services = this.createServices();
    const instance = new ProjectsRouter(router, services);
    instance.registerRoutes();
    app.use("/api/projects", router);
  }

  constructor(
    private readonly router: Router,
    private readonly services: ProjectsServices
  ) {}

  private registerRoutes(): void {
    // 只读
    this.router.get("/", this.handleList);
    this.router.get("/:id/summary", this.handleGetSummary);
    this.router.get("/:id/config", this.handleGetConfig);
    this.router.get("/:id/doctor", this.handleGetDoctor);

    // 写入
    this.router.post("/", this.handleAdd);
    this.router.delete("/:id", this.handleDelete);
    this.router.post("/:id/install/prepare", this.handleInstallPrepare);
    this.router.post("/:id/install/apply", this.handleInstallApply);
    this.router.post("/:id/upgrade/prepare", this.handleUpgradePrepare);
    this.router.post("/:id/upgrade/apply", this.handleUpgradeApply);
    this.router.post("/:id/uninstall", this.handleUninstall);
    this.router.post("/:id/push", this.handlePush);
  }

  // ── 只读 handler ──────────────────────────────────────────────

  private handleList = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const workspaceDir = await loadWorkspaceDirFromCwd();
      if (!workspaceDir) {
        respondWorkspaceDirMissing(res);
        return;
      }
      const store = await loadStore({ workspaceDir });
      res.status(200).json(store.projects);
    } catch (e) {
      next(e);
    }
  };

  private handleGetSummary = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const project = await this.requireProject(req, res);
      if (!project) return;
      const { summary } = await this.services.buildProjectSummary(project);
      res.status(200).json(summary);
    } catch (e) {
      next(e);
    }
  };

  private handleGetConfig = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const project = await this.requireProject(req, res);
      if (!project) return;
      const { configEntries } = await this.services.buildProjectSummary(project);
      res.status(200).json(configEntries);
    } catch (e) {
      next(e);
    }
  };

  private handleGetDoctor = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const project = await this.requireProject(req, res);
      if (!project) return;
      const result = await this.services.runDoctor(project.projectDir);
      res.status(200).json(result);
    } catch (e) {
      next(e);
    }
  };

  // ── 写入 handler ──────────────────────────────────────────────

  private handleAdd = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const workspaceDir = await loadWorkspaceDirFromCwd();
      if (!workspaceDir) {
        respondWorkspaceDirMissing(res);
        return;
      }
      const body = (req.body ?? {}) as unknown;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw badRequest("body 必须是 object");
      }
      const obj = body as Record<string, unknown>;
      const projectDir = typeof obj.projectDir === "string" ? obj.projectDir.trim() : "";
      const label = typeof obj.label === "string" ? obj.label.trim() : undefined;
      if (!projectDir) throw badRequest("projectDir 缺失");

      const abs = path.resolve(projectDir);
      const statOk = await fs
        .stat(abs)
        .then((s) => s.isDirectory())
        .catch(() => false);
      if (!statOk) throw badRequest(`projectDir 不存在或不是目录: ${abs}`);

      const id = projectId(abs);
      const store = await loadStore({ workspaceDir });
      const existing = store.projects.find((p) => p.id === id);
      const nextProject: ProjectRef = existing ?? { id, projectDir: abs, label, addedAt: nowIso() };
      nextProject.projectDir = abs;
      if (label) nextProject.label = label;

      const filtered = store.projects.filter((p) => p.id !== id);
      filtered.push(nextProject);
      filtered.sort((a, b) => a.id.localeCompare(b.id));
      await saveStore({ workspaceDir, store: { projects: filtered } });
      res.status(200).json(nextProject);
    } catch (e) {
      next(e);
    }
  };

  private handleDelete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const workspaceDir = await loadWorkspaceDirFromCwd();
      if (!workspaceDir) {
        respondWorkspaceDirMissing(res);
        return;
      }
      const id = String(req.params.id ?? "");
      const store = await loadStore({ workspaceDir });
      const nextProjects = store.projects.filter((p) => p.id !== id);
      await saveStore({ workspaceDir, store: { projects: nextProjects } });
      res.status(200).json({ ok: true });
    } catch (e) {
      next(e);
    }
  };

  private handleInstallPrepare = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const project = await this.requireProject(req, res);
      if (!project) return;
      const reqObj = parseInstallPrepareBody(req.body);
      const result = await this.services.prepareInstall({ projectDir: project.projectDir, req: reqObj });
      res.status(200).json(result);
    } catch (e) {
      next(e);
    }
  };

  private handleInstallApply = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const project = await this.requireProject(req, res);
      if (!project) return;
      const reqObj = parseInstallApplyBody(req.body);
      const result = await this.services.applyInstall({ projectDir: project.projectDir, req: reqObj });
      res.status(200).json(result);
    } catch (e) {
      next(e);
    }
  };

  private handleUpgradePrepare = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const project = await this.requireProject(req, res);
      if (!project) return;
      const reqObj = parseUpgradePrepareBody(req.body);
      const result = await this.services.prepareUpgrade({ projectDir: project.projectDir, req: reqObj });
      res.status(200).json(result);
    } catch (e) {
      next(e);
    }
  };

  private handleUpgradeApply = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const project = await this.requireProject(req, res);
      if (!project) return;
      const reqObj = parseUpgradeApplyBody(req.body);
      const result = await this.services.applyUpgrade({ projectDir: project.projectDir, req: reqObj });
      res.status(200).json(result);
    } catch (e) {
      next(e);
    }
  };

  private handleUninstall = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const project = await this.requireProject(req, res);
      if (!project) return;
      const reqObj = parseUninstallBody(req.body);
      const result = await this.services.applyUninstall({ projectDir: project.projectDir, req: reqObj });
      res.status(200).json(result);
    } catch (e) {
      next(e);
    }
  };

  private handlePush = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const project = await this.requireProject(req, res);
      if (!project) return;
      const body = req.body as unknown;
      if (!isPlainObject(body)) throw badRequest("body 必须是 object");
      const skillId = typeof (body as any).skillId === "string" ? (body as any).skillId : "";
      const reqObj: PushRequest = { skillId };
      const result = await this.services.applyPush({ projectDir: project.projectDir, req: reqObj });
      res.status(200).json(result);
    } catch (e) {
      next(e);
    }
  };

  // ── helpers（仅本 router 用）────────────────────────────────

  /**
   * 通过 :id 从 store 找 project。找到 → 返回；没 workspace.dir → 400；找不到 → 404 + 写完 res 后返回 undefined。
   */
  private async requireProject(req: Request, res: Response): Promise<ProjectRef | undefined> {
    const workspaceDir = await loadWorkspaceDirFromCwd();
    if (!workspaceDir) {
      respondWorkspaceDirMissing(res);
      return undefined;
    }
    const id = String(req.params.id ?? "");
    const store = await loadStore({ workspaceDir });
    const project = store.projects.find((p) => p.id === id);
    if (!project) {
      res.status(404).json({ error: "not_found" });
      return undefined;
    }
    return project;
  }
}

// ── request body parser（仅本 router 用）─────────────────────

function parseInstallItems(raw: unknown): InstallPrepareRequest["items"] {
  if (!Array.isArray(raw)) throw badRequest("items 必须是 array");
  return raw.map((it) => ({
    skillId: isPlainObject(it) && typeof it.skillId === "string" ? it.skillId : "",
    version: isPlainObject(it) && typeof it.version === "string" ? it.version : undefined,
    packageName: isPlainObject(it) && typeof it.packageName === "string" ? it.packageName : undefined
  }));
}

function parseResolutions(raw: unknown): InstallApplyRequest["resolutions"] {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter((r) => isPlainObject(r))
    .map((r) => ({
      skillId: typeof (r as any).skillId === "string" ? (r as any).skillId : "",
      action: (r as any).action
    }));
}

function parseInstallPrepareBody(body: unknown): InstallPrepareRequest {
  if (!isPlainObject(body)) throw badRequest("body 必须是 object");
  return {
    source: readSource((body as any).source),
    items: parseInstallItems((body as any).items)
  };
}

function parseInstallApplyBody(body: unknown): InstallApplyRequest {
  if (!isPlainObject(body)) throw badRequest("body 必须是 object");
  return {
    source: readSource((body as any).source),
    items: parseInstallItems((body as any).items),
    resolutions: parseResolutions((body as any).resolutions)
  };
}

function parseUpgradePrepareBody(body: unknown): UpgradePrepareRequest {
  if (!isPlainObject(body)) throw badRequest("body 必须是 object");
  const itemsRaw = (body as any).items;
  if (!Array.isArray(itemsRaw)) throw badRequest("items 必须是 array");
  return {
    source: readSource((body as any).source),
    items: itemsRaw.map((it) => ({
      skillId: isPlainObject(it) && typeof it.skillId === "string" ? it.skillId : "",
      toVersion: isPlainObject(it) && typeof it.toVersion === "string" ? it.toVersion : undefined
    }))
  };
}

function parseUpgradeApplyBody(body: unknown): UpgradeApplyRequest {
  if (!isPlainObject(body)) throw badRequest("body 必须是 object");
  const itemsRaw = (body as any).items;
  if (!Array.isArray(itemsRaw)) throw badRequest("items 必须是 array");
  return {
    source: readSource((body as any).source),
    items: itemsRaw.map((it) => ({
      skillId: isPlainObject(it) && typeof it.skillId === "string" ? it.skillId : "",
      toVersion: isPlainObject(it) && typeof it.toVersion === "string" ? it.toVersion : undefined
    })),
    resolutions: parseResolutions((body as any).resolutions)
  };
}

function parseUninstallBody(body: unknown): UninstallRequest {
  if (!isPlainObject(body)) throw badRequest("body 必须是 object");
  const skillsRaw = (body as any).skillIds;
  if (!Array.isArray(skillsRaw)) throw badRequest("skillIds 必须是 array");
  return {
    skillIds: skillsRaw.map((s) => (typeof s === "string" ? s : "")),
    force: Boolean((body as any).force)
  };
}
