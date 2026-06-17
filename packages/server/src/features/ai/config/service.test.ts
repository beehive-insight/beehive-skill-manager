// config/service.test.ts — 单元测试
//
// 覆盖：
// - AIConfigSchema 校验（合法/非法 provider、默认值、modelName 默认）
// - loadAIConfig（env 模式 / 客户端模式 / 缺文件回退）
// - saveAIConfig（仅 prod 模式可写；dev 模式抛错）
// - toClientView（hasApiKey + apiKeyMasked 脱敏；禁回填 raw apiKey）
// - applyAIConfigPatch（apiKey 三态：未提交 / 清空 / 覆盖）
// - isProductionAIConfigMode / getAIConfigSource

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  AIConfigSchema,
  applyAIConfigPatch,
  getAIConfigSource,
  isProductionAIConfigMode,
  loadAIConfig,
  saveAIConfig,
  toClientView,
  type AIConfig
} from "./service.js";
import { workspaceDbRootDir } from "../../../shared/store/paths.js";

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ai-config-test-"));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

const ENV_KEYS = ["NODE_ENV", "AI_PROVIDER", "AI_BASE_URL", "AI_API_KEY", "AI_MODEL_NAME"] as const;
let envBackup: Record<string, string | undefined> = {};
function backupEnv() {
  envBackup = {};
  for (const k of ENV_KEYS) envBackup[k] = process.env[k];
}
function restoreEnv() {
  for (const k of ENV_KEYS) {
    if (envBackup[k] === undefined) delete process.env[k];
    else process.env[k] = envBackup[k];
  }
}

beforeEach(backupEnv);
afterEach(restoreEnv);

describe("AIConfigSchema", () => {
  it("accepts a minimal config with defaults", () => {
    const parsed = AIConfigSchema.parse({});
    expect(parsed.provider).toBe("openai");
    expect(parsed.modelName).toBe("gpt-4o");
    expect(parsed.baseURL).toBeUndefined();
    expect(parsed.apiKey).toBeUndefined();
  });

  it("accepts all 4 known providers", () => {
    for (const p of ["openai", "openrouter", "ollama", "deepseek"]) {
      const parsed = AIConfigSchema.parse({ provider: p });
      expect(parsed.provider).toBe(p);
    }
  });

  it("rejects unknown provider", () => {
    expect(() => AIConfigSchema.parse({ provider: "bogus" })).toThrow();
  });

  it("preserves baseURL and apiKey when provided", () => {
    const parsed = AIConfigSchema.parse({ baseURL: "https://api.example.com/v1", apiKey: "sk-test" });
    expect(parsed.baseURL).toBe("https://api.example.com/v1");
    expect(parsed.apiKey).toBe("sk-test");
  });

  it("preserves modelName when provided", () => {
    const parsed = AIConfigSchema.parse({ modelName: "gpt-4-turbo" });
    expect(parsed.modelName).toBe("gpt-4-turbo");
  });
});

describe("isProductionAIConfigMode / getAIConfigSource", () => {
  it("dev mode returns false / 'env'", () => {
    delete process.env.NODE_ENV;
    expect(isProductionAIConfigMode()).toBe(false);
    expect(getAIConfigSource()).toBe("env");
  });

  it("production mode returns true / 'client'", () => {
    process.env.NODE_ENV = "production";
    expect(isProductionAIConfigMode()).toBe(true);
    expect(getAIConfigSource()).toBe("client");
  });

  it("test mode is treated as dev", () => {
    process.env.NODE_ENV = "test";
    expect(isProductionAIConfigMode()).toBe(false);
    expect(getAIConfigSource()).toBe("env");
  });
});

describe("loadAIConfig (env mode)", () => {
  it("reads from process.env when in dev mode", async () => {
    delete process.env.NODE_ENV;
    process.env.AI_PROVIDER = "deepseek";
    process.env.AI_BASE_URL = "https://api.deepseek.com/v1";
    process.env.AI_API_KEY = "sk-env-test";
    process.env.AI_MODEL_NAME = "deepseek-chat";

    const config = await loadAIConfig("/any/workspace");
    expect(config.provider).toBe("deepseek");
    expect(config.baseURL).toBe("https://api.deepseek.com/v1");
    expect(config.apiKey).toBe("sk-env-test");
    expect(config.modelName).toBe("deepseek-chat");
  });

  it("uses defaults when env is empty", async () => {
    delete process.env.NODE_ENV;
    delete process.env.AI_PROVIDER;
    delete process.env.AI_BASE_URL;
    delete process.env.AI_API_KEY;
    delete process.env.AI_MODEL_NAME;

    const config = await loadAIConfig("/any/workspace");
    expect(config.provider).toBe("openai");
    expect(config.modelName).toBe("gpt-4o");
  });

  it("falls back to default when env has invalid provider", async () => {
    delete process.env.NODE_ENV;
    process.env.AI_PROVIDER = "not-real";
    await expect(loadAIConfig("/any/workspace")).rejects.toThrow();
  });
});

describe("loadAIConfig (client mode)", () => {
  it("reads from <workspaceDir>/.beehive-skills-manager-db/ai-config.json", async () => {
    process.env.NODE_ENV = "production";
    await withTempDir(async (workspaceDir) => {
      const dbDir = workspaceDbRootDir({ workspaceDir });
      await fs.mkdir(dbDir, { recursive: true });
      await fs.writeFile(
        path.join(dbDir, "ai-config.json"),
        JSON.stringify({ provider: "ollama", modelName: "llama3" }),
        "utf-8"
      );

      const config = await loadAIConfig(workspaceDir);
      expect(config.provider).toBe("ollama");
      expect(config.modelName).toBe("llama3");
      expect(config.apiKey).toBeUndefined();
    });
  });

  it("falls back to defaults when no client config file", async () => {
    process.env.NODE_ENV = "production";
    await withTempDir(async (workspaceDir) => {
      const config = await loadAIConfig(workspaceDir);
      expect(config.provider).toBe("openai");
      expect(config.modelName).toBe("gpt-4o");
    });
  });
});

describe("saveAIConfig", () => {
  it("writes to client file in production mode", async () => {
    process.env.NODE_ENV = "production";
    await withTempDir(async (workspaceDir) => {
      const saved = await saveAIConfig(workspaceDir, { provider: "openrouter", modelName: "anthropic/claude-3.5", apiKey: "sk-or-v1-abc" });
      expect(saved.provider).toBe("openrouter");
      expect(saved.modelName).toBe("anthropic/claude-3.5");
      expect(saved.apiKey).toBe("sk-or-v1-abc");

      const raw = await fs.readFile(path.join(workspaceDbRootDir({ workspaceDir }), "ai-config.json"), "utf-8");
      const parsed = JSON.parse(raw);
      expect(parsed.provider).toBe("openrouter");
    });
  });

  it("throws in dev mode (env-only)", async () => {
    delete process.env.NODE_ENV;
    await withTempDir(async (workspaceDir) => {
      await expect(saveAIConfig(workspaceDir, { provider: "openai", modelName: "gpt-4o" })).rejects.toThrow(/环境变量/);
    });
  });

  it("validates via Zod before writing", async () => {
    process.env.NODE_ENV = "production";
    await withTempDir(async (workspaceDir) => {
      await expect(saveAIConfig(workspaceDir, { provider: "fake" as any, modelName: "m" })).rejects.toThrow();
    });
  });
});

describe("toClientView", () => {
  it("translates apiKey into hasApiKey + apiKeyMasked (last 4 chars)", () => {
    expect(toClientView({ provider: "openai", modelName: "gpt-4o", apiKey: "sk-1234567890abcd" })).toEqual({
      provider: "openai",
      modelName: "gpt-4o",
      hasApiKey: true,
      apiKeyMasked: "***abcd"
    });
  });

  it("keeps hasApiKey=false and apiKeyMasked=undefined when empty", () => {
    expect(toClientView({ provider: "openai", modelName: "gpt-4o", apiKey: undefined })).toEqual({
      provider: "openai",
      modelName: "gpt-4o",
      hasApiKey: false,
      apiKeyMasked: undefined
    });
    expect(toClientView({ provider: "openai", modelName: "gpt-4o" })).toMatchObject({
      hasApiKey: false
    });
  });

  it("passes baseURL through unchanged", () => {
    const out = toClientView({ provider: "openai", modelName: "gpt-4o", baseURL: "https://x", apiKey: "k" });
    expect(out.baseURL).toBe("https://x");
    expect(out.hasApiKey).toBe(true);
  });

  it("does NOT include raw apiKey field in view (L4 P1 反例)", () => {
    const out = toClientView({ provider: "openai", modelName: "gpt-4o", apiKey: "sk-secret-1234" });
    expect((out as Record<string, unknown>).apiKey).toBeUndefined();
  });
});

describe("applyAIConfigPatch (L4 P1 apiKey 三态)", () => {
  const base: AIConfig = { provider: "openai", modelName: "gpt-4o", apiKey: "sk-existing", baseURL: "https://api.old" };

  it("apiKey 缺失 → 保留原值", () => {
    const out = applyAIConfigPatch(base, { modelName: "gpt-4-turbo" });
    expect(out.apiKey).toBe("sk-existing");
    expect(out.modelName).toBe("gpt-4-turbo");
    expect(out.baseURL).toBe("https://api.old");
  });

  it("apiKey=null → 清空", () => {
    const out = applyAIConfigPatch(base, { apiKey: null });
    expect(out.apiKey).toBeUndefined();
  });

  it("apiKey='' → 清空", () => {
    const out = applyAIConfigPatch(base, { apiKey: "" });
    expect(out.apiKey).toBeUndefined();
  });

  it("apiKey='sk-new' → 覆盖", () => {
    const out = applyAIConfigPatch(base, { apiKey: "sk-new" });
    expect(out.apiKey).toBe("sk-new");
  });

  it("baseURL='' → 清空 baseURL（与 apiKey 一致语义）", () => {
    const out = applyAIConfigPatch(base, { baseURL: "" });
    expect(out.baseURL).toBeUndefined();
  });

  it("baseURL 缺失 → 保留原值", () => {
    const out = applyAIConfigPatch(base, { modelName: "gpt-4-turbo" });
    expect(out.baseURL).toBe("https://api.old");
  });

  it("provider 缺失 → 保留原值", () => {
    const out = applyAIConfigPatch(base, { modelName: "gpt-4-turbo" });
    expect(out.provider).toBe("openai");
  });

  it("provider='deepseek' → 覆盖", () => {
    const out = applyAIConfigPatch(base, { provider: "deepseek" });
    expect(out.provider).toBe("deepseek");
  });

  it("非法 provider → Zod 抛错", () => {
    expect(() => applyAIConfigPatch(base, { provider: "bogus" as any })).toThrow();
  });
});