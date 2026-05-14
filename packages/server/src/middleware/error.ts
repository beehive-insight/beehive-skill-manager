import type { Request, Response, NextFunction } from "express";

export function notFound(_req: Request, res: Response): void {
  res.status(404).json({ error: "not_found" });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  const anyErr = err as { type?: unknown; message?: unknown; status?: unknown; statusCode?: unknown };
  if (anyErr && anyErr.type === "entity.parse.failed") {
    res.status(400).json({ error: "bad_request", message: "JSON 解析失败" });
    return;
  }
  const status =
    typeof anyErr?.status === "number"
      ? anyErr.status
      : typeof anyErr?.statusCode === "number"
        ? anyErr.statusCode
        : 500;
  const msg = typeof anyErr?.message === "string" ? anyErr.message : String(err);
  if (status >= 400 && status < 500) {
    res.status(status).json({ error: "bad_request", message: msg });
    return;
  }
  res.status(500).json({ error: "internal_error", message: msg });
}
