/**
 * config/service.ts — AI 配置 service（schema + load/save + client view + test）。
 *
 * 来源：原 src/ai/config.ts。
 *
 * 开发模式（NODE_ENV !== production）：从环境变量读，不允许 save。
 * 生产模式（NODE_ENV === production）：从 `<workspaceDir>/.beehive-skills-manager-db/ai-config.json` 读，允许 save。
 *
 * v1.x L4 P1：API 协议从"回填 apiKey 遮罩"改为"hasApiKey + apiKeyMasked"——避免前端把
 * 遮罩值当真实 key 写回。`toClientView` 是唯一对外暴露 config 的入口。
 */
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { workspaceDbRootDir } from "../../../shared/store/paths.js";
import { badRequest } from "../../../shared/http.js";

export const AIConfigSchema = z.object({
  provider: z.enum(["openai", "openrouter", "ollama", "deepseek"]).default("openai"),
  baseURL: z.string().optional(),
  apiKey: z.string().optional(),
  modelName: z.string().default("gpt-4o"),
  /**
   * thinking 开关（v1.x L4 性能优化）：
   * - "auto"：让 model / provider 自行决定（默认）
   * - "off" ：尝试关闭 reasoning；具体字段由 chat/service.ts 按 provider 分发
   */
  thinking: z.enum(["off", "auto"]).default("auto")
});

export type AIConfig = z.infer<typeof AIConfigSchema>;

/** PUT /api/ai/config 请求体：patch 语义；apiKey 用三态区分"未提交 / 清空 / 覆盖"。 */
export const AIConfigPatchSchema = z.object({
  provider: z.enum(["openai", "openrouter", "ollama", "deepseek"]).optional(),
  baseURL: z.string().optional(),
  /** 未提供 = 不动；null/"" = 清空；非空字符串 = 覆盖 */
  apiKey: z.union([z.string(), z.null()]).optional(),
  modelName: z.string().optional()
});

export type AIConfigPatch = z.infer<typeof AIConfigPatchSchema>;

/** 对外暴露的 config 形态：apiKey 不出现 raw 值，只有 hasApiKey + 遮罩展示。 */
export type AIConfigClientView = {
  provider: AIConfig["provider"];
  baseURL?: string;
  modelName: string;
  hasApiKey: boolean;
  apiKeyMasked?: string;
};

const defaultConfig: AIConfig = {
  provider: "openai",
  baseURL: undefined,
  apiKey: undefined,
  modelName: "gpt-4o",
  thinking: "auto"
};

function getAiConfigPath(workspaceDir: string): string {
  return path.join(workspaceDbRootDir({ workspaceDir }), "ai-config.json");
}

/** 是否为生产模式（决定 AI 配置读写来源） */
export function isProductionAIConfigMode(): boolean {
  return process.env.NODE_ENV === "production";
}

/** 当前模式下的配置来源（用于错误信息 / UI 提示） */
export function getAIConfigSource(): "env" | "client" {
  return isProductionAIConfigMode() ? "client" : "env";
}

function loadAIConfigFromEnv(): AIConfig {
  return AIConfigSchema.parse({
    ...defaultConfig,
    provider: process.env.AI_PROVIDER,
    baseURL: process.env.AI_BASE_URL,
    apiKey: process.env.AI_API_KEY,
    modelName: process.env.AI_MODEL_NAME,
    // dev 模式独立支持 AI_THINKING 开关；未设置 / 非法值走 schema 的 "auto" 默认
    thinking: process.env.AI_THINKING
  });
}

async function loadAIConfigFromClient(workspaceDir: string): Promise<AIConfig> {
  const configPath = getAiConfigPath(workspaceDir);
  const content = await fs.readFile(configPath, "utf-8");
  const parsed = JSON.parse(content);
  return AIConfigSchema.parse({ ...defaultConfig, ...parsed });
}

/** 读取 AI 配置（env 模式抛错时上层转 400；client 模式无文件回退 default） */
export async function loadAIConfig(workspaceDir: string): Promise<AIConfig> {
  if (!isProductionAIConfigMode()) {
    return loadAIConfigFromEnv();
  }

  try {
    return await loadAIConfigFromClient(workspaceDir);
  } catch {
    return defaultConfig;
  }
}

/** 保存 AI 配置（仅生产模式允许；开发模式抛 Error） */
export async function saveAIConfig(workspaceDir: string, config: AIConfig): Promise<AIConfig> {
  if (!isProductionAIConfigMode()) {
    throw new Error("开发环境请使用环境变量配置 AI 模型，生产环境才允许保存客户端配置");
  }

  const configDir = workspaceDbRootDir({ workspaceDir });
  await fs.mkdir(configDir, { recursive: true });
  const configPath = getAiConfigPath(workspaceDir);
  const validated = AIConfigSchema.parse(config);
  await fs.writeFile(configPath, JSON.stringify(validated, null, 2), "utf-8");
  return validated;
}

/**
 * 用 patch 合并已有 config + 客户端提交，产出新的完整 AIConfig。
 *
 * 三态语义（解决 L4 P1 的 apiKey 污染）：
 *   - patch.apiKey === undefined → 保留原值（前端没动这一项）
 *   - patch.apiKey === null      → 清空（前端显式置空）
 *   - patch.apiKey === ""        → 清空（同上）
 *   - patch.apiKey === "sk-..."  → 覆盖
 *
 * 其他字段缺失时保留原值；最终返回前再过一遍 AIConfigSchema 做形状校验。
 */
export function applyAIConfigPatch(current: AIConfig, patch: AIConfigPatch): AIConfig {
  let nextApiKey = current.apiKey;
  if (patch.apiKey !== undefined) {
    nextApiKey = patch.apiKey && patch.apiKey.length > 0 ? patch.apiKey : undefined;
  }
  const merged: AIConfig = {
    provider: patch.provider ?? current.provider,
    baseURL: patch.baseURL !== undefined ? patch.baseURL || undefined : current.baseURL,
    apiKey: nextApiKey,
    modelName: patch.modelName ?? current.modelName
  };
  return AIConfigSchema.parse(merged);
}

/** 把内部 AIConfig 翻译为对外 client view（脱敏：禁回填 raw apiKey）。 */
export function toClientView(config: AIConfig): AIConfigClientView {
  return {
    provider: config.provider,
    baseURL: config.baseURL,
    modelName: config.modelName,
    hasApiKey: Boolean(config.apiKey),
    apiKeyMasked: config.apiKey ? "***" + config.apiKey.slice(-4) : undefined
  };
}

// testAIConfig 已移除（2026-06-30）：新端点 POST /api/ai/model-validate
// 走 model-validate/service.ts 的 validateCurrentAIModel，只读 server-side config。
