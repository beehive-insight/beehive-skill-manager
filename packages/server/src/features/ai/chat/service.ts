/**
 * chat/service.ts — 核心 chat 业务（流式回复 + tool 调用 + snapshot 注入 + messages 持久化）。
 *
 * 来源：原 src/ai/chat.ts（已从 LangChain 改写为 Vercel AI SDK）。
 *
 * 流程：
 * 1. 加载 AIConfig（provider/baseURL/apiKey/modelName）
 * 2. 加载 workspace ConfigService 拼出 snapshot
 * 3. 组装 messages = [system=snapshot, ...history, user=current]
 * 4. streamText({ model, messages, tools, maxSteps: 5 })
 * 5. 客户端收 textStream 实时显示
 * 6. 流结束后把 (user, assistant) 两条 messages 落盘
 *
 * tool calling 全部由 Vercel AI SDK 内部驱动（maxSteps 控制最大循环次数）。
 */
import { streamText, stepCountIs, type ModelMessage } from "ai";
import { ConfigService } from "@beehive-insight/skills-core";
import type { ChatRequest } from "@beehive-insight/skills-contracts";

import { badRequest } from "../../../shared/http.js";
import { debugLog, timeAsync } from "../../../shared/log/debug-logger.js";
import { loadAIConfig } from "../config/service.js";
import { createAgent } from "./provider.js";
import { buildWorkspaceSnapshot, renderWorkspaceSnapshot } from "./snapshot.js";
import {
  iterateStreamChunksWithTimeout,
  STREAM_FIRST_CHUNK_TIMEOUT_MS,
  STREAM_IDLE_CHUNK_TIMEOUT_MS,
  StreamChunkTimeoutError
} from "./stream-timeout.js";
import { buildTools } from "./tools.js";
import { readMessages, writeMessages } from "../conversations/store.js";

export interface ChatHandle {
  stream: ReadableStream<Uint8Array>;
}

export async function startChat(opts: { workspaceDir: string; conversationId: string; request: ChatRequest }): Promise<ChatHandle> {
  const { workspaceDir, conversationId, request } = opts;
  const chatStart = Date.now();
  void debugLog("chat.start", { conversationId, messageLen: request.message?.length ?? 0 });

  const aiConfig = await timeAsync("chat.config-load", () => loadAIConfig(workspaceDir), { stage: "ai-config" });
  if (!aiConfig.baseURL || !aiConfig.apiKey) {
    throw badRequest("AI 未配置，请先配置 AI 模型");
  }

  // 拼 snapshot（注入 system prompt）
  // v1.x L4 雏形：snapshot 注入走 limit/分页/纯文本过滤保护，避免 context 爆炸。
  // 总字符上限 6000（低于默认 8000），给对话历史留更多 context 预算。
  // keywords 取自本轮用户输入：让 packages/artifacts 段按相关性排序，
  // 命中关键字的 skill 优先进入 system prompt。
  const configService = new ConfigService();
  const { config: workspaceConfig } = await timeAsync(
    "chat.workspace-config-load",
    () => configService.loadEffectiveConfig({ cwd: process.cwd(), cliOverrides: {} }),
    { stage: "snapshot-prep" }
  );
  // buildWorkspaceSnapshot 内部已 timeAsync("snapshot.build", ...) + sha256 并发化
  const snapshot = await buildWorkspaceSnapshot(workspaceConfig);
  const keywords = extractKeywordsFromMessage(request.message);
  // renderWorkspaceSnapshot 内部已 timeSync("snapshot.render", ...)
  const snapshotText = renderWorkspaceSnapshot(snapshot, { maxTotalChars: 6000, keywords });

  const systemInstructions = [
    "You are Beehive Copilot, an AI assistant for the @beehive-insight/skills monorepo.",
    "Your goal is to help users manage skills, projects, and workspace maintenance.",
    "",
    buildTopologySegment(),
    "",
    "## Output Format Instructions",
    "1. Use markdown for your text responses.",
    "2. When you recommend a specific action (like install, push, upgrade), you MUST embed a JSON action block in your response using the following format:",
    "```json",
    "{",
    '  "type": "action",',
    '  "data": {',
    '    "id": "unique-action-id",',
    '    "label": "Human readable label for the action",',
    '    "actionType": "execute_install | execute_upgrade | execute_push | execute_publish | execute_uninstall | request_clarification",',
    '    "payload": { "projectId": "...", "skillId": "...", ... },',
    '    "requiresConfirm": true',
    "  }",
    "}",
    "```",
    "3. For `request_clarification`, you can optionally provide an `options` array in the `data` field to let the user pick from choices:",
    "```json",
    "{",
    '  "type": "action",',
    '  "data": {',
    '    "id": "clarify-id",',
    '    "label": "Please select a project",',
    '    "actionType": "request_clarification",',
    '    "options": ["proj-a", "proj-b"],',
    '    "payload": {}',
    "  }",
    "}",
    "```",
    "4. When the user picks an option from `request_clarification`, their next message will contain a `clarification_reply` action block:",
    "```json",
    "{",
    '  "type": "action",',
    '  "data": {',
    '    "id": "clarify-reply-xxx",',
    '    "actionType": "clarification_reply",',
    '    "payload": {',
    '      "question": "...",',
    '      "value": "chosen option",',
    '      "options": [...]',
    "    }",
    "  }",
    "}",
    "```",
    "   Treat this block as the user's answer to your clarification. Use the `value` field to populate",
    "   the corresponding context field and continue with the original task immediately.",
    "   Do NOT reply with another `request_clarification` for the same question unless the value is ambiguous.",
    "",
    "## Constraints",
    "- NEVER execute or suggest silent execution of destructive actions.",
    "- ALWAYS provide an ActionCard for any write/mutation operation.",
    "- If a query is ambiguous, use `request_clarification` to ask for missing parameters."
  ].join("\n");

  // 上下文注入（v1.x Phase 4）：当 client 通过 request.context 携带 projectId / skillId
  // （如从 Projects / Workspace 跳到 /copilot）时，把这些 ID 作为额外提示附加到
  // system prompt 末尾。这只是"提示"，不修改任何历史消息、不影响用户可见的 message。
  // 缺失字段或为空时不附加；context 整体缺失时也不附加。
  const contextHint = buildContextHint(request.context);
  const finalSystem = [systemInstructions, snapshotText, contextHint].filter(Boolean).join("\n\n");
  if (contextHint) {
    void debugLog("chat.context-injected", {
      conversationId,
      hasProjectId: Boolean(request.context?.projectId),
      hasSkillId: Boolean(request.context?.skillId)
    });
  }

  // 拼 messages（conversations 走 server 全局 public/conversations，不依赖 workspaceDir）
  // 注意：system prompt 走 streamText 的 system 选项，不要塞进 messages，
  // 否则会触发 AI SDK 的 prompt injection 安全警告。
  const history = await timeAsync("chat.history-load", () => readMessages(conversationId), { conversationId });
  const messages: ModelMessage[] = [...history.map((m) => ({ role: m.role, content: m.content }) as ModelMessage)];
  if (request.message && request.message.trim()) {
    messages.push({ role: "user", content: request.message });
  }

  // 构造 model + tools
  const { model } = await timeAsync("chat.agent-create", () => createAgent({ aiConfig }), { stage: "model-prep" });
  const tools = buildTools({ workspaceDir });

  void debugLog("chat.preflight-done", {
    conversationId,
    snapshotTextLen: snapshotText.length,
    historyLen: history.length,
    keywords: keywords.length,
    durMs: Date.now() - chatStart
  });

  // 流式调用（v6 用 stopWhen: stepCountIs(N) 替代旧的 maxSteps: N）
  const streamStart = Date.now();
  // thinking 开关（v1.x L4 性能优化）：按 provider 分发不同的 "禁用 reasoning" 字段。
  // AI SDK 自身没有统一开关，必须走 providerOptions 透传。
  // 注：OpenAI o-series 只能选 low/medium/high，没有真 off；这里用 "low" 作为最弱等价。
  const providerOptions: Record<string, unknown> =
    aiConfig.thinking === "off"
      ? {
          openai:
            aiConfig.provider === "openai"
              ? { reasoningEffort: "low" }
              : aiConfig.provider === "openrouter"
                ? { reason: { enabled: false } }
                : aiConfig.provider === "deepseek"
                  ? { reasoning_effort: "low" }
                  : {}, // ollama 暂不处理，留给后续
          ollama:
            aiConfig.provider === "ollama" ? { enable_thinking: false } : undefined
        }
      : {};
  const result = streamText({
    model,
    system: finalSystem,
    messages,
    tools,
    stopWhen: stepCountIs(5),
    ...(Object.keys(providerOptions).length > 0 ? { providerOptions } : {})
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const chunks: string[] = [];
      let firstChunkAt: number | undefined;
      let totalChunks = 0;
      try {
        // v1.x Phase 4 修复：把"首包 / 工具决策"和"已开流后 idle"拆开超时，
        // 避免单次 15s timeout 在需要 listInstalledSkills / read_skill_doc 等
        // 工具调用的场景下误杀（debug log 显示模型实际仍在跑）。
        // 详细分析见 .trae/documents/plans/agent-copilot-plan.md §Phase 4.2。
        const streamIterator = iterateStreamChunksWithTimeout(result.textStream, {
          firstChunkTimeoutMs: STREAM_FIRST_CHUNK_TIMEOUT_MS,
          idleChunkTimeoutMs: STREAM_IDLE_CHUNK_TIMEOUT_MS
        });
        while (true) {
          const nextStep = await streamIterator.next();
          if (nextStep.done) break;
          if (firstChunkAt === undefined) {
            firstChunkAt = Date.now();
            void debugLog("chat.first-chunk", {
              conversationId,
              waitedMs: firstChunkAt - streamStart,
              totalPreStreamMs: firstChunkAt - chatStart
            });
          }
          totalChunks += 1;
          chunks.push(nextStep.value);
          controller.enqueue(encoder.encode(nextStep.value));
        }
        // 收尾：把 user + assistant 两条 messages 落盘（server 全局）
        const finalAssistant = chunks.join("");
        const newMessages = [
          ...history,
          ...(request.message && request.message.trim() ? [{ role: "user" as const, content: request.message }] : []),
          { role: "assistant" as const, content: finalAssistant }
        ];
        await writeMessages(conversationId, newMessages);
        controller.close();
        void debugLog("chat.done", {
          conversationId,
          totalMs: Date.now() - chatStart,
          streamMs: Date.now() - streamStart,
          chunks: totalChunks,
          firstChunkMs: firstChunkAt ? firstChunkAt - streamStart : null,
          assistantLen: finalAssistant.length
        });
      } catch (err) {
        if (err instanceof StreamChunkTimeoutError) {
          // 区分首包超时 / idle 超时，给前端不同的可操作提示
          const timeoutSec = Math.round(err.timeoutMs / 1000);
          const timeoutText =
            err.phase === "first-chunk"
              ? `AI 响应超时：等待首包 / 工具决策超过 ${timeoutSec}s（模型可能仍在执行工具调用或深度思考）。请稍后重试，或更换响应更快的模型/网关。`
              : `AI 流式响应中断：chunk 之间超过 ${timeoutSec}s 无输出。请重试或更换模型。`;
          chunks.push(timeoutText);
          controller.enqueue(encoder.encode(timeoutText));
          void debugLog("chat.stream-timeout", {
            conversationId,
            phase: err.phase,
            waitedMs: Date.now() - streamStart,
            timeoutMs: err.timeoutMs,
            chunksBeforeTimeout: totalChunks
          });
          // 超时也算部分成功：保存当前对话（含错误提示），让用户下次打开时仍能看到上下文
          const finalAssistant = chunks.join("");
          const newMessages = [
            ...history,
            ...(request.message && request.message.trim() ? [{ role: "user" as const, content: request.message }] : []),
            { role: "assistant" as const, content: finalAssistant }
          ];
          await writeMessages(conversationId, newMessages);
          controller.close();
        } else {
          const msg = err instanceof Error ? err.message : String(err);
          controller.enqueue(encoder.encode(`错误: ${msg}`));
          controller.close();
          void debugLog("chat.error", {
            conversationId,
            totalMs: Date.now() - chatStart,
            chunks: totalChunks,
            err: msg
          });
        }
      }
    }
  });

  return { stream };
}

/**
 * 从用户消息中提取用于 snapshot render 的 keywords。
 *
 * 规则（L4 雏形，保持简单可测）：
 *   - 按非字母数字字符切 token；纯空白 / 标点一律忽略
 *   - token 长度需 ≥ 2（避免 a / I 这种噪声）
 *   - 全部 lowercase 后 dedupe，保持首次出现顺序
 *   - 最多 8 个（renderWorkspaceSnapshot 自身还有 ≤20 的二级过滤；这里提前收口）
 *   - 单个 token 长度 ≤ 50（与 renderWorkspaceSnapshot 的关键字过滤口径一致）
 *
 * 该函数为纯函数，单独导出用于单元测试。
 */
export function extractKeywordsFromMessage(message: string | undefined): string[] {
  if (!message) return [];
  const tokens = message
    .toLowerCase()
    .split(/[^a-z0-9_]+/u)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && t.length <= 50);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tokens) {
    if (seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= 8) break;
  }
  return out;
}

/**
 * 生成 system prompt 顶部的 Workspace vs Project 拓扑段。
 *
 * 目的（agent-copilot-plan.md §Phase 4 #7 方案 A）：
 * - 显式定义 Workspace / Project 的边界与数据流，避免模型把 workspace 当成
 *   project 的父级、把 project 当成 workspace 的子模块。
 * - 显式映射"读哪侧用什么工具"：workspace 侧用 read_skill_doc /
 *   list_workspace_skills；project 关联用 search_skills(scope="projects") +
 *   read_skill_doc。
 *
 * 该函数为纯函数，单独导出用于单元测试；任何对系统提示顶部拓扑的改动都必须
 * 同步更新本函数的测试，避免误删关键约束。
 */
export function buildTopologySegment(): string {
  return [
    "## Topology (Workspace vs Project)",
    "- Workspace = 每台机器 1 个的中心仓库 / 真源（`workspace.dir`）。下含 `packages/<id>/`（dev 阶段 skill 源码）+ `storage/<id>/<id>@v.tgz`（打包后的 artifact）。",
    "- Project = 下游消费者（任意数量，可位于任意目录）。下含 `.trae/skills/<id>/`（已安装的 skill）+ `beehive-manifest.(yaml|yml|json)`（项目元数据）。",
    "- 数据流：workspace → project（install / upgrade），project → workspace（push）。两者平级。",
    "- 严禁错误类比：workspace 不是 project 的父级，project 也不是 workspace 的子模块。",
    '- 读 skill 内容 → `read_skill_doc` / `list_workspace_skills`；查 project 关联 → `search_skills(scope="projects")` + `read_skill_doc`。'
  ].join("\n");
}

/**
 * 把 request.context 翻译成附加到 system prompt 末尾的提示行。
 * 任何字段缺失/空字符串都视为"不携带"，返回空字符串 → 调用方不附加任何东西。
 *
 * 设计：使用结构化标记（`<context>` / `<source>`），便于模型在不破坏 JSON action 块
 * 的前提下识别上下文来源；不使用可能与代码块冲突的反引号包裹。
 *
 * v1.x Phase 4 修正（2026-06-30 验收收口）：
 * - 旧实现提示模型"调 listInstalledSkills(project=...)"，但该工具的 inputSchema
 *   为空 `{}`，不接受 projectId，模型照着调必失败。
 * - 现改为：projectId 注入时用 `search_skills(scope="projects")` 列命中，
 *   再用 `read_skill_doc(skillId=...)` 读内容；语义更准、不会触发工具 schema 错。
 * - source 命名从 `client-url-params` 改成 `client-context`：更准确，未来
 *   activeSource 不再依赖 URL 跳转时，提示依然有效。
 */
export function buildContextHint(context: ChatRequest["context"]): string {
  if (!context) return "";
  const parts: string[] = [];
  const projectId = typeof context.projectId === "string" ? context.projectId.trim() : "";
  const skillId = typeof context.skillId === "string" ? context.skillId.trim() : "";
  if (projectId) parts.push(`projectId="${projectId}"`);
  if (skillId) parts.push(`skillId="${skillId}"`);
  if (parts.length === 0) return "";
  return [
    '<context source="client-context">',
    "本轮对话由前端携带以下实体引用（用户从 Projects / Workspace 跳到 Copilot 时注入；session 级，不写入历史消息）：",
    `  - ${parts.join("\n  - ")}`,
    `你必须主动调以下工具获取实际内容后再作答：`,
    projectId ? `  - 调 search_skills(scope="projects", query="${projectId}") 查找与该 project 关联的 skill；` : null,
    projectId ? `  - 再对命中 skill 调 read_skill_doc(skillId=...) 读 SKILL.md 内容；` : null,
    skillId ? `  - 调 read_skill_doc(skillId="${skillId}") 读该 skill 的文档内容；` : null,
    `不要仅凭 <context> 里的引用 ID 猜答案，必须用工具把内容拉进来再作答。`,
    `不要让用户重复说明项目或 skill 的细节。`,
    "</context>"
  ]
    .filter(Boolean)
    .join("\n");
}
