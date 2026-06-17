/**
 * debug-logger.test.ts — 单元测试
 *
 * 覆盖：开关逻辑 / 写盘路径 / 脱敏 / timeAsync / timeSync / 失败容错
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  __debugLogsDirForTests,
  __resetDebugLoggerForTests,
  __setDebugLogClockForTests,
  __setDebugLogsDirForTests,
  debugLog,
  debugLogSync,
  isDebugLogEnabled,
  refreshDebugLogEnabled,
  timeAsync,
  timeSync
} from "./debug-logger.js";

/** 把 LOGS_DIR 暂时指向 tmp 目录（用 __setDebugLogsDirForTests 注入，与 process.cwd 解耦） */
async function withTmpLogsDir<T>(fn: (logsDir: string) => Promise<T>): Promise<T> {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "debug-logger-"));
  const fakeLogsDir = path.join(tmp, "fake-server", "public", "logs");
  await fs.mkdir(fakeLogsDir, { recursive: true });
  __setDebugLogsDirForTests(fakeLogsDir);
  try {
    return await fn(fakeLogsDir);
  } finally {
    __setDebugLogsDirForTests(undefined);
    __resetDebugLoggerForTests();
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

async function readLog(file: string): Promise<string> {
  return fs.readFile(file, "utf8");
}

describe("debugLog", () => {
  beforeEach(() => {
    process.env.DEBUG_LOG = "true";
    process.env.NODE_ENV = "development";
    __resetDebugLoggerForTests();
  });
  afterEach(() => {
    delete process.env.DEBUG_LOG;
    delete process.env.NODE_ENV;
    __resetDebugLoggerForTests();
  });

  it("writes one JSON line per call into debug-<date>.log", async () => {
    await withTmpLogsDir(async () => {
      const fixed = new Date("2026-06-26T08:00:00.000Z");
      __setDebugLogClockForTests({
        isoNow: () => fixed.toISOString(),
        dateNow: () => fixed
      });
      await debugLog("chat-start", { conversationId: "abc", message: "hi" });
      await debugLog("snapshot-build", { packages: 12, artifacts: 7 });

      // 找到日期戳日志
      const logFile = path.join(__debugLogsDirForTests(), "debug-2026-06-26.log");
      const content = await readLog(logFile);
      const lines = content.trim().split("\n");
      expect(lines).toHaveLength(2);

      const first = JSON.parse(lines[0]!);
      expect(first.ts).toBe("2026-06-26T08:00:00.000Z");
      expect(first.cat).toBe("chat-start"); // sanitize：保留 [a-z0-9_-]，"-" 不转 "_"
      expect(first.conversationId).toBe("abc");

      const second = JSON.parse(lines[1]!);
      expect(second.cat).toBe("snapshot-build");
      expect(second.packages).toBe(12);
      expect(second.artifacts).toBe(7);
    });
  });

  it("redacts sensitive keys (apiKey, token, password, ...)", async () => {
    await withTmpLogsDir(async () => {
      await debugLog("auth", {
        apiKey: "sk-real-secret-key",
        nested: { refresh_token: "rt-123", inner: { password: "p" } },
        arr: [{ api_key: "k" }]
      });
      const today = new Date().toISOString().slice(0, 10);
      const logFile = path.join(__debugLogsDirForTests(), `debug-${today}.log`);
      const content = await readLog(logFile);
      const obj = JSON.parse(content.trim());
      expect(obj.apiKey).toBe("[REDACTED]");
      expect(obj.nested.refresh_token).toBe("[REDACTED]");
      expect(obj.nested.inner.password).toBe("[REDACTED]");
      expect(obj.arr[0].api_key).toBe("[REDACTED]");
    });
  });

  it("redacts inlined bearer/sk- tokens inside string values", async () => {
    await withTmpLogsDir(async () => {
      await debugLog("http", {
        url: "https://api.example.com/v1/chat",
        headers: "Authorization: Bearer abcdefghijklmnop"
      });
      const today = new Date().toISOString().slice(0, 10);
      const logFile = path.join(__debugLogsDirForTests(), `debug-${today}.log`);
      const obj = JSON.parse((await readLog(logFile)).trim());
      expect(obj.headers).toBe("[REDACTED]");
      expect(obj.url).not.toContain("[REDACTED]");
    });
  });

  it("is a no-op when disabled (NODE_ENV=production, no DEBUG_LOG)", async () => {
    await withTmpLogsDir(async () => {
      process.env.NODE_ENV = "production";
      delete process.env.DEBUG_LOG;
      expect(isDebugLogEnabled()).toBe(false);
      await debugLog("chat-start", { x: 1 });
      const today = new Date().toISOString().slice(0, 10);
      const logFile = path.join(__debugLogsDirForTests(), `debug-${today}.log`);
      await expect(fs.access(logFile)).rejects.toThrow();
    });
  });

  it("DEBUG_LOG=true forces enabled even in production", async () => {
    await withTmpLogsDir(async () => {
      process.env.NODE_ENV = "production";
      process.env.DEBUG_LOG = "true";
      expect(refreshDebugLogEnabled()).toBe(true);
      await debugLog("prod-trace", { event: "x" });
      const today = new Date().toISOString().slice(0, 10);
      const logFile = path.join(__debugLogsDirForTests(), `debug-${today}.log`);
      const content = await readLog(logFile);
      expect(content).toContain("prod-trace");
    });
  });

  it("sanitizes category (strip path separators, lowercase, max 32)", async () => {
    await withTmpLogsDir(async () => {
      await debugLog("../../etc/passwd !!##@@", { x: 1 });
      const today = new Date().toISOString().slice(0, 10);
      const logFile = path.join(__debugLogsDirForTests(), `debug-${today}.log`);
      const obj = JSON.parse((await readLog(logFile)).trim());
      expect(obj.cat).not.toContain("/");
      expect(obj.cat).not.toContain(".");
      expect(obj.cat).toMatch(/^[a-z0-9_]+$/);
    });
  });

  it("survives write failure (logs dir missing, no throw)", async () => {
    // 构造一个不可能写的路径：在 should-be 父级位置上放一个文件（不是目录），
    // 这样 logsDir() 解析出的 mkdir recursive 在第一级父目录就失败。
    const blocked = await fs.mkdtemp(path.join(os.tmpdir(), "blocked-"));
    // 用一个 "parent" 位置 = <blocked>/<file>，让目标 logsDir = <blocked>/server/public/logs
    // 即目标父级 <blocked>/server 位置上 <blocked> 是个 file（不是 dir），mkdir 必然失败
    const blockerPath = path.join(blocked, "server");
    await fs.writeFile(blockerPath, "x");
    // 直接把 logsDirOverride 指到 <blocked>/server/public/logs（父级是文件）
    const brokenLogsDir = path.join(blockerPath, "public", "logs");
    __setDebugLogsDirForTests(brokenLogsDir);
    try {
      // 不抛
      await expect(debugLog("x", { y: 1 })).resolves.toBeUndefined();
      // logs dir 不应被创建（因为父级是文件）
      await expect(fs.access(brokenLogsDir)).rejects.toThrow();
    } finally {
      __setDebugLogsDirForTests(undefined);
      __resetDebugLoggerForTests();
      await fs.rm(blocked, { recursive: true, force: true });
    }
  });

  it("debugLogSync also writes", async () => {
    await withTmpLogsDir(async () => {
      debugLogSync("sync-event", { a: 1 });
      const today = new Date().toISOString().slice(0, 10);
      const logFile = path.join(__debugLogsDirForTests(), `debug-${today}.log`);
      const obj = JSON.parse((await readLog(logFile)).trim());
      expect(obj.cat).toBe("sync-event");
      expect(obj.a).toBe(1);
    });
  });
});

describe("timeAsync / timeSync", () => {
  beforeEach(() => {
    process.env.DEBUG_LOG = "true";
    __resetDebugLoggerForTests();
  });
  afterEach(() => {
    delete process.env.DEBUG_LOG;
    __resetDebugLoggerForTests();
  });

  it("timeAsync records durMs + ok=true on success", async () => {
    await withTmpLogsDir(async () => {
      let t = 0;
      __setDebugLogClockForTests({ now: () => (t += 100) });
      const result = await timeAsync("op", async () => 42, { foo: "bar" });
      expect(result).toBe(42);
      const today = new Date().toISOString().slice(0, 10);
      const logFile = path.join(__debugLogsDirForTests(), `debug-${today}.log`);
      const obj = JSON.parse((await readLog(logFile)).trim());
      expect(obj.label).toBe("op");
      expect(typeof obj.durMs).toBe("number");
      expect(obj.ok).toBe(true);
      expect(obj.foo).toBe("bar");
    });
  });

  it("timeAsync records err + rethrows on failure", async () => {
    await withTmpLogsDir(async () => {
      await expect(
        timeAsync("bad", async () => {
          throw new Error("boom");
        })
      ).rejects.toThrow("boom");
      const today = new Date().toISOString().slice(0, 10);
      const logFile = path.join(__debugLogsDirForTests(), `debug-${today}.log`);
      const obj = JSON.parse((await readLog(logFile)).trim());
      expect(obj.label).toBe("bad");
      expect(obj.ok).toBe(false);
      expect(obj.err).toBe("boom");
    });
  });

  it("timeSync records durMs", async () => {
    await withTmpLogsDir(async () => {
      const out = timeSync("sync-op", () => "x");
      expect(out).toBe("x");
      const today = new Date().toISOString().slice(0, 10);
      const logFile = path.join(__debugLogsDirForTests(), `debug-${today}.log`);
      const obj = JSON.parse((await fs.readFile(logFile, "utf8")).trim());
      expect(obj.label).toBe("sync-op");
      expect(obj.ok).toBe(true);
    });
  });
});

describe("isDebugLogEnabled / refreshDebugLogEnabled", () => {
  beforeEach(() => {
    __resetDebugLoggerForTests();
  });
  afterEach(() => {
    delete process.env.DEBUG_LOG;
    delete process.env.NODE_ENV;
    __resetDebugLoggerForTests();
  });

  it("defaults to true in dev / false in production", () => {
    process.env.NODE_ENV = "development";
    delete process.env.DEBUG_LOG;
    expect(refreshDebugLogEnabled()).toBe(true);
    process.env.NODE_ENV = "production";
    delete process.env.DEBUG_LOG;
    expect(refreshDebugLogEnabled()).toBe(false);
  });
});

describe("logsDir (default production path)", () => {
  beforeEach(() => {
    __resetDebugLoggerForTests();
  });
  afterEach(() => {
    __resetDebugLoggerForTests();
  });

  it("resolves to <server 包根>/public/logs (cwd-agnostic, import.meta.url based)", () => {
    // 关键口径：路径必须以 packages/server/public/logs 结尾（不依赖 process.cwd）。
    // 切到完全不相关的 cwd 也应当得到同样的结果。
    const prev = process.cwd();
    const unrelated = process.env.TEMP ?? process.env.TMPDIR ?? "/tmp";
    process.chdir(unrelated);
    try {
      const dir = __debugLogsDirForTests();
      // Windows / POSIX 都能匹配：去掉盘符 / 前导斜杠后必须以 "packages/server/public/logs" 结尾
      const normalized = dir.replace(/\\/g, "/");
      expect(normalized.endsWith("packages/server/public/logs")).toBe(true);
    } finally {
      process.chdir(prev);
    }
  });

  it("__setDebugLogsDirForTests overrides and __resetDebugLoggerForTests clears", () => {
    const tmp = __setDebugLogsDirForTests(path.join(os.tmpdir(), "override-x"));
    expect(__debugLogsDirForTests()).toBe(path.join(os.tmpdir(), "override-x"));
    __setDebugLogsDirForTests(undefined);
    const dir = __debugLogsDirForTests();
    const normalized = dir.replace(/\\/g, "/");
    expect(normalized.endsWith("packages/server/public/logs")).toBe(true);
  });
});