# Beehive Skill Manager Copilot (Agent) 设计说明

> 本文档描述 `@beehive-insight/skills` 中新增的"全局智能助手（Agent Copilot）"的架构与交互设计。它是对基础 `Core/Server` 能力的高级封装，旨在通过自然语言和工作流（Workflow）降低维护门槛。

## 0. 实现状态（截至 2026-06-18）

- ✅ v1 首版已交付（详见 §10 实现记录）
  - 服务端：AI 网关 + ToolRegistry（4 个只读工具）+ SSE `/api/ai/chat` + `/api/ai/config`（dev/prod 分层）+ `/api/ai/conversations`（unstorage 持久化）
  - 客户端：`/copilot` 一级路由（**注意：原 `/workflow` 名称已收敛为 `/copilot`**），Ant Design X Block-based UI + 6 种 actionType（含 `request_clarification`，Phase 3 启用）+ prepare→confirm→apply 链路
- 🟡 Phase 3 工作流（创建 workflow / 多轮澄清）尚未完整落地
- 🟡 Phase 4 体验优化（上下文注入、流式重试）尚未完整落地

## 1. 定位与核心原则

### 1.1 什么是 Copilot？
它不是一个普通的 ChatGPT 对话框，而是一个**"带有明确意图路由（Intent Routing）和状态机（State Machine）的专属智能体"**。
- 它的**大脑**是后端的 Agent 服务。
- 它的**手脚**是复用的现存 `Server/Core` API（如 install/push/publish）。
- 它的**脸**是前端的 `/copilot` 路由（**注意：原 `/workflow` 名称已收敛为 `/copilot`**，因实现是"智能体"而非"流程编辑器"）。

### 1.2 核心原则（不越权，不造轮子）
1. **绝不静默执行**：Agent 可以拥有全局读权限（查状态、查 drift），但任何修改动作（Write/Mutation）必须显式返回给前端作为 Action 卡片，由用户点击触发。
2. **复用现有基础设施**：Agent 本身不实现文件解压、内容比对或配置合并，它只能通过组装现有的 Server API 来干活。
3. **消除无效交流**：通过预设的 Context Prompt 和 Workflow，将用户的话收敛到已知场景。如果不清楚指代，必须反问并提供选择（Options）。

### 1.3 扩展设计目标（2026-06-22 用户反馈）

> 本节是对 §1.2 核心原则的**补充**（不替代原有三条），源自 2026-06-22 与用户的设计讨论。

Copilot 在已有三条原则（不越权、不造轮子、消除无效交流）之外，还要满足以下**设计目标**：

1. **健壮性（Robustness）**：协议清晰、接口预留好；演进骨架（五层）的触发条件明确，避免每次新增能力都要重新决策。
2. **可扩展性（Extensibility）**：新增 skill / 新增工具不应改动 Copilot 核心代码；能力应能通过注册表（Registry）声明式增长。
3. **可学习性（Pedagogical）**：设计本身应当对开发者透明、可解释；每次技术决策都应能映射到明确的"解决了哪个目标"。

> **关于"可评测性"的处理**：本节**不将"可评测性"列为独立设计目标**。
> 理由：评测应作为能力建设的**自然结果**——通过 L1（事实层）+ L2（能力层）+ L4（检索层）落地过程中的真实使用反馈，能力边界会自然显现，不需要单独搭 eval harness / golden set。
> 当能力进入 Phase 5+、规模显著扩大时，再单独评估是否引入评测框架。

> **关于目标数量**：本节列举的 3 个目标**不是封闭清单**。目标数量不固定，按需补充；当前 3 个目标对应 v1.x 阶段最迫切的诉求。任何后续新增目标应同步到本节并记录触发场景。

## 2. 架构概览

```text
┌──────────────────────────────────────────────────────┐
│                    前端 (Client UI)                  │
│  ┌────────────────────────────────────────────────┐  │
│  │ /copilot 路由 (Block-based UI)                 │  │
│  │ 渲染：聊天气泡 | Summary 卡片 | Action 按钮      │  │
│  └──────┬───────────────────────────────▲─────────┘  │
│         │ (1) 自然语言输入               │ (4) Action │
│         │ (5) 点击执行 Action            │     Payload│
└─────────┼───────────────────────────────┼────────────┘
          ▼                               │
┌─────────┼───────────────────────────────┼────────────┐
│         │        后端 (Server)          │            │
│  ┌──────▼──────────────┐         ┌──────┴───────┐    │
│  │ /api/ai/chat        │         │ 组装并返回   │    │
│  │ 意图识别 & 状态机   │─────────▶ Action 数据  │    │
│  └──────┬──────────────┘         └──────────────┘    │
│         │ (2) 决定调什么接口                     │            │
│         │                               │            │
│  ┌──────▼───────────────────────────────▼───────┐    │
│  │ 现有核心 API (Projects / Workspace / Skills) │    │
│  └──────────────────────────────────────────────┘    │
└──────────────────────────────────────────────────────┘
```

## 3. 意图路由（Intent Routing）

为了避免 Agent “瞎聊”，入口处定义以下意图：

1. **Global Scan (全局扫描)**：如“查看所有项目哪些需要 push”。
2. **Maintain (单体维护)**：如“把当前发布的某个包删了重发”、“分析 project-A 的 skill-B 为何 drift”。
3. **Create (创建向导)**：如“帮我写个翻译 skill 的模板”。
4. **Knowledge (知识问答)**：解释 doctor 输出、解释配置项。

> **v1 基线说明**：上述 4 类是 v1 的**基线**而非封闭清单。新增意图需满足：(1) 现有 4 类无法收敛；(2) 有明确触发模式；(3) 通过 ToolRegistry + ActionType 既有边界可覆盖。新增时同步在 §5.4 ActionType 清单与 §13 Capability Stack 中检查对齐。

## 4. 工作流状态机（Workflow State Machine）

Agent 内部针对复杂操作维护状态流。以“创建 Workflow”为例：

1. `[Collecting]`：收集意图（用途、面向对象、Target）。
2. `[Generating]`：生成模板与 `beehive-skill.json` 草案（Action: 提供安装选项）。
3. `[Installed]`：已安装到项目，等待用户实际开发（Action: 查看项目状态）。
4. `[Ready_to_Push]`：检测到项目完成，可以推回 Workspace（Action: 准备 Push）。
5. `[Ready_to_Publish]`：Workspace 已同步，准备发布（Action: 预检并发布）。

Agent 的对话实际上是在推动这个状态机流转。

## 5. 前端交互：Block-based UI 与 Action Payload

### 5.1 强制 UI 选型与渲染约束（防偷懒契约）

由于 `/copilot` 页面承载了复杂的对话流、流式 Markdown 渲染以及动态挂载的组件块，**禁止使用原生的 `<ul/li>` 和纯文本渲染**，必须遵循以下强制选型：

1. **对话流容器选型**：
   - 必须使用 **`@ant-design/x`** (Ant Design X) 作为底层 Agent UI 框架，利用其 `Conversations`、`Bubble` 和 `Sender` 组件来处理流式打字机效果、自动滚动和输入上下文。
2. **Markdown 渲染契约**：
   - 必须使用 `@ant-design/x-markdown`（即 `XMarkdown`）作为文本块的渲染器，**与 Ant Design X 的 `Bubble` 主题保持一致**。
   - v1 实施偏差（2026-06-18）：实际未引入 `react-markdown` + `remark-gfm` + `react-syntax-highlighter` 组合，改为 `XMarkdown`，以减少与 Ant Design X 主题的样式冲突。后续如需更细的代码高亮控制，再评估是否引入 `react-syntax-highlighter`。
3. **状态管理契约**：
   - `/copilot` 的会话历史、实体引用上下文（`projectId`, `skillId`）必须抽离至专门的 Zustand Store（例如 `useCopilotStore`）。**严禁**将对话状态与 React 组件的 `useState` 强耦合。
4. **Action Block 渲染契约**：
   - 当收到 `ActionPayload` 时，必须将其渲染为符合我们设计规范的 Glass Card。
   - 若 Action 的 `requiresConfirm` 为 `true`，UI 必须具有警示层级（如 Lucide 的 `AlertTriangle` 图标或 danger 样式）。

### 5.2 交互协议

前端 `/copilot` 页面不再是传统的对话框，而是“积木块”的组合。Agent 的每一次回复，必须返回结构化协议：

### 5.3 JSON 协议示例
```json
{
  "text": "我在 Project Alpha 发现了 skill-foo 存在本地修改。",
  "blocks": [
    {
      "type": "summary",
      "data": { "drifted": [{"projectId": "p-123", "skillId": "skill-foo"}] }
    },
    {
      "type": "action",
      "data": {
        "id": "act-001",
        "label": "批量 Push 回 Workspace",
        "actionType": "execute_push",
        "payload": { "items": [{"projectId": "p-123", "skillId": "skill-foo"}] },
        "requiresConfirm": true
      }
    }
  ]
}
```

### 5.4 ActionType 封闭枚举原则（2026-06-22 用户决策）

> **ActionType 是封闭枚举**（与 ToolRegistry 的可扩展工具集**相反**）。

**为什么 ActionType 必须是封闭枚举**：

- 每个 ActionType 对应**确定的执行链路**（`execute_install` / `execute_upgrade` 走 prepare → conflicts → apply；`execute_push` / `execute_uninstall` / `execute_publish` 走 Modal.confirm → 直接调 API）
- 封闭枚举才能保证：**所有写操作都走二次确认流程**，不出现"漏网"的 action
- **如果 ActionType 可扩展**，LLM 可能输出未定义类型，前端无法路由 → **操作失控**——这会直接破坏 §1.2 "绝不静默执行"的核心原则

> 这是用户 2026-06-22 明确强调的设计约束：**"ActionType 穷举是为了操作可控"**。

**当前定义（6 种）**：

| ActionType | 执行链路 | 状态 |
|---|---|---|
| `execute_install` | prepare → conflicts → apply | ✅ 已落地 |
| `execute_upgrade` | prepare → conflicts → apply | ✅ 已落地 |
| `execute_push` | Modal.confirm → 直接调 API | ✅ 已落地 |
| `execute_publish` | Modal.confirm → 直接调 API | ✅ 已落地 |
| `execute_uninstall` | Modal.confirm → 直接调 API | ✅ 已落地 |
| `request_clarification` | 渲染澄清 UI（让用户选 / 填空） | 🟡 Phase 3 启用 |

**新增 ActionType 的准入标准**（与 §3 新增意图的标准并列）：

1. 必须能确定其执行链路（属于哪种二次确认模式）
2. 必须不能绕过任何二次确认（**绝不静默执行**是 §1.2 硬约束）
3. 必须在 `action-types.ts` 显式注册，并在 plan.md / handoff-prompt.md 同步
4. 必须能由 §13 Capability Stack 既有层承载（L1-L5 已足够；不需要新增层）

> 任何破坏"封闭枚举"的方案（如让 LLM 输出任意 actionType 字符串）应作为 §1.2 原则违背处理，不是"扩展"。

### 5.2 实体记忆（Entity Refs）
如示例中，前端渲染的 `批量 Push` 按钮，其 `payload` 已经包含了明确的 `projectId` 和 `skillId`。
当用户点击时，前端直接拿着这个 Payload 去调原有的 `/api/projects/p-123/install/apply`，Agent 不参与真正的写动作，从而保证安全。

## 6. 后端交互：可插拔的 AI Gateway 与 Tool Registry

为了防止 Agent 层强行耦合特定的模型提供商，并保证本地 API 能被大模型正确调用，后端设计必须遵循以下强制约束：

### 6.1 Vercel AI SDK 与自定义模型网关支持 (OpenRouter / Ollama 等)
- 后端必须使用 **`ai` (Vercel AI SDK)** 作为 Agent 层的底座。
- **严禁**手写 `fetch` 直接调用 OpenAI API 或在代码中硬编码密钥。
- 系统必须支持用户自定义模型网关（如 OpenRouter、Ollama、DeepSeek 等兼容 OpenAI 格式的服务）。
- 利用 `@ai-sdk/openai` 的 `createOpenAI` 工厂函数，动态传入用户配置的 `baseURL` 和 `apiKey`。

### 6.2 模型配置的本地持久化
- 由于这是一个本地工具，模型配置（`baseURL`, `apiKey`, `modelName`）不能强制要求设置环境变量，必须提供用户界面配置。
- **前端配置页**：在 `/copilot` 页面或全局设置中提供 AI 模型配置面板。
- **服务端持久化**：提供配置管理接口 `GET/PUT /api/ai/config`。
  - dev 模式（`NODE_ENV !== "production"`）：配置来自环境变量（`AI_PROVIDER` / `AI_BASE_URL` / `AI_API_KEY` / `AI_MODEL_NAME`），接口返回 `editable: false`
  - prod 模式（`NODE_ENV === "production"`）：配置读写落在 `<workspaceDbRoot>/ai-config.json`（不写入 `beehive-skill-config.yaml`），接口返回 `editable: true`；返回给客户端时 `apiKey` 会被脱敏

### 6.3 Tool Registry（工具注册表）与内部调用规范
- 现有的核心 API（如获取项目列表、获取 drift 状态）不能直接被大模型"猜到"。
- 必须在服务端建立显式的 `ToolRegistry`，利用 AI SDK 的 `tool` 机制（兼容 v6/v7，如 `import { tool } from 'ai'`），将现有的 API 包装为携带强类型 `parameters` 描述的函数。
- **上下文传递规则**：Tool 的 `execute` 函数内部，必须直接调用现有的 Core/Server Service 层函数（通过注入当前的 `workspaceDir`），**严禁通过 HTTP fetch 自调用本机的 API 接口**。
- **示例：**
  ```ts
  import { tool } from 'ai';
  import { z } from 'zod';
  import { getProjectsService } from '../services/projects';

  export const getAllProjectsTool = (workspaceDir: string) => tool({
    description: '获取当前登记的所有项目列表，返回 projectId 及其绝对路径',
    parameters: z.object({}),
    execute: async () => {
      // 直接复用底层逻辑，不走 HTTP
      return await getProjectsService(workspaceDir);
    },
  });
  ```
- **v1 实施状态（2026-06-18）**：4 个只读工具已落地：`getAllProjects` / `getProjectSummary(projectId)` / `runProjectDoctor(projectId)` / `getWorkspaceSummary`。当前实现采用 `createTools({ workspaceDir })` 工厂函数返回的 `Record<string, any>` 形式（直接透传给 `streamText.tools`），与 `ai` SDK 的 `tool()` 工厂函数接口对齐但写法更轻量；如未来需要为单个工具提供独立描述/参数校验，可平滑切换到 `tool()` 工厂。

### 6.4 严格的 SSE 流式契约与 SDK 桥接
为了支持前端 Block-based UI 的渲染，`POST /api/ai/chat/stream` 接口返回的 SSE 必须具备明确的事件分层（`event: text`, `event: block`）。
- **禁止使用 SDK 默认流包装**：因为 AI SDK 的 `streamText().toDataStreamResponse()` 无法在流结束时自然地附加我们的结构化 `Action Payload` 块。
- **强制实现方案**：在 Express route handler 中，利用 AI SDK 的事件钩子（如 `onFinish`）和底层的 `createDataStreamResponse` 或手动写入 SSE 流，从而在文本流传输结束后，精准地追加 `block` 事件。
- **v1 实施状态（2026-06-18）**：采用**手动写入 SSE 流**方案（`res.setHeader` + `res.write` + `res.end`），订阅 `stream.fullStream` 的 `text-delta` / `tool-call` / `tool-result` 事件。SSE 事件类型：
  - `data: { "type": "text", "delta": "..." }` — 文本增量
  - `data: { "type": "tool_call", "toolName": "...", "args": ... }` — 工具调用
  - `data: { "type": "tool_result", "toolName": "...", "result": ... }` — 工具结果
  - `data: { "type": "done", "text": "..." }` — 流结束，附带完整文本
- **v1.x 实施状态（2026-06-24 → 2026-06-30）**：v1 的 SSE 事件协议在 v1.x 落地 L2（ToolRegistry 切到 Vercel AI SDK v6 `tool()` + zod schema）后被替换为 **plain-text 流**：
  - 服务端：`Content-Type: text/plain; charset=utf-8` + `Readable.fromWeb(textStream).pipe(res)`（[chat/router.ts:72-75](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/router.ts#L72-L75)）；`result.textStream` 由 Vercel AI SDK 在 server 内部驱动 tool calls，**client 不再需要 `tool_call` / `tool_result` 事件**——这些信号在 server 端已被消化
  - 客户端：`fetch` + `reader.read()` 读 raw bytes，yield `{ delta: string }`（[services/api.ts:233-245](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/services/api.ts#L233-L245)）
  - ActionCard 提取方式不变（文本流内嵌 ```json action``` 块，前端正则从累计文本中实时解析）
  - 流结束事件从 `data: { "type": "done" }` 简化为 fetch reader `done === true`；messages 落盘在 server 端 [chat/service.ts:200-206](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/service.ts#L200-L206) 触发，client 不再 saveConversation
  - 替换动机：L2 切到 v6 后 `tool()` 工厂 + zod schema 强类型校验已让 server 端天然能跑 tool 循环；client 拿到的就是"已消化 tool 的最终文本流"，SSE 分层事件变成过度工程。换成 plain-text 流后，client 代码从 SSE 事件分发改成简单的 reader.read()，与 `textStream` 类型契约完全对齐
  - 验收：client-ui 19/19 + server 240/240 + tsc 0 错；端到端手测"问 workspace 状态 → 模型 listInstalledSkills → 文本回流 → ActionCard 解析"链路无回退
- **Action Payload 解析路径变更**：v1 放弃了"在流末尾追加 `event: block`"的方案，改为**让模型在文本流中内嵌 ` ```json { type: "action", data: {...} }` 代码块**"，前端用正则从累计文本中实时提取 ActionCard。这样写的好处：(1) 模型在生成解释性文本时自然产出 Action；(2) 不需要 `onFinish` 后置处理；(3) 与 `text-delta` 流式天然兼容。该机制在 v1.x plain-text 流替换中**完全保留**。

### 6.5 SSE / 流式分段超时协议（Phase 4 #2-a）

> 实施状态：**✅ 已落地（2026-07-02，server-only）**。
> 入口：`packages/server/src/features/ai/chat/stream-timeout.ts` + `chat/service.ts:189-274`。
> 单测：`stream-timeout.test.ts` 8 个 case。

#### 6.5.1 问题与动机
v1 的 `chat/service.ts` 旧实现对每个 chunk 重复 race 一个**单一** 15s timeout。当用户提问需要先调 `listInstalledSkills` / `read_skill_doc` / `search_skills` 等工具时，模型思考 + 工具决策 + 工具执行时间通常 > 15s，第一个 text chunk 还没到就被兜底报"AI 请求超时"——但底层模型其实仍在跑。
debug log（2026-06-29 定位）显示：`snapshot.build ≈ 15-19ms`、`listInstalledSkills ≈ 8ms`，真实瓶颈在**模型侧首包 / 工具决策**，不是工具执行慢。单一 15s 超时同时覆盖两个语义截然不同的阶段，必然误杀。

#### 6.5.2 分段超时设计
| phase | 含义 | 默认常量 | 覆盖场景 |
|---|---|---|---|
| `first-chunk` | 第一个 text chunk 到达前的等待 | `STREAM_FIRST_CHUNK_TIMEOUT_MS = 120_000` (120s) | 模型深度思考 + 工具决策 + 工具串行执行 |
| `idle-chunk` | 已开流后，相邻 chunk 间隔 | `STREAM_IDLE_CHUNK_TIMEOUT_MS = 60_000` (60s) | 流式生成中断（网络抖动 / 模型侧卡顿） |

约束（防御性回归）：
- `FIRST ≥ 60s`（保证覆盖深度思考 + 多工具串行的典型耗时）
- `IDLE ≥ 30s`（防止过短把网络小抖动误判为中断）
- `FIRST > IDLE`（否则 idle 永远先于 first 触发，语义错位）

#### 6.5.3 实现契约

**`iterateStreamChunksWithTimeout(source, opts)`（纯异步生成器，副作用零）**
- 输入：`AsyncIterable<string>`（如 Vercel AI SDK 的 `textStream`） + `{ firstChunkTimeoutMs, idleChunkTimeoutMs, sleepFn? }`
- 行为：
  - 第一次 `next()` 使用 `firstChunkTimeoutMs`
  - 后续 `next()` 使用 `idleChunkTimeoutMs`
  - 超时抛 `StreamChunkTimeoutError(phase, timeoutMs)`，由调用方统一捕获并降级
  - 正常 done / 非超时异常均**透传**，不包装
- 测试性：`sleepFn` 可注入 fake clock，单测在 ms 级完成（避免真等待）

**`StreamChunkTimeoutError`**
```ts
class StreamChunkTimeoutError extends Error {
  readonly phase: "first-chunk" | "idle-chunk";
  readonly timeoutMs: number;
}
```
- `name = "StreamChunkTimeoutError"`
- `message` 含 phase + timeoutMs（如 `"stream first-chunk timeout after 120000ms"`）
- 调用方按 `phase` 决定：写哪条 debug log / 给前端返回什么文案

**调用方 `chat/service.ts:189-274` 处理契约**
- 收到 `StreamChunkTimeoutError` → 按 phase 区分文案：
  - `first-chunk` → `"AI 响应超时：等待首包 / 工具决策超过 {sec}s（模型可能仍在执行工具调用或深度思考）。请稍后重试，或更换响应更快的模型/网关。"`
  - `idle-chunk` → `"AI 流式响应中断：chunk 之间超过 {sec}s 无输出。请重试或更换模型。"`
- 把文案作为**最后一个 chunk** `controller.enqueue()` 出去（client 用 reader 就能读到，与正常流结束语义一致；不需要新事件类型）
- 落盘口径：**部分成功**——把 user + assistant（含超时文案）两条 messages 写盘，下一次打开会话仍能看到上下文
- 写 debug log：`chat.stream-timeout`（`phase` / `waitedMs` / `timeoutMs` / `chunksBeforeTimeout`）

#### 6.5.4 不在本轮范围（Phase 4 #2-b 🟡）
- **客户端自动重连**：流中途断开后基于 `chatId` + 已接收 content 长度自动重连（指数退避）
- **服务端断点续传**：按 `conversationId + 已发送字节偏移` 续传（增量保存 chunks）
- **触发条件**：业务/产品反馈 stream 中断对用户体感影响显著、或需在弱网/切换网络场景保证连续性

#### 6.5.5 与 §6.4 的关系
- §6.4 定义了**事件流契约**（plain-text 流 + ActionCard 内嵌）
- §6.5 定义了**流式超时契约**（两段超时 + 超时文本作为最后 chunk）
- 两者在 client 视角是**同一种流**：都是 raw text byte，超时文案只是"特别长的最后一个 chunk"，无需新事件类型

## 7. 会话管理策略 (Session Lifecycle)
- **无状态后端**：MVP 阶段，后端的 AI 网关不维护会话状态。每次请求 `POST /api/ai/chat` 时，前端需在 payload 中携带完整的 `messages` 历史数组。
  - **v1.x 收口（2026-06-30）**：上述口径**已废弃**——`POST /api/ai/chat/:conversationId` 的 body 现在只有 `{ message, context? }` 两个字段；server 端用 `conversationId` 走 `readMessages` 拉 history 拼 messages（[chat/service.ts:141-145](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/service.ts#L141-L145)），流结束再 `writeMessages` 落盘。"无状态后端"从字面意义仍成立（每次请求不带 in-memory 状态），但 payload 不再需要带 history。
- **前端内存管理**：`/copilot` 页面的会话历史使用 Zustand 在**内存中管理**，建议限制最近 20 条消息。
- **生命周期**：v1 已落地**会话持久化**（2026-06-18 实施偏差）——服务端 `POST /api/ai/conversations` 通过 unstorage fs driver 把会话元数据写入 `<server>/public/conversations/<id>.json`；v1.x（2026-06-24 → 2026-06-30）后**消息级持久化也下沉到 server**——流结束后 `chat/service.ts:200-206` 直接调 `writeMessages(conversationId, newMessages)` 把 (user, assistant) 两条 messages 落盘到同一目录下的 `<id>.json`；client 不再调 `api.saveConversation`，改为在流结束后 / 切会话时 `api.getConversation(id)` 拉 `messages[]` 投影为 `activeItems`，刷新页面 / 切换会话后从 `/api/ai/conversations` 拉回历史会话列表。
- **v1 限制**：服务端不持久化消息级别（messages[]），仅持久化对话元数据 + 时间线 items；下次发起新对话仍需前端把 messages 数组带在 `POST /api/ai/chat` 里。
  - **v1.x 收口（2026-06-30）**：上述限制**已解除**——server 端在每次流结束后通过 `writeMessages` 持久化 `messages[]`；client `useChatService.sendMessage` 不再需要把整段 history 带在 `POST /api/ai/chat` body 里，server 内部用 `conversationId` 走 `readMessages` 拉 history 拼 messages。详见 §7 生命周期段。

## 8. 当前已识别的兜底与降级方案（持续补充）
- **网络/流式中断**：前端 `AbortController` 支持取消；`onError` 弹 `message.error`
- **Action 解析失败**：模型未按约定返回 `\`\`\`json action` 块时，前端用 `inferActionTypeFromLabel(label)` 兜底推断
  - **v1.x 收口（2026-06-30）**：上述兜底已**删除**——`inferActionTypeFromLabel` 在 review 阶段被识别为 dead code（全仓 0 调用方；未接路径上的兜底语义是理论隐患），整函数删除（详见 §10.3 v1.x 偏差表）。当前行为：模型未按约定返回 action 块时，前端 `parseActionBlocks` 的 `try/catch` 静默忽略该 block；不渲染 ActionCard，也不弹错误提示（避免对用户造成"模型坏了"的误判）。如果未来真的需要兜底，再新增独立函数，不沿用旧名。
- **AI 配置缺失**：服务端返回 `400 { error: "bad_request", message: "AI 未配置..." }`，前端弹 `<NotConfigured />` 友好引导页
- **dev 模式误改 AI 配置**：`PUT /api/ai/config` 在 dev 模式不支持保存，返回非 2xx（message 提示开发环境需用环境变量），避免本地 `.env.local` 与表单配置打架

## 9. 验收标准（v1）

- [x] `/copilot` 路由可访问，未配置 AI 时展示 `<NotConfigured />` 引导
- [x] dev 模式不允许保存 AI 配置（`PUT /api/ai/config` 返回非 2xx，message 提示使用环境变量）
- [x] dev 模式未设 env vars 时，`/api/ai/chat*` 返回 `400 { error: "bad_request", message: "AI 未配置..." }`
- [x] prod 模式下配置保存到 `<workspaceDbRoot>/ai-config.json`，apiKey 脱敏返回
- [x] 6 种 actionType 全部接通（`execute_push` / `execute_uninstall` / `execute_publish` / `execute_install` / `execute_upgrade` / `request_clarification`，其中 `request_clarification` Phase 3 启用）
- [x] `execute_install` / `execute_upgrade` 走 prepare→conflicts→apply 链路
- [x] 会话持久化到 `<server>/public/conversations/<id>.json`
- [ ] Phase 3：创建 workflow / 多轮澄清机制（待 Phase 3 落地）
- [ ] Phase 4：上下文注入（从 Projects/Workspace 跳到 `/copilot` 时带实体引用）

## 10. v1 实现记录（2026-06-18）

### 10.1 服务端

- `packages/server/src/features/ai/index.ts` — barrel（暴露 `AIChatRouter` / `AIConfigRouter` / `AIConversationsRouter` / `AIModelValidateRouter`）
- `packages/server/src/features/ai/config/service.ts` — `AIConfigSchema` / `isProductionAIConfigMode` / `getAIConfigSource` / `loadAIConfig` / `saveAIConfig` / `maskConfig`
- `packages/server/src/features/ai/config/router.ts` — `GET/PUT /api/ai/config`
- `packages/server/src/features/ai/chat/router.ts` + `chat/service.ts` — `/api/ai/chat`（chat 入口与流式输出）
- `packages/server/src/features/ai/chat/provider.ts` — provider 适配（`createOpenAI({ baseURL, apiKey })` + `streamText`）
- `packages/server/src/features/ai/chat/tools.ts` — ToolRegistry
- `packages/server/src/features/ai/chat/stream-timeout.ts` — `iterateStreamChunksWithTimeout` + `StreamChunkTimeoutError`（§6.5 分段超时）
- `packages/server/src/features/ai/conversations/router.ts` + `conversations/store.ts` — conversations CRUD（持久化到 `<server>/public/conversations/`）
- `packages/server/src/features/ai/model-validate/router.ts` + `model-validate/service.ts` — `POST /api/ai/model-validate`（只读 server-side）
- `packages/server/src/features/ai/tools/{maintenance-summary,read-skill-doc,get-skill-versions,list-workspace-skills,search-skills}-service.ts` — L2 5 个只读 service（`listInstalledSkills` 内置在 `chat/tools.ts`）
- `packages/server/src/develop-env.ts` — dotenv 仅在非 production 加载 `.env.local`
- `packages/server/src/app.ts` — 注册 AI routers（config/chat/conversations/model-validate）

### 10.2 客户端

- `packages/client-ui/src/pages/copilot/index.tsx` — `/copilot` 主页面（Sider + Content）
- `packages/client-ui/src/pages/copilot/components/{action-card,ai-config-modal,block-renderer,chat-input,not-configured,timeline}/index.tsx`
- `packages/client-ui/src/pages/copilot/hooks/{use-chat-service,use-action-handler}.ts`
- `packages/client-ui/src/pages/copilot/utils/{action-handlers,action-types}.ts`
- `packages/client-ui/src/stores/copilotStore.ts` — Zustand
- `packages/client-ui/src/services/api.ts` — 新增 AI 相关方法

### 10.3 实施偏差（与原设计）

| 项 | 原设计 | 实际实现 | 原因 |
|---|---|---|---|
| 路由名 | `/workflow` | `/copilot` | "智能体"语义比"流程"更贴切 |
| Markdown 渲染 | `react-markdown` + `remark-gfm` + `react-syntax-highlighter` | `XMarkdown`（`@ant-design/x-markdown`） | 减少与 Ant Design X 主题样式冲突 |
| Tool Registry 写法 | `tool()` 工厂 + zod schema | `Record<string, { description, parameters, execute }>` | v1 轻量化；4 个工具参数简单 |
| Action Payload 注入点 | 流末尾 `event: block` | 文本流内嵌 `\`\`\`json action` 块 | 与 `text-delta` 流式天然兼容，模型产出更自然 |
| 会话持久化 | 仅内存（页面刷新即清空） | unstorage fs 持久化到 `<server>/public/conversations/` | 满足"会话可恢复"的实际需求 |

#### v1.x 增量阶段（2026-06-24 → 2026-06-30）

> 本节为补强；2026-06-22 后的 5 轮大改动均按 v1 偏差表口径追加。

| 阶段 | 项 | 原设计 | 实际实现 | 原因 |
|---|---|---|---|---|
| 2026-06-24 | Tool Registry 写法（v1.x L2 落地时） | `Record<string, ...>` 轻量形式（沿用 v1） | 改回 `tool()` 工厂 + zod schema（Vercel AI SDK v6） | L2 工具数增加 + 强类型校验需要；ToolSet 推断依赖 zod schema |
| 2026-06-25 | L2 P0 工具设计 | 零散只读工具优先 | 先做 `getGlobalMaintenanceSummary` 汇总型工具 | 用户最关心"现在该维护什么"，汇总型价值高于零散探查；明确先后顺序 |
| 2026-06-25 | L2 其余工具数量 | 3-5 个 | 扩到 6 个（`listInstalledSkills` + 5 个新工具） | 维护视图优先 + 零散探查完整覆盖 |
| 2026-06-29 | 调试日志方案 | 引入 `pino` 等 npm 库 | zero new deps 自研 `debugLogger`（`packages/server/src/shared/log/debug-logger.ts`） | 硬约束 #5 禁止新增 npm dep；落盘 + 脱敏 + 开关需求自研可控 |
| 2026-06-29 | snapshot 性能方案 | N 次串行 sha256 | 8 路并发（`mapWithConcurrencyLimit`） | 17 个 artifact 实测从 200ms+ 降到 23ms |
| 2026-06-30 | AI 模型测试端点 | `POST /api/ai/config/test`（写入 dev 配置） | `POST /api/ai/model-validate`（**只读 server-side 当前生效 AIConfig**） | dev 模式不允许保存；改"只读验证"语义避免 dev/prod 行为分叉；契约 `AITestConfigRequest/Response` 改名 `AIModelValidateRequest/Response` |
| 2026-06-30 | Ask Copilot 入口 | 5 处按钮（Projects / Workspace Overview / Artifacts 的 Table + Card） | UI 入口全部移除 | 实测发现 UI 传参但模型未真正基于 project/skill 状态回答；先暂停等主轴 B / C 重启 |
| 2026-06-30 | 1c URL effect 清理 | 保留 `useSearchParams` URL → store 写入逻辑 | 整段删除（22 行；`packages/client-ui/src/pages/copilot/index.tsx`） | `activeSource` 默认空，写入路径归零；重启走 store 级 / 持久化，不再回到 URL |
| 2026-06-30 | clarification 回传 | 用户在 chat 重输澄清结果 | 内嵌 `clarification_reply` action JSON 块（`buildClarificationReply`） | 模型可结构化识别"这是对其前一条 clarification 的答复"，无需 LLM 兜底解析纯文本 |
| 2026-06-30 | 历史 ActionCard 重建 | 持久化 ActionCard metadata 到 server | 从 assistant 文本 `parseActionBlocksFromText` 重建 | ActionCard 是"模型建议"而非"用户操作"，不需要独立持久化；assistant 文本是 single source of truth |
| 2026-06-30 | `setActiveId` 行为 | 切换会话时清空 `activeSource`（默认行为） | 切换时**保留** `activeSource`（显式 fix） | 上下文跨轮次稳定；4 个 store 单测覆盖（切换 / 切 null / 切空 items / 连续切换） |
| 2026-06-30 | `inferActionTypeFromLabel` 函数 | 保留 + 兑底返回 `request_clarification` | **整函数删除**（dead code：全仓 0 调用方，2 文件仅 `import type { ActionType }`） | review 阶段发现：函数预留但未接任何调用点；未接路径上的兑底语义是理论隐患；直接删除比改兑底更安全。验收：client-ui tsc 0 错 + vitest 19/19 全绿。 |
| 2026-06-30 | Copilot 概念边界 §Phase 4 #7 方案 A | system prompt 顶部未定义 Workspace vs Project 拓扑（只写“help users manage skills, projects, and workspace maintenance”） | 抽 `buildTopologySegment()` 纯函数注入 system prompt 顶部；含 Workspace/Project 定义 + 数据流方向 + 严禁错误类比 + 工具读侧映射；7 个单测覆盖 | 0 代码风险 / 0 工具改动 / 不动 snapshot；解决多轮 chat 中模型把 workspace 当项目、project 当子模块的误判根因。验收：server 240/240（+7）、tsc 0 错。剩余 §Phase 4 #7 方案 C（snapshot 填 projects 字段）需先决 projects 来源 + 隐私方案。 |
| 2026-06-30 | §6.4 SSE 协议 | v1「手动写入 SSE 流」+ 4 类事件（`text` / `tool_call` / `tool_result` / `done`）+ `Content-Type: text/event-stream` | **plain-text 流**：`Content-Type: text/plain; charset=utf-8` + `Readable.fromWeb(result.textStream).pipe(res)`；client 用 `fetch` + `reader.read()` yield `{ delta }` | L2 切到 Vercel AI SDK v6 `tool()` + zod schema 后，server 内部已消化 tool calls，client 拿到的就是「已消化 tool 的最终文本流」；SSE 分层事件变成过度工程。ActionCard 提取方式（```json action``` 内嵌 + 正则解析）不变，messages 落盘从 client `saveConversation` 改为 server 端 `writeMessages`（[chat/service.ts:200-206](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/service.ts#L200-L206)）。验收：client-ui 19/19 + server 240/240 + tsc 0 错。详见 §6.4 v1.x 实施状态。 |
| 2026-07-02 | §6.5 SSE 流式超时协议（Phase 4 #2-a）| 单一 15s timeout 对每个 chunk race（不分阶段） | 拆两段超时：`STREAM_FIRST_CHUNK_TIMEOUT_MS=120_000` / `STREAM_IDLE_CHUNK_TIMEOUT_MS=60_000`；抽 `iterateStreamChunksWithTimeout` 纯异步生成器 + `StreamChunkTimeoutError(phase, timeoutMs)`；超时文本作为最后一个 chunk 推给前端；超时也按"部分成功"落盘；`chat.first-chunk` / `chat.stream-timeout` 主链路埋点 | 解决"模型思考 + 工具决策"耗时 > 15s 时被单一 timeout 误杀；按 phase 给前端不同可操作文案（"等待首包 / 工具决策超过 Xs" vs "流式响应中断"）；`sleepFn` 注入使单测在 ms 级完成（8 个 case）。验收：server 240/240 + tsc 0 错。**不含**客户端重连 / 服务端断点续传（归 §Phase 4 #2-b，按业务诉求启动）。 |

## 11. 实施日志

- 2026-06-17：完成设计沉淀（`agent-copilot-design.md` / `agent-copilot-plan.md`），路由名定为 `/workflow`
- 2026-06-18：v1 首版交付；路由名从 `/workflow` 收敛为 `/copilot`；6 种 actionType 全部接通（含 `request_clarification`，Phase 3 启用）；会话持久化已落地

## 12. 后续阶段（Phase 3A / 3B / 4）

- **Phase 3A — 读优先工作流（2026-06-30 验收复核后口径）**
  - 已落地：`request_clarification` UI、查询结果到 `ActionCard` 的桥接、`context` 透传、`buildContextHint` 工具指令修正、结构化 `clarification_reply` 回传
  - 剩余收口：
    - `activeSource` 生命周期：切会话 / 新建会话后不能被 `setActiveId()` 清空
    - 历史会话恢复：`ActionCard` / clarification 卡片需要能从 assistant 消息中重建
    - 最小运行态验证：`澄清 → ActionCard → confirm/apply`、以及带上下文进入后的工具检索行为
- **Phase 3B — 写优先工作流**
  - 创建 workflow：`[收集] → [模板建议] → [安装] → [推送] → [发布]` 状态机
  - 更重的写入型工具（如 `generateSkillTemplate` / `writeToWorkspace`）继续后置，且仍受 `prepare → confirm → apply` 门禁
- **Phase 4 — 体验优化**
  - 流式重试 / 指数退避
  - ActionCard 二级确认细化（每个 conflict 单独选择）
  - ToolRegistry 扩写：增加 `getInstallPlan` 等更高阶只读规划能力
  - ActionType 协议版本化：当前 `payload` 字段为 `Record<string, unknown>`，建议引入 zod schema + `version` 字段。

## 13. 演进骨架 Capability Stack（2026-06-22 用户反馈）

> 本节定义 Copilot 的**五层演进骨架**，作为 Phase 3+ 的设计蓝图。
> **原则**：终局清晰、实施克制。每层都有明确的"触发条件"，未达触发条件前不实施。

### 13.0 为什么是五层而不是平铺（反 Tool 穷举设计论证）

**核心问题**：随着能力增长，持续往 ToolRegistry 加 tool 是否会变成穷举式维护？

**回答**：是的——走 v1 那种"每加一个能力就手写 ToolEntry"的路径，到一定规模会撞两个硬墙：

1. **模型选择能力墙**：LLM 工具超过 ~20-30 个时，选择准确率显著下降
2. **维护成本墙**：每个新工具都要写 description / parameters / execute 三件套，且不能影响现有调用

**五层骨架的反穷举组合拳**：

- **L4（检索层）**：工具数量增长时的**性能补丁**——动态选 top-K 给模型，而不是全部塞进 context
- **L5（架构层）**：从"平铺 N 个工具"转向"少量元工具 + 动态路由"
- **L3（成长层）**：从"手写 ToolEntry"转向"Skill 自描述 + 运行时发现"

**临界点判断**（避免过早抽象）：

- 工具数 < 10：直接平铺，元抽象是过度设计
- 工具数 10-30：加分类标签 + description 优化
- 工具数 > 30：必须上 L5 元抽象
- **v1 当前 4 个工具，远未到临界点 → L4/L5/L3 暂不实施是正确的**

### 13.1 五层定义

| 层 | 名称 | 作用 | 触发条件（何时实施） |
|---|---|---|---|
| L1 | 事实层 | 每次对话组装 workspace snapshot 进 system message，提供事实基础 | ✅ **现在做**：解决"全局性问题答不对" |
| L2 | 能力层 | ToolRegistry 扩写：让 LLM 能直接调用的工具集合 | ✅ **现在做**：Phase 4 已规划 |
| L4 | 检索层 | 当 L1 全量注入撞 context window 时，引入 RAG / 索引化过滤 | 🟡 **中期触发**：L1 注入规模触顶 |
| L5 | 架构层 | 元工具 + 意图路由标准化协议，让实现可替换 | 🟡 **中期触发**：L1+L2 协议稳定后 |
| L3 | 成长层 | Skill-as-Agent：让已安装 skill 自动成为 Copilot 可调用能力 | ⚪ **远期触发**：业务明确提"与具体 skill 对话" |
| L6+ | 未来层 | 若出现当前五层无法承载的新维度（如权限 / 审计 / 多模态 / 治理），在此补充 | 🆕 **按需新增**：当前不预设 |

> **关于层数**：五层不是封顶。`L6+` 是显式的"留白位"——任何无法塞进 L1-L5 的新能力都先考虑放到 L6+，而不是改 L1-L5 的语义。

### 13.2 阶段划分

> §13.1 给出五层定义与触发条件；本节按"现在做 / 中期触发 / 远期触发 / 按需新增"四档细化，标注每层当前状态、对应阶段、退出条件。

#### 现在做（v1.x 增量，2026-06-22 决策；✅ 2026-06-30 全部收口）

- **L1 事实层**（✅ 已完成，2026-06-24 → 2026-06-30 多次加固）
  - 现状：`buildWorkspaceSnapshot` + `renderWorkspaceSnapshot` 注入 system message；keywords 排序 + `maxTotalChars` 硬上限
  - 触发条件达成：解决"全局性问题答不对"
  - 涉及文件：`packages/server/src/features/ai/chat/{service.ts,snapshot.ts}`
- **L2 能力层**（✅ 已完成，2026-06-25 全量收口）
  - 现状：6 个只读工具完整落地（`listInstalledSkills` / `getGlobalMaintenanceSummary` / `read_skill_doc` / `get_skill_versions` / `list_workspace_skills` / `search_skills`）
  - 验收：模型可主动探查 workspace 内容；新增工具不需改 Copilot 核心代码
  - 涉及文件：`packages/server/src/features/ai/{tools.ts,maintenance-summary-service.ts,read-skill-doc-service.ts,get-skill-versions-service.ts,list-workspace-skills-service.ts,search-skills-service.ts}`
- **L4 检索层**（✅ 已完成，2026-06-25 雏形 → 2026-06-29 chat 主链路 keywords 完整收口）
  - 现状：snapshot render 层支持 limit / 分页 / 关键字优先级 / 总字符硬上限；`extractKeywordsFromMessage` 把用户输入透传给 `renderWorkspaceSnapshot({ maxTotalChars: 6000, keywords })`
  - 验收：system message 大小可控；chat 主链路真正能用关键字优先级排序
  - 涉及文件：`packages/server/src/features/ai/chat/{snapshot.ts,service.ts}`
  - 备注：本次 L4 落地为 L1 增强（不独立）；L4 独立能力（向量索引 / RAG）未触发

#### 中期触发（工具数 10-30）

- **L5 架构层**（🟡 未触发）
  - 触发条件：ToolRegistry 工具数 > 10 时，引入元工具 + 意图路由标准化协议
  - 现状：当前 6 个工具，远未到临界点（< 10）
  - 监控：每新增 1 个工具需重新评估 §13.0 临界点
- **L4 独立能力（向量索引 / RAG）**（🟡 未触发）
  - 触发条件：L1 全量注入撞 context window（> 1M token）
  - 现状：`maxTotalChars: 6000` + keywords 排序即可控

#### 远期触发（业务明确后）

- **L3 成长层（Skill-as-Agent）**（⚪ 未触发）
  - 触发条件：业务明确提"与具体 skill 对话"
  - 现状：当前只读工具覆盖 Skill 视角，但不允许 Skill 反向成为 Copilot 能力

#### 按需新增

- **L6+**（🆕 当前不预设）
  - 任何无法塞进 L1-L5 的新能力先放 L6+，不改 L1-L5 语义
  - 候选项：权限 / 审计 / 多模态 / 治理

> **关于临界点（§13.0 重申）**：
> - 工具数 < 10：直接平铺（L1/L2 现状）
> - 工具数 10-30：加分类标签 + description 优化
> - 工具数 > 30：必须上 L5 元抽象
> - 当前 6 个工具（v1.x L2 完整落地后），距 L5 触发尚有 4 个工具的预算
