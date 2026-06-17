/**
 * WorkspaceRouter — /api/workspace/* 路由注册入口（PoC 实现）。
 *
 * 形态：Router-as-a-Class + 静态 setup(app) + class field handlers。
 * 约定见 server-architecture-design.md §2。
 *
 * URL 前缀 `/api/workspace` 直接 inline 在 setup() 内——只此一处使用，提常量无收益。
 */
import express, { Router, type Request, type Response, type NextFunction } from "express";

import { badRequest, isPlainObject } from "../../shared/http.js";
import { validateSkillId, validateVersion } from "../../shared/validation.js";

import * as scan from "./workspace-scan-service.js";
import * as pack from "./workspace-pack-service.js";

type WorkspaceServices = {
  scan: typeof scan;
  pack: typeof pack;
};

export class WorkspaceRouter {
  /**
   * 集中实例化 service。本项目 service 全部是无状态 module of functions，
   * 所以 createServices 只是包了一层让类型更清晰；不真正需要 "new"。
   * 保留这个方法是为了 §2.3 的"服务实例化集中在 setup() 入口"约定，
   * 以及未来若 service 升级为 class 时不需要改 setup()。
   */
  private static createServices(): WorkspaceServices {
    return { scan, pack };
  }

  /**
   * 注册入口。app.ts 仅调用此方法，不感知 URL 前缀或 service 实例化。
   */
  static setup(app: express.Express): void {
    const router = Router();
    const services = this.createServices();
    const instance = new WorkspaceRouter(router, services);
    instance.registerRoutes();
    app.use("/api/workspace", router);
  }

  /**
   * 构造器接受 router 与 services，便于测试时绕过 setup() 直接 new + 注入 mock。
   */
  constructor(
    private readonly router: Router,
    private readonly services: WorkspaceServices
  ) {}

  private registerRoutes(): void {
    // 只读
    this.router.get("/summary", this.handleSummary);
    this.router.get("/skills", this.handleListSkills);
    this.router.get("/artifacts", this.handleListArtifacts);
    this.router.get("/docs/:skillId", this.handleReadDoc);
    this.router.get("/docs/:skillId/files", this.handleListDocFiles);

    // 写入
    this.router.post("/artifacts/delete", this.handleDeleteArtifact);
    this.router.post("/import", this.handleImport);
    this.router.post("/publish", this.handlePublish);
  }

  // ── 只读 handler ──────────────────────────────────────────────

  private handleSummary = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const out = await this.services.scan.getSummary();
      res.status(200).json(out);
    } catch (e) {
      next(e);
    }
  };

  private handleListSkills = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const out = await this.services.scan.listSkills();
      res.status(200).json(out);
    } catch (e) {
      next(e);
    }
  };

  private handleListArtifacts = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const out = await this.services.scan.listArtifacts();
      res.status(200).json(out);
    } catch (e) {
      next(e);
    }
  };

  private handleReadDoc = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const skillId = String(req.params.skillId ?? "");
      const file = typeof req.query.file === "string" ? req.query.file : undefined;
      const rawLimit = typeof req.query.limit === "string" ? req.query.limit : undefined;
      const limit = rawLimit ? Number(rawLimit) : undefined;

      const result = await this.services.scan.readSkillDoc({ skillId, file, limit });
      if ("notFound" in result) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      res.status(200).json(result);
    } catch (e) {
      next(e);
    }
  };

  private handleListDocFiles = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const skillId = String(req.params.skillId ?? "");
      const result = await this.services.scan.listSkillFiles({ skillId });
      if ("notFound" in result) {
        res.status(404).json({ error: "skill not found or invalid" });
        return;
      }
      res.status(200).json(result);
    } catch (e) {
      next(e);
    }
  };

  // ── 写入 handler ──────────────────────────────────────────────

  private handleDeleteArtifact = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = parseObjectBody(req.body);
      const skillId = validateSkillId(String(body.skillId ?? ""));
      const version = validateVersion(String(body.version ?? ""));

      const result = await this.services.scan.deleteArtifact({ skillId, version });
      if (!result.deleted) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      res.status(200).json({ ok: true });
    } catch (e) {
      next(e);
    }
  };

  private handleImport = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = parseObjectBody(req.body);
      const skillId = String(body.skillId ?? "");
      const fromDir = String(body.fromDir ?? "");

      const out = await this.services.pack.importSkill({ skillId, fromDir });
      res.status(200).json(out);
    } catch (e) {
      next(e);
    }
  };

  private handlePublish = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = parseObjectBody(req.body);
      const skillId = String(body.skillId ?? "");

      const out = await this.services.pack.publishSkill({ skillId });
      res.status(200).json(out);
    } catch (e) {
      next(e);
    }
  };
}

// ── helpers（仅本 router 使用）─────────────────────────────────

/**
 * 解析请求体为 object。空 / 非 object / 数组 → 抛 400。
 * 这是 HTTP 层职责，不放进 service。
 */
function parseObjectBody(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw badRequest("body 必须是 object");
  }
  return body as Record<string, unknown>;
}

// 保留 isPlainObject 的引用以满足 lint（防御未来误删 _utils.ts 的引用）
void isPlainObject;
