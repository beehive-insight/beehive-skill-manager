/**
 * config/router.ts — /api/ai/config 路由注册入口。
 *
 * 形态：Router-as-a-Class + 静态 setup(app) + class field handlers。
 * 约定见 server-architecture-design.md §2。
 *
 * 端点：
 *   GET  /            取配置（client view：hasApiKey + apiKeyMasked）
 *   PUT  /            patch 保存（apiKey 三态：未提交/清空/覆盖；解决 L4 P1 污染）
 *
 * 模型测试端点已迁移到 POST /api/ai/model-validate（model-validate/router.ts），
 * 只读 server-side 当前生效的配置，不再接收 form patch。
 */
import express, { Router, type Request, type Response, type NextFunction } from "express";

import { badRequest, isPlainObject, respondWorkspaceDirMissing } from "../../../shared/http.js";
import { loadWorkspaceDirFromCwd } from "../../../shared/workspace.js";

import {
  applyAIConfigPatch,
  AIConfigPatchSchema,
  getAIConfigSource,
  isProductionAIConfigMode,
  loadAIConfig,
  saveAIConfig,
  toClientView
} from "./service.js";

export class AIConfigRouter {
  static setup(app: express.Express): void {
    const router = Router();
    const instance = new AIConfigRouter(router);
    instance.registerRoutes();
    app.use("/api/ai/config", router);
  }

  constructor(private readonly router: Router) {}

  private registerRoutes(): void {
    this.router.get("/", this.handleGet);
    this.router.put("/", this.handlePut);
  }

  private handleGet = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const workspaceDir = await loadWorkspaceDirFromCwd();
      if (!workspaceDir) {
        respondWorkspaceDirMissing(res);
        return;
      }
      const config = await loadAIConfig(workspaceDir);
      res.status(200).json({
        source: getAIConfigSource(),
        editable: isProductionAIConfigMode(),
        config: toClientView(config)
      });
    } catch (e) {
      next(e);
    }
  };

  private handlePut = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const workspaceDir = await loadWorkspaceDirFromCwd();
      if (!workspaceDir) {
        respondWorkspaceDirMissing(res);
        return;
      }
      if (!isPlainObject(req.body)) throw badRequest("body 必须是 object");
      const parsed = AIConfigPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        throw badRequest(`AI 配置非法: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
      }
      const current = await loadAIConfig(workspaceDir);
      const next_ = applyAIConfigPatch(current, parsed.data);
      const saved = await saveAIConfig(workspaceDir, next_);
      res.status(200).json({ source: getAIConfigSource(), config: toClientView(saved) });
    } catch (e) {
      next(e);
    }
  };
}