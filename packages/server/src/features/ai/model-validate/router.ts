/**
 * model-validate/router.ts — `POST /api/ai/model-validate` 路由注册入口。
 *
 * 形态：Router-as-a-Class + 静态 setup(app) + class field handlers。
 * 约定见 server-architecture-design.md §2。
 *
 * 端点：
 *   POST /   校验当前生效的 AI 模型；不接收 body；严格 12s 超时；不回显 apiKey
 *            总是 200 + { ok, latencyMs, message }，由 ok 区分成败（400 留给缺 workspace.dir）
 */
import express, { Router, type Request, type Response, type NextFunction } from "express";

import { respondWorkspaceDirMissing } from "../../../shared/http.js";
import { loadWorkspaceDirFromCwd } from "../../../shared/workspace.js";

import { validateCurrentAIModel } from "./service.js";

export class AIModelValidateRouter {
  static setup(app: express.Express): void {
    const router = Router();
    const instance = new AIModelValidateRouter(router);
    instance.registerRoutes();
    app.use("/api/ai/model-validate", router);
  }

  constructor(private readonly router: Router) {}

  private registerRoutes(): void {
    this.router.post("/", this.handleValidate);
  }

  private handleValidate = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const workspaceDir = await loadWorkspaceDirFromCwd();
      if (!workspaceDir) {
        respondWorkspaceDirMissing(res);
        return;
      }
      const result = await validateCurrentAIModel(workspaceDir);
      res.status(200).json(result);
    } catch (e) {
      next(e);
    }
  };
}