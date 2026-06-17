/**
 * chat/provider.ts — 构造 Vercel AI SDK 的 LanguageModel。
 *
 * 来源：原 src/ai/provider.ts（已从 LangChain 改写为 Vercel AI SDK）。
 *
 * 与 LangChain 的 `createReactAgent` 不同，Vercel AI SDK 的 streamText 直接
 * 接受 (model, messages, tools)，不需要单独的 agent 抽象。
 *
 * v6 openai 包 API：先 `createOpenAI({ baseURL, apiKey })` 拿到 provider 实例，
 * 再用 `provider.chat(modelId)` 拿 model。单例 `openai` 不接受 baseURL/apiKey 参数。
 */
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

import type { AIConfig } from "../config/service.js";

export interface ProviderHandle {
  /** Vercel AI SDK 的语言模型（直接喂给 streamText） */
  model: LanguageModel;
}

/**
 * 构造 LanguageModel。其它 provider（openrouter/ollama/deepseek）后续替换
 * 此处的 createOpenAI 调用即可；调用方只依赖 LanguageModel 接口。
 */
export async function createAgent(opts: { aiConfig: AIConfig }): Promise<ProviderHandle> {
  const provider = createOpenAI({
    baseURL: opts.aiConfig.baseURL,
    apiKey: opts.aiConfig.apiKey
  });
  // 用 chat()（OpenAI Chat Completions 协议）而不是 responses()，兼容 OpenRouter / SiliconFlow 等
  const model = provider.chat(opts.aiConfig.modelName);
  return { model };
}