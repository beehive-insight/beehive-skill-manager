/**
 * model-validate/service.ts — 校验"当前生效的"AI 模型是否可用。
 *
 * 设计（v1.x L4 P1 收口后）：
 *   - **不接收 client 显式传的 form / patch**。只读 server-side 当前生效的 AIConfig：
 *       - dev 模式：env
 *       - prod 模式：`<workspaceDir>/.beehive-skills-manager-db/ai-config.json`
 *   - 用 `loadAIConfig(workspaceDir)` 拿到真实生效值；这是"chat 真正会用到的"配置。
 *   - 严格 12s 超时（AbortController + setTimeout），超时返回 ok=false，不抛 5xx。
 *   - 任何异常都不会回显 apiKey（response 永远只包含 ok/latencyMs/message）。
 *   - prompt 最小化：只让模型回 "ok"（避免误消费用户额度）。
 *
 * 与 config/service:testAIConfig 的区别：
 *   - testAIConfig 接 patch（form 草稿），用于"未保存也可测"——已删除。
 *   - 本 service 只校验当前生效配置，**与 chat 真实行为一致**，是配置生效的最终判定。
 *   - 若以后需要"未保存也可测"，加独立入口（POST /api/ai/model-validate/ephemeral），
 *     不要在本 service 里加。
 */
import { generateText } from "ai";

import { badRequest } from "../../../shared/http.js";
import { debugLog } from "../../../shared/log/debug-logger.js";
import { createAgent } from "../chat/provider.js";
import { loadAIConfig } from "../config/service.js";

export const AI_CONFIG_TEST_TIMEOUT_MS = 12_000;

export interface AIModelValidateResult {
  ok: boolean;
  latencyMs: number;
  message: string;
}

/**
 * 校验当前生效的 AI 模型。
 * @param workspaceDir 当前工作区（用于 loadAIConfig）；缺则抛 400。
 */
export async function validateCurrentAIModel(workspaceDir: string | undefined): Promise<AIModelValidateResult> {
  if (!workspaceDir) {
    throw badRequest("workspace.dir 缺失");
  }

  const started = Date.now();
  const config = await loadAIConfig(workspaceDir);

  // 缺关键字段：直接判定失败（不再"乐观"走空 baseURL/apiKey，否则 dev ollama 模式会误通过）
  if (!config.modelName || !config.modelName.trim()) {
    void debugLog("ai-model-validate.skip", { reason: "modelName empty" });
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: "模型未配置：请先在 Copilot 配置弹窗中设置 modelName"
    };
  }
  if (!config.baseURL) {
    void debugLog("ai-model-validate.skip", { reason: "baseURL empty" });
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: "模型未配置：请先在 Copilot 配置弹窗中设置 Base URL"
    };
  }
  if (config.provider !== "ollama" && !config.apiKey) {
    // ollama 一般免 key；其它 provider 必须有 apiKey，否则直接拒
    void debugLog("ai-model-validate.skip", { reason: "apiKey empty (non-ollama)" });
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: "模型未配置：请先在 Copilot 配置弹窗中设置 API Key"
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_CONFIG_TEST_TIMEOUT_MS);
  void debugLog("ai-model-validate.start", {
    provider: config.provider,
    modelName: config.modelName,
    source: process.env.NODE_ENV === "production" ? "client" : "env",
    timeoutMs: AI_CONFIG_TEST_TIMEOUT_MS
  });

  try {
    const { model } = await createAgent({ aiConfig: config });
    const result = await generateText({
      model,
      prompt: "Reply with the single word: ok",
      abortSignal: controller.signal
    });
    const latencyMs = Date.now() - started;
    void debugLog("ai-model-validate.ok", { provider: config.provider, modelName: config.modelName, latencyMs });
    return {
      ok: true,
      latencyMs,
      message: result.text?.trim() ? result.text.trim().slice(0, 200) : "ok"
    };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const isAbort = controller.signal.aborted;
    void debugLog("ai-model-validate.fail", {
      provider: config.provider,
      modelName: config.modelName,
      latencyMs,
      aborted: isAbort,
      err: err instanceof Error ? err.message : String(err)
    });
    // 截断 + 脱敏；不允许把任何 apiKey / Authorization 头等塞回给前端
    const raw = err instanceof Error ? err.message : String(err);
    const safe = raw
      .replace(/\b(sk-[A-Za-z0-9_-]{4,}|sk_[A-Za-z0-9_-]{4,}|Bearer\s+[A-Za-z0-9._-]{4,})\b/gi, "[REDACTED]")
      .slice(0, 200);
    if (isAbort) {
      return {
        ok: false,
        latencyMs,
        message: `校验超时（> ${AI_CONFIG_TEST_TIMEOUT_MS / 1000}s），请检查模型/网关是否可用`
      };
    }
    return {
      ok: false,
      latencyMs,
      message: safe || "校验失败，请检查模型/网关是否可用"
    };
  } finally {
    clearTimeout(timer);
  }
}