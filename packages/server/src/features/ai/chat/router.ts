/**
 * chat/router.ts — /api/ai/chat 路由注册入口。
 *
 * 形态：Router-as-a-Class + 静态 setup(app) + class field handlers。
 * 约定见 server-architecture-design.md §2。
 */
import { Readable } from "node:stream";
import express, { Router, type Request, type Response, type NextFunction } from "express";

import type { ChatContext } from "@beehive-insight/skills-contracts";
import { badRequest, isPlainObject, respondWorkspaceDirMissing } from "../../../shared/http.js";
import { loadWorkspaceDirFromCwd } from "../../../shared/workspace.js";

import { startChat } from "./service.js";

/**
 * 从请求体中安全提取 `context`（v1.x Phase 4）。
 *
 * 行为：
 * - `body.context` 缺失 / 非对象 / 为 null → 返回 undefined（不向下传）
 * - 仅保留 string 类型的 projectId / skillId，且对两端空白 trim
 * - 任一字段缺失/为空字符串 → 该字段不写入结果
 * - 两个字段都不存在 → 返回 undefined（与 buildContextHint 的"空不附加"口径一致）
 *
 * 抽成纯函数是为了让 route 单测不依赖 supertest / streamText。
 */
export function extractChatContext(body: unknown): ChatContext | undefined {
  if (!isPlainObject(body)) return undefined;
  const raw = body.context;
  if (!isPlainObject(raw)) return undefined;
  const projectIdRaw = raw.projectId;
  const skillIdRaw = raw.skillId;
  const projectId = typeof projectIdRaw === "string" ? projectIdRaw.trim() : "";
  const skillId = typeof skillIdRaw === "string" ? skillIdRaw.trim() : "";
  if (!projectId && !skillId) return undefined;
  const out: ChatContext = {};
  if (projectId) out.projectId = projectId;
  if (skillId) out.skillId = skillId;
  return out;
}

export class AIChatRouter {
  static setup(app: express.Express): void {
    const router = Router();
    const instance = new AIChatRouter(router);
    instance.registerRoutes();
    app.use("/api/ai/chat", router);
  }

  constructor(private readonly router: Router) {}

  private registerRoutes(): void {
    this.router.post("/:conversationId", this.handlePost);
  }

  private handlePost = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const workspaceDir = await loadWorkspaceDirFromCwd();
      if (!workspaceDir) {
        respondWorkspaceDirMissing(res);
        return;
      }
      if (!isPlainObject(req.body)) throw badRequest("body 必须是 object");
      const body = req.body as Record<string, unknown>;
      const message = typeof body.message === "string" ? body.message : "";
      const conversationId = String(req.params.conversationId ?? "").trim();
      if (!conversationId) throw badRequest("conversationId 缺失");
      // v1.x Phase 4 修复（2026-06-30 验收收口）：从请求体中安全提取 context
      // 并真实透传给 startChat。之前 router 只把 message 透传，context 整个被吞。
      const context = extractChatContext(req.body);
      const handle = await startChat({ workspaceDir, conversationId, request: { message, context } });
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.status(200);
      const nodeStream = streamFromReadableStream(handle.stream);
      nodeStream.pipe(res);
    } catch (e) {
      next(e);
    }
  };
}

/** Web ReadableStream → Node Readable（Express 用） */
function streamFromReadableStream(web: ReadableStream<Uint8Array>): NodeJS.ReadableStream {
  return Readable.fromWeb(web as unknown as import("node:stream/web").ReadableStream);
}