/**
 * conversations/router.ts — /api/ai/conversations 路由注册入口。
 *
 * 形态：Router-as-a-Class + 静态 setup(app) + class field handlers。
 * 约定见 server-architecture-design.md §2。
 *
 * 范围：conversations 走 server 全局存储（`<packages/server>/public/conversations/），
 * 不依赖 workspace.dir；所以本 router 不再调用 respondWorkspaceDirMissing。
 */
import express, { Router, type Request, type Response, type NextFunction } from "express";

import { badRequest, isPlainObject } from "../../../shared/http.js";

import {
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  renameConversation
} from "./store.js";

export class AIConversationsRouter {
  static setup(app: express.Express): void {
    const router = Router();
    const instance = new AIConversationsRouter(router);
    instance.registerRoutes();
    app.use("/api/ai/conversations", router);
  }

  constructor(private readonly router: Router) {}

  private registerRoutes(): void {
    this.router.get("/", this.handleList);
    this.router.post("/", this.handleCreate);
    this.router.get("/:id", this.handleGet);
    this.router.patch("/:id", this.handleRename);
    this.router.delete("/:id", this.handleDelete);
  }

  private handleList = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const list = await listConversations();
      res.status(200).json(list);
    } catch (e) {
      next(e);
    }
  };

  private handleCreate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = isPlainObject(req.body) ? (req.body as Record<string, unknown>) : {};
      const title = typeof body.title === "string" ? body.title : "新会话";
      const id = typeof body.id === "string" && body.id.trim() ? body.id.trim() : undefined;
      const conv = await createConversation({ id, title });
      res.status(201).json(conv);
    } catch (e) {
      next(e);
    }
  };

  private handleGet = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = String(req.params.id ?? "");
      const conv = await getConversation(id);
      if (!conv) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      res.status(200).json(conv);
    } catch (e) {
      next(e);
    }
  };

  private handleRename = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!isPlainObject(req.body)) throw badRequest("body 必须是 object");
      const title = typeof (req.body as any).title === "string" ? (req.body as any).title : "";
      if (!title.trim()) throw badRequest("title 缺失");
      const id = String(req.params.id ?? "");
      const conv = await renameConversation(id, title);
      if (!conv) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      res.status(200).json(conv);
    } catch (e) {
      next(e);
    }
  };

  private handleDelete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = String(req.params.id ?? "");
      await deleteConversation(id);
      res.status(200).json({ ok: true });
    } catch (e) {
      next(e);
    }
  };
}