/**
 * shared/http.ts — 跨特性的 HTTP 工具（被 2+ 特性 import 时准入）。
 *
 * 来源：原 src/routes/_utils.ts 拆分。
 * 准入原因：projects / ai / workspace 三个特性的 router 都需要。
 */
import type { InstallSource } from "@beehive-insight/skills-contracts";

/** Object 类型守卫（排除 null 与 array） */
export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

/** 把任意值解读成 InstallSource；非法返回 undefined */
export function readSource(v: unknown): InstallSource | undefined {
  if (v === "workspace" || v === "dir") return v;
  return undefined;
}

/** 构造一个 status=400 的 Error（被 errorHandler 中间件识别为 400） */
export function badRequest(message: string): Error & { status: number } {
  const e = new Error(message) as Error & { status: number };
  e.status = 400;
  return e;
}

/** 缺 workspace.dir 时的统一 400 响应 */
export function respondWorkspaceDirMissing(res: { status: (n: number) => any; json: (body: unknown) => any }): void {
  res.status(400).json({ error: "bad_request", message: "workspace.dir 缺失" });
}
