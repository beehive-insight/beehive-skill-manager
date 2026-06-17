# 05. 一句话从敲回车到看见结果的全过程

> Beehive Copilot 系列文章第 5 篇。从代码视角看**端到端 8 个步骤**，每个步骤都附真实文件路径与行号。本文是"调试手册"式速查。
>
> 上一篇：[04-five-figures](./04-five-figures.md) · 下一篇：[06-prompt-shape-stages](./06-prompt-shape-stages.md)

## 本文覆盖

8 个代码步骤，配 ASCII 总览图。prompt 在每一阶段的**真实文本**在 [06-prompt-shape-stages](./06-prompt-shape-stages.md) 里。

> 文件位置：[service.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/service.ts) / [router.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/router.ts) / [tools.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/tools.ts) / [provider.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/provider.ts) / [use-chat-service.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/hooks/use-chat-service.ts)

---

## 步骤 0：前端攒齐"发给后端的最小请求"

用户在 `/copilot` 输入框敲完回车，客户端代码在 [use-chat-service.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/hooks/use-chat-service.ts) 的 `sendMessage` 函数里做这几件事：

1. **确保有 conversationId**：没有就先调 `api.createConversation` 拿一个，再 `setActiveId`。
2. **拼 context**：从 `useCopilotStore.getState().activeSource` 读 `projectId / skillId`（如果你从 Projects / Workspace 跳进来的话）。
3. **本地先 push 两条气泡**：一条 `role: "user"` 占位 + 一条 `role: "assistant"` 空内容占位，让 UI 立刻有反馈。
4. **建 `AbortController`**：用户随时可取消。
5. **发起流式请求**：`api.chatTextStream(currentId, text, { signal, context })`。

注意：前端**只发了 `{ message, context }` 两个字段**。所有"老会话历史""system prompt""工具列表"全部由 server 端组装。

---

## 步骤 1：路由层做最薄一层鉴权与透传

[`router.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/router.ts) 的 `handlePost` 函数几乎啥都没干：

```ts
const workspaceDir = await loadWorkspaceDirFromCwd();   // 找当前 workspace
const message = String(req.body.message ?? "");
const conversationId = String(req.params.conversationId).trim();
const context = extractChatContext(req.body);          // 抽 { projectId, skillId }
const handle = await startChat({ workspaceDir, conversationId, request: { message, context } });
res.setHeader("Content-Type", "text/plain; charset=utf-8");
Readable.fromWeb(handle.stream).pipe(res);             // 把流怼回客户端
```

`extractChatContext` 是个纯函数：缺失 / 非对象 / 空字符串一律返回 `undefined`。这层故意"啥都不做"，把复杂度留给 `startChat`。

---

## 步骤 2：startChat 拼 prompt（这是 Copilot 的灵魂）

[`service.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/service.ts) 的 `startChat` 函数里只干一件事：**给 LLM 准备"这一次对话的完整 prompt"**。一共有 5 块东西会被拼起来（详细文本见 [06-prompt-shape-stages](./06-prompt-shape-stages.md)）：

```
┌─ system prompt（拼好的字符串）────────────────────────────────┐
│  1. 人设段                                                   │
│     "You are Beehive Copilot, an AI assistant for..."        │
│                                                              │
│  2. 拓扑段（buildTopologySegment）                            │
│     Workspace = 中心仓库；Project = 下游消费者；               │
│     两者平级，不是父子关系                                    │
│                                                              │
│  3. 输出格式约束                                              │
│     "想推荐操作就必须嵌 JSON action 块"                        │
│     "actionType 只能是这 6 个值"                               │
│     "想澄清问题就用 request_clarification + options 数组"      │
│                                                              │
│  4. workspace snapshot（renderWorkspaceSnapshot）             │
│     把当前 workspace 真实的 packages/storage/projects          │
│     列表渲染成 6000 字以内的纯文本                              │
│                                                              │
│  5. context hint（buildContextHint）                          │
│     如果前端带了 projectId / skillId，追加：                   │
│       "<context source='client-context'>                     │
│        你必须主动调 search_skills/read_skill_doc 再作答"      │
│       </context>"                                            │
└──────────────────────────────────────────────────────────────┘
┌─ messages 数组 ────────────────────────────────────────────────┐
│  [history-1, history-2, ..., { role: "user", content: 你的话 }] │
└──────────────────────────────────────────────────────────────┘
┌─ tools map（6 个工具）─────────────────────────────────────────┐
│  listInstalledSkills / getGlobalMaintenanceSummary /          │
│  read_skill_doc / get_skill_versions /                        │
│  list_workspace_skills / search_skills                        │
└──────────────────────────────────────────────────────────────┘
```

**几个关键点**：

- **`system` 走 streamText 的 `system` 参数，不塞进 `messages`** —— 否则触发 AI SDK 的 prompt injection 安全警告（`service.ts` 的 `startChat` 函数里有注释明确写了）
- **`extractKeywordsFromMessage`** 从用户消息里抽 2~8 个关键词（`skill-foo` / `drift` / `push` 之类），传给 `renderWorkspaceSnapshot({ keywords })`，让 packages 段按相关性排序
- **`snapshot.build` 内部并发 sha256**（8 路并发），17 个 artifact 实测 23ms 搞定（见 [snapshot.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/snapshot.ts) 的 `buildWorkspaceSnapshot`）

---

## 步骤 3：构造 model 与 tools（极简）

[`provider.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/provider.ts) 的 `createAgent` 函数：

```ts
const provider = createOpenAI({ baseURL: aiConfig.baseURL, apiKey: aiConfig.apiKey });
const model = provider.chat(aiConfig.modelName);   // 用 Chat Completions 协议
```

不调 `responses()` 是为了兼容 OpenRouter / SiliconFlow 等只支持 Chat Completions 的网关。

[tools.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/tools.ts) 的 `buildTools` 函数用 Vercel AI SDK 的 `tool()` 工厂 + zod schema 注册 6 个工具（详见 [03-backend-ai-gateway](./03-backend-ai-gateway.md#2-toolregistryai-怎么"看"世界)）。

---

## 步骤 4：streamText 启动（SDK 在这里接管一切）

[`service.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/service.ts) 的 `startChat` 函数里 `streamText` 调用：

```ts
const result = streamText({
  model,
  system: finalSystem,
  messages,
  tools,
  stopWhen: stepCountIs(5)   // 最多 5 轮 "思考 → 调工具 → 拿结果 → 再思考" 的循环
});
```

**这里把主动权完全交给 Vercel AI SDK**。后面发生的事情是 SDK 内部的循环：

```
[步 1]  LLM 看到 system + history + user + tools
        → LLM 决定："先调 getGlobalMaintenanceSummary 看看全局状态"
        → SDK 解析 tool_call → 调 execute() → 把结果塞回 messages
[步 2]  LLM 再看 messages（这次多了 tool result）
        → LLM 决定："再调 read_skill_doc 读 skill-foo 的 SKILL.md"
        → SDK 解析 tool_call → 调 execute() → 塞回
[步 3]  LLM 决定："够了，可以开始编答案"
        → LLM 开始吐文本（文本里可内嵌 JSON action 块，不是独立一轮）
        → SDK 把每个 text-delta 通过 textStream 推出来
```

**`stopWhen: stepCountIs(5)` 的含义**：最多 5 步"思考→工具→结果"循环。防止 LLM 在工具调用里死循环。注意"在文本里嵌 Action"不是独立一步，Action 是混在文本流里的。

---

## 步骤 5：流式回写到 HTTP 响应

[`service.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/service.ts) 的 `startChat` 函数里手动包了一个 `ReadableStream`：

```ts
const streamIterator = iterateStreamChunksWithTimeout(result.textStream, {
  firstChunkTimeoutMs: STREAM_FIRST_CHUNK_TIMEOUT_MS,    // 等首包
  idleChunkTimeoutMs: STREAM_IDLE_CHUNK_TIMEOUT_MS       // chunk 间隔
});
while (true) {
  const next = await streamIterator.next();
  if (next.done) break;
  chunks.push(next.value);
  controller.enqueue(encoder.encode(next.value));        // 每个 chunk 立刻 push 出去
}
// 流结束 → 把 (user, assistant) 两条消息写盘
await writeMessages(conversationId, newMessages);
```

**两个超时拆开**（常量定义在 [`stream-timeout.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/stream-timeout.ts)，注入点在 `service.ts` 的 `iterateStreamChunksWithTimeout` 调用处）：

- `STREAM_FIRST_CHUNK_TIMEOUT_MS = 120_000`：模型在"思考 / 调工具"阶段，可能 10s+ 还没吐第一个字 —— 给 120s 而不是旧的单一 15s
- `STREAM_IDLE_CHUNK_TIMEOUT_MS = 60_000`：已经在流了但中间停了 —— 给 60s

超时不算错，把"超时提示"作为 assistant 文本的一部分落盘，下次打开还能看到上下文。

---

## 步骤 6：前端实时渲染 + 实时抽 Action

回到 [use-chat-service.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/hooks/use-chat-service.ts) 的 `sendMessage` 函数里流式 for-await 循环：

```ts
for await (const chunk of stream) {
  fullText += chunk.delta;                                 // 累积当前所有 assistant 文本
  updateActiveItem(assistantMsgId, { content: fullText }); // 立刻更新气泡（流式打字机）

  const newActions = parseActionBlocks(fullText, actionBlockIds); // 正则扫 JSON action 块
  for (const action of newActions) {
    appendActiveItem({ type: "action", content: action });        // 立刻追加 ActionCard
  }
}
```

**`parseActionBlocks` 是怎么从文本里抽 ActionCard 的**（见 [use-chat-service.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/hooks/use-chat-service.ts) 的 `parseActionBlocks` 函数）：

```ts
const jsonBlockRegex = /```json\s*({[\s\S]*?})\s*```/g;   // 抓所有 JSON action 块
// 对每个块 JSON.parse → 必须 type==="action" 且 data.actionType 在 6 个值里 → 入栈
```

为什么这么简单？因为 LLM 在步骤 4 时就被 system prompt 训练成"必须嵌 JSON action 块"，前端无需做"猜意图"，只需正则解析。

---

## 步骤 7：用户点 Action 按钮

ActionCard 渲染时 `requiresConfirm: true` 就会自带警示样式（`AlertTriangle` 图标 / danger 色）。

- **简单 mutation**（`execute_push` / `execute_publish` / `execute_uninstall`）：点按钮 → `Modal.confirm` 二次确认 → 调对应老 API
- **复杂 mutation**（`execute_install` / `execute_upgrade`）：点按钮 → 进入 **prepare → conflicts → apply** 三步流程
  - prepare：检查要装的东西、列出可能的 conflict
  - conflicts：让用户对每个 conflict 单独选 push / discard / abort
  - apply：调 `/api/projects/:id/install/apply` 真执行
- **request_clarification**：渲染澄清 UI（让用户从 options 里选 / 填字），选完回发 `clarification_reply` JSON 块

**关键**：ActionCard 点击 → 调的是**老 API**（如 `/api/projects/:id/install/apply`），**AI 不参与执行**。这就是"绝不静默执行"原则的硬保障。

---

## 步骤 8：流结束后客户端拉一次"权威态"

[use-chat-service.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/hooks/use-chat-service.ts) 的 `sendMessage` 函数末尾拉权威态：

```ts
const fresh = await api.getConversation(currentId);                   // 从 server 拉
const projected = useCopilotStore.getState().projectMessagesToItems(fresh.messages);
setActiveItems(projected);                                            // 用 server 权威态覆盖本地累积
```

为什么需要这一步？流式过程里 `activeItems` 是"边走边加"的临时态。流结束后用 server 端落盘的 `messages[]` 重新投影一次，保证刷新 / 切会话后 ActionCard / clarification 卡片能正确重建。

---

## 下一步

- [06-prompt-shape-stages](./06-prompt-shape-stages.md) — prompt 在每一阶段长什么样（具体文本 + 5 阶段对照表）
- [04-five-figures](./04-five-figures.md) — 图 1（端到端时序图）对应本文
