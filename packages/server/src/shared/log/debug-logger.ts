/**
 * debug-logger.ts — 服务端开发期调试日志（写到 public/logs/）。
 *
 * 用途：AI chat / snapshot / tool 这条链路一旦卡住，纯靠 console 很难定位是
 * snapshot 构建慢、还是 streamText 第一个 chunk 来得慢、还是某个 tool execute 卡住。
 * 这个 logger 把内部事件落盘到 <server>/public/logs/debug-YYYY-MM-DD.log，
 * 每行一条结构化 JSON，便于 jq 检索 / 时间序列分析。
 *
 * 约束（与硬约束对齐）：
 * - 零新依赖（用 node:fs / node:path）。
 * - 敏感字段脱敏（apiKey / token / password / bearer / sk-...）。
 * - 日志文件名固定为 debug-<date>.log，category 入参做 sanitize 防路径穿越。
 * - 写盘是 best-effort：失败不抛、不影响主链路。
 * - 默认行为：NODE_ENV !== "production" 启用；生产环境默认关闭，需要 DEBUG_LOG=true 才开。
 *
 * API：
 *   - debugLog(category, data)            单条结构化事件
 *   - timeAsync(label, fn, extra?)        包一层 async，记录耗时
 *   - timeSync(label, fn, extra?)         包一层 sync，记录耗时
 *   - isDebugLogEnabled()                 查询是否启用（工具调用 / 健康检查用）
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** 日志目录：固定为 `<server 包根>/public/logs`（与 packages/server/.gitignore 第 2 行 public/logs 对齐）。
 *  - 基于 import.meta.url 解析当前文件位置，向上 3 层即 `<server 包根>`。
 *  - tsconfig `rootDir=src` + `outDir=dist`，编译后结构与源码一致（src/shared/log/ → dist/shared/log/），
 *    同一份 `../../../public/logs` 表达式在 dev / build 下都指向同一目录。
 *  - 与 process.cwd() 解耦：从 monorepo 根跑 `pnpm dev` / 从 `packages/server` 跑 `pnpm -C packages/server dev` 都能落盘到正确位置。
 *  - 测试可通过 `__setDebugLogsDirForTests()` 注入临时目录。
 */
let logsDirOverride: string | undefined;
function logsDir(): string {
  if (logsDirOverride) return logsDirOverride;
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "..", "..", "..", "public", "logs");
}

/** 默认开/关策略：
 *  - DEBUG_LOG=true  强制开（即使在 test / CI）
 *  - DEBUG_LOG=false 强制关
 *  - NODE_ENV=test / CI=true 默认关（避免污染仓库 + 干扰测试）
 *  - 其它非 production 默认开；production 默认关
 *  注：vitest 在 worker 内把 NODE_ENV 设成 "test"，覆盖此即关；DEBUG_LOG=true 可强开。
 */
function resolveEnabled(): boolean {
  if (process.env.DEBUG_LOG === "true") return true;
  if (process.env.DEBUG_LOG === "false") return false;
  if (process.env.NODE_ENV === "test") return false;
  if (process.env.CI === "true" || process.env.CI === "1") return false;
  return process.env.NODE_ENV !== "production";
}

let enabled = resolveEnabled();
let dirReady: Promise<void> | undefined;
/** 缓存的 enabled 状态。每次写盘前都重新 resolve，避免 env 变化后仍然落盘 */
function isEnabled(): boolean {
  enabled = resolveEnabled();
  return enabled;
}

/** 大小写不敏感的敏感字段名（命中即 redact） */
const SENSITIVE_KEYS = new Set([
  "apikey",
  "api_key",
  "api-key",
  "token",
  "accesstoken",
  "access_token",
  "refresh_token",
  "password",
  "secret",
  "private_key",
  "privatekey"
]);

/** 命中则视为凭据的正则（取自日志 entry 的 string 值，不取 key） */
const SENSITIVE_VALUE_RE = /\b(sk-[A-Za-z0-9_-]{8,}|sk_[A-Za-z0-9_-]{8,}|Bearer\s+[A-Za-z0-9._-]{8,})\b/i;

/** category 入参 sanitize：仅保留 [a-z0-9_-]，最长 32 字符；避免被注入路径分隔符 */
function sanitizeCategory(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  return cleaned || "misc";
}

/** 单测可注入的时钟；默认用 Date.now */
let now: () => number = () => Date.now();
/** 单测可注入的时间戳字符串生成器 */
let isoNow: () => string = () => new Date().toISOString();
/** 单测可注入的日期戳生成器（YYYY-MM-DD）；默认用本地时区 */
let dateNow: () => Date = () => new Date();

/** 当前日期戳 YYYY-MM-DD（用本地时区，避免跨时区日志分片抖动） */
function dateStamp(): string {
  const d = dateNow();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/** 递归脱敏对象 / 数组（深拷贝 + 命中替换为 "[REDACTED]"） */
function redact<T>(value: T, seen: WeakSet<object> = new WeakSet()): T {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return SENSITIVE_VALUE_RE.test(value) ? ("[REDACTED]" as unknown as T) : value;
  }
  if (typeof value !== "object") return value;
  if (seen.has(value as object)) return value;
  seen.add(value as object);
  if (Array.isArray(value)) {
    return value.map((v) => redact(v, seen)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(k.toLowerCase())) {
      out[k] = "[REDACTED]";
    } else {
      out[k] = redact(v, seen);
    }
  }
  return out as unknown as T;
}

/** 确保日志目录存在（best-effort，失败静默） */
async function ensureDir(): Promise<void> {
  if (dirReady) return dirReady;
  const target = logsDir();
  dirReady = (async () => {
    try {
      await fs.mkdir(target, { recursive: true });
    } catch {
      // 写盘失败不抛：调试日志不能阻塞主流程
    }
  })();
  return dirReady;
}

/**
 * 写一条结构化日志。
 * @param category 事件分类（如 "timing" / "tool-call" / "snapshot-build"）
 * @param data 任意可序列化数据；敏感字段会被自动 redact
 */
export async function debugLog(category: string, data: Record<string, unknown> | string): Promise<void> {
  if (!isEnabled()) return;
  await ensureDir();
  const payload = typeof data === "string" ? { msg: data } : data;
  const safePayload = redact(payload) as Record<string, unknown>;
  const line = JSON.stringify({ ts: isoNow(), cat: sanitizeCategory(category), ...safePayload }) + "\n";
  const file = path.join(logsDir(), `debug-${dateStamp()}.log`);
  try {
    await fs.appendFile(file, line, "utf8");
  } catch {
    // best-effort：吃掉所有写盘错误
  }
}

/**
 * 同步版 debugLog。给 fire-and-forget 场景用（不希望 await）。
 * 注意：sync I/O 仅用于调试日志，单进程 server 偶发写入可接受。
 */
export function debugLogSync(category: string, data: Record<string, unknown> | string): void {
  if (!isEnabled()) return;
  // 同步场景下直接 mkdir（用 existsSync 风格的判断更便宜）
  try {
    // best-effort 同步建目录
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fsSync = require("node:fs") as typeof import("node:fs");
    fsSync.mkdirSync(logsDir(), { recursive: true });
  } catch {
    return;
  }
  const payload = typeof data === "string" ? { msg: data } : data;
  const safePayload = redact(payload) as Record<string, unknown>;
  const line = JSON.stringify({ ts: isoNow(), cat: sanitizeCategory(category), ...safePayload }) + "\n";
  const file = path.join(logsDir(), `debug-${dateStamp()}.log`);
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fsSync = require("node:fs") as typeof import("node:fs");
    fsSync.appendFileSync(file, line, "utf8");
  } catch {
    // best-effort
  }
}

/** 包一层 async 函数并自动记录耗时。失败也会记录（err 字段 + 耗时）
 *  注意：会 await debugLog，避免调用方在日志 flush 之前读文件（测试场景尤其重要）。 */
export async function timeAsync<T>(label: string, fn: () => Promise<T>, extra?: Record<string, unknown>): Promise<T> {
  const start = now();
  try {
    const result = await fn();
    await debugLog("timing", { label, durMs: now() - start, ok: true, ...extra });
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await debugLog("timing", { label, durMs: now() - start, ok: false, err: message, ...extra });
    throw err;
  }
}

/** 包一层 sync 函数并自动记录耗时 */
export function timeSync<T>(label: string, fn: () => T, extra?: Record<string, unknown>): T {
  const start = now();
  try {
    const result = fn();
    debugLogSync("timing", { label, durMs: now() - start, ok: true, ...extra });
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    debugLogSync("timing", { label, durMs: now() - start, ok: false, err: message, ...extra });
    throw err;
  }
}

/** 查询是否启用（每次重新读 env，保证调用方拿到的状态和最新 env 一致） */
export function isDebugLogEnabled(): boolean {
  return resolveEnabled();
}

/** 重新读取环境变量刷新开关（测试 / 动态切换用） */
export function refreshDebugLogEnabled(): boolean {
  enabled = resolveEnabled();
  return enabled;
}

/** 给单测注入假时钟 */
export function __setDebugLogClockForTests(params?: { now?: () => number; isoNow?: () => string; dateNow?: () => Date }): void {
  if (params?.now) now = params.now;
  if (params?.isoNow) isoNow = params.isoNow;
  if (params?.dateNow) dateNow = params.dateNow;
}

/** 给单测拿到日志目录 */
export function __debugLogsDirForTests(): string {
  return logsDir();
}

/** 给单测注入临时日志目录（也清掉 dirReady 缓存，避免指向旧目录） */
export function __setDebugLogsDirForTests(dir: string | undefined): void {
  logsDirOverride = dir;
  dirReady = undefined;
}

/** 给单测清空 init 状态 */
export function __resetDebugLoggerForTests(): void {
  dirReady = undefined;
  enabled = resolveEnabled();
  logsDirOverride = undefined;
  now = () => Date.now();
  isoNow = () => new Date().toISOString();
  dateNow = () => new Date();
}
