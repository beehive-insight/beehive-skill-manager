# Beehive Skill Manager Copilot (Agent) 开发计划

> 依赖设计文档：[agent-copilot-design.md](../design/agent-copilot-design.md)

本项目旨在为 `@beehive-insight/skills` 增加基于 AI Agent 的全局工作流能力。遵循"不重新造轮子、不破坏现有安全链路"的原则，分阶段实施。

## 0. 实施状态（截至 2026-06-30）

| 阶段 | 状态 | 备注 |
|---|---|---|
| Phase 1 — AI 网关 & 意图路由 | ✅ 已交付 | `/api/ai/config` dev/prod 分层；chat 走 `text/plain` 流；ToolRegistry 当前可用工具：**6 个**（`listInstalledSkills` / `getGlobalMaintenanceSummary` / `read_skill_doc` / `get_skill_versions` / `list_workspace_skills` / `search_skills`，v1.x L2 全量 2026-06-25 落地） |
| Phase 2 — `/copilot` 路由 Block-based UI | ✅ 已交付 | Ant Design X + Zustand + 6 种 actionType（含 `request_clarification`，Phase 3 启用） |
| Phase 3 — 核心工作流（读优先工作流） | ✅ 已交付（2026-06-30 独立验收通过） | `request_clarification` UI / `ActionCard` 桥接 / `activeSource` 跨轮次保留均已落地并通过独立验收；`context` route 透传 + `buildContextHint` 改 `client-context` + `clarification_reply` 结构化回传 + `setActiveId` 不清空 `activeSource` + `projectMessagesToItems` 重建 action/clarification 卡片 均已落地（`copilotStore.test.ts` 10 个 case + `use-action-handler.test.ts` 9 个 case + `features/ai/chat/router.test.ts` 9 个 case + `features/ai/chat/service.test.ts` 19 个 case）；最小手测记录详见 [`copilot-phase3a-manual-test.md`](./copilot-phase3a-manual-test.md) |
| Phase 4 — 体验优化（上下文注入 / 流式重试） | 🟡 部分启动（2026-06-22 拆分） | v1.x 增量子集（L1+L2+L4 完整）已收口（2026-06-29）；2026-06-30 完成"模型测试端点切换"（`POST /api/ai/model-validate`），但"上下文注入"按用户决定暂停（UI 入口已收，底层链路保留）；Phase 4 全量待 Phase 3 启动后并行；详见 [agent-copilot-design.md §13](../design/agent-copilot-design.md) |

> 路由名变更：原计划中的 `/workflow` 在 v1 实施时统一收敛为 `/copilot`（"智能体"语义比"流程"更贴切）。后续若需独立"非对话的工作流编排"页面，再起 `/workflow` 路由。

## Phase 1: 建立基础 AI 网关与意图路由（服务端）✅ 已交付

本阶段核心：在 `packages/server` 中搭建可插拔的 AI Gateway，建立 `ToolRegistry` 机制，以及第一条"只读探索"链路。
**强制选型**：必须使用 `ai` (Vercel AI SDK) 及 `@ai-sdk/openai`，严禁手写原生 fetch。

1. **AI 基础网关与依赖引入** ✅
   - `packages/server/package.json` 中已安装 `ai`, `@ai-sdk/openai`。
   - `GET/PUT /api/ai/config` 已实现：dev 模式从环境变量读取并返回 `editable: false`；prod 模式读写 `<workspaceDbRoot>/ai-config.json`（不污染公开的 `beehive-skill-config.yaml`）。
   - AI 网关与工具实现位于 `packages/server/src/features/ai/`，封装 `createOpenAI({ baseURL, apiKey })` 动态加载配置，支持 OpenRouter / Ollama / DeepSeek 等 OpenAI 兼容服务。
2. **Tool Registry 与协议接口** ✅
   - Chat：`POST /api/ai/chat/:conversationId`，接收 `{ message }`，返回 `Content-Type: text/plain; charset=utf-8` 的 delta 文本流。
   - 持久化：服务端在流结束后将 `{ role, content }[]` 追加落盘到 `<packages/server>/public/conversations/<id>.json`。
   - 系统级 Context Prompt 已注入人设与"绝不静默执行"约束，并注入 workspace snapshot（L1）。
3. **基础工具绑定 (Tool Use/Function Calling)** ✅
   - 当前已落地只读工具（共 **6 个**，v1.x L2 全量 2026-06-25 落地）：
     - `listInstalledSkills`：列出 workspace 下所有 skill 的 id+version（保留）
     - `getGlobalMaintenanceSummary`（v1.x L2 P0）：跨 Projects + Workspace 汇总"现在该维护什么"，按 §14.7.1 schema 输出（counts + projects + workspace.needsPublish + truncated + nextCursor），默认全局 scope、`projectIdContext` 仅作相关性提示、limit/cursor/截断有严格保护、不输出 absDir 等本机敏感路径
     - `read_skill_doc`（v1.x L2 其余）：只读读取 `<workspace>/packages/<id>/` 下的任意文件（默认 SKILL.md）；输入 `{ skillId, file?, limit? }`，`limit` clamp 到 [0, 200_000]；输出 `{ ok, data | error }`；安全：拒绝 `..` / 绝对路径 / Windows 盘符 / null byte；`path` 用 POSIX-relative
     - `get_skill_versions`（v1.x L2 其余）：列出 `<workspace>/storage/<id>/` 下的所有已发布版本；输入 `{ skillId, maxVersions? }`，`maxVersions` clamp 到 [1, 500]；输出 `{ skillId, versions: [{ version, sha256, size, modifiedAt }], total }`；按 version 倒序；不输出 absDir
     - `list_workspace_skills`（v1.x L2 余下）：列出 workspace 真源（packages/）下所有 skill 的结构化元信息；输入 `{ limit?, cursor? }`，`limit` clamp 到 [1, 500]；输出 `{ skills: [{ id, version?, files?, contentHash?, updatedAt?, hasDoc, errors? }], total, truncated, nextCursor? }`；与 `listInstalledSkills` 区别：返回结构化对象但**不输出 absDir**
     - `search_skills`（v1.x L2 余下）：在 workspace 真源 + projects 中按 skillId 模糊搜索（substring + case-insensitive）；输入 `{ query, scope?: "all"|"workspace"|"projects", maxProjects?, maxWorkspaceSkills?, maxProjectSkills? }`，`query` 强校验（trim + 非空 + ≤200）；输出 `{ query, scope, workspace: { matches, total }, projects: { matches }, truncated }`；projects 命中带 `workspaceSyncStatus` + `drift`；不输出 absDir/projectDir
   - ✅ ToolRegistry 完整覆盖 L2 工具集。后续若需新增"搜索"或"反向引用"类工具，按 ToolRegistry 注册模式增量补齐即可。
   - ✅ **`getGlobalMaintenanceSummary.summary.skillsTotal` 统计口径已修正（2026-06-29）**：改用 `summary.skills.length` 真实总数，与 `needsPush + workspaceChanged + synced + unknown` 分解结果一致；新增 2 个 case 验证 `1 drift + 1 synced → skillsTotal=2` 以及 `maxSkillsPerProject` cap 时 `sum == skillsTotal`。

## Phase 2: 建立前端 Copilot 工作台 (UI Layer) ✅ 已交付

本阶段核心：在 `packages/client-ui` 中实现 Block-based UI，即 `/copilot` 路由。
**强制选型**：必须使用 `@ant-design/x` (Conversations / Bubble)、`@ant-design/x-markdown` 进行流式渲染，并使用 Zustand (`useCopilotStore`) 管理会话与实体上下文，严禁使用原生 `<ul>` 裸写聊天框。

1. **路由与布局** ✅
   - `/copilot` 一级页面已落地。
   - AI 配置面板由 `AiConfigModal` 组件提供（Provider / Base URL / API Key / Model / 测试模型），与后端 `GET/PUT /api/ai/config`（以及模型测试接口）打通。
   - 左侧历史会话列表（`Conversations` + `Menu`），中间对话与 Block 流（`Bubble.List` + `XMarkdown`），底部输入（`Sender`）。
2. **Block 渲染器与 Action 映射层** ✅
   - `use-action-handler` 实现 `ActionHandlerRegistry`：解析 `\`\`\`json action` 块，将 5 种 `actionType` 映射到现有 API Hook 或交互组件。
   - 时间线渲染以 `message` + `action` 为主，不依赖 `tool_call` / `tool_result` 事件（chat 为纯文本流）。
3. **写操作对接 (Mutation Binding)** ✅
   - `ActionCard` 点击事件直接对接 `prepare → confirm → apply` 组件链路（`execute_install` / `execute_upgrade`），简单 mutation 走 `Modal.confirm`（`execute_push` / `execute_uninstall` / `execute_publish`）。
   - **AI 只出主意，真实代码走老路**。

## Phase 3: 核心工作流实现 (Workflow Scenarios) ✅ 已交付（2026-06-30 独立验收通过）

本阶段核心：先把“读优先工作流”做扎实，让 Copilot 能稳定完成状态探查、意图澄清、受控操作推荐；代码层 + 测试层 + 最小手测全部收口，详见 [`copilot-phase3a-manual-test.md`](./copilot-phase3a-manual-test.md)。

1. **Phase 3A — 全局扫描与诊断 (Global Scan)**：
   - ✅ 基础读能力已具备：跨项目状态汇总与 6 个只读工具已可回答“帮我看看哪些 skill 需要 push/publish/同步”等指令。
   - 下一步不是继续堆写工具，而是围绕查询结果做 **Action 输出与 UI 呈现增强**。
   - scope 口径：默认全局（跨 Projects + Workspace）；当存在 `projectId` 上下文时，用于提高相关性（例如优先展示该 project 的摘要），但不强制把范围收窄为单一 project。
   - 输出协议：全局维护视图的输入/输出 schema 以 `design.md §14.7.1` 为准（包含 cursor/limit、Top N、truncated、nextCursor）。
2. **Phase 3A — 多轮澄清机制 (Clarification Loop)** ✅
   - `request_clarification` 类型 Action 返回与前端按钮 UI 已落地。
   - ✅ 当前点击选项后会回发结构化 `clarification_reply` JSON 块（`buildClarificationReply` 9 个单测覆盖；payload 未知字段透传 + options 重复 value 不去重 2 个 case 是本轮新增）。
   - ✅ 最小 `/copilot` 手测证明模型在收到 `clarification_reply` 后会继续推进原任务，详见 [`copilot-phase3a-manual-test.md`](./copilot-phase3a-manual-test.md)。
3. **Phase 3A — 受控操作推荐 (Guided Operations)** ✅
   - 模型已可基于查询结果生成 `execute_install` / `execute_upgrade` / `execute_push` 等 `ActionCard` payload，前端也已能桥接到既有执行链路。
   - **不新增自动驾驶写路径**：实际执行继续复用现有 `prepare → confirm → apply` 链路，AI 只负责推荐目标与参数。
   - ✅ 历史 `ActionCard` / clarification 卡片现已能从会话消息重建（`projectMessagesToItems` 6 个单测），刷新页面或重开会话后可继续点击执行。
4. **Phase 3A — 上下文注入重启（改方案）** ✅
   - 代码中已存在 `copilotStore.activeSource` + chat 请求 `context` 的基础形态；`/copilot` 进入时仍会从 URL 读一次 `?projectId&skillId` 后写入 store，再清掉 URL。
   - ✅ `/api/ai/chat/:conversationId` 真实入口已透传 `context`（`extractChatContext` 9 个单测）；`buildContextHint` 已改为 `source="client-context"` + `search_skills(scope="projects")` / `read_skill_doc(...)` 指令（12 个 buildContextHint 单测）。
   - ✅ `copilotStore.setActiveId()` 不再清空 `activeSource`（4 个单测覆盖：切换 / 切 null / 切空 items / 连续切换），上下文在切会话 / 新建会话后可稳定跨轮次保留。
   - ✅ 最小 `/copilot` 手测证明带 `?projectId=...&skillId=...` 进入后模型会主动调 `search_skills` / `read_skill_doc`，debug log 的 `chat.context-injected` 与 `tool.invoke` 验证详见 [`copilot-phase3a-manual-test.md`](./copilot-phase3a-manual-test.md)。
5. **Phase 3B — 辅助创建工作流 (Creation Flow)**：
   - `[收集] → [模板建议] → [安装] → [推送] → [发布]` 的完整状态流转后置。
   - `generateSkillTemplate` / `writeToWorkspace` 等写入型工具，待 Phase 3A 稳定后再推进（仍受 `requiresConfirm` 门禁）。

## Phase 4: 体验优化与边界扩展 (Polish) 🟡 待启动

1. 上下文注入：从现有的 `Projects` 或 `Workspace` 页面，点击某个元素直接带着上下文进入 `/copilot`（带 `projectId` / `skillId` 实体引用）。
  - **🟢 2026-06-30 验收结论 + 1c 入口清理**：该能力不是"未实现"，而是"已部分落地但未通过验收"。
  - **1c 落地（2026-06-30）**：删 [`packages/client-ui/src/pages/copilot/index.tsx:6`](../../packages/client-ui/src/pages/copilot/index.tsx) `useSearchParams` import + [`index.tsx:53-73`](../../packages/client-ui/src/pages/copilot/index.tsx) URL effect 整段（destructure / `setSearchParams` clear）。当前 `/copilot` 已不再消费 URL 上的 `?projectId&skillId`；`activeSource` 默认空，写入路径归零。
  - UI 入口按钮（Projects / Workspace Overview / Artifacts 共 5 处）此前已移除；`utils/copilot-url.ts` 保留作 Phase 4 入口设计复用。
  - 重启入口的推荐主轴（不再回到 URL effect）：
    - B · 路由上下文反推（Projects / Workspace 页 navigate 前 `setActiveSource(...)`）
    - C · 持久化到会话级 metadata（按 `activeId` 恢复，刷新/换设备可恢复）
  - **已修复项**：`features/ai/chat/router.ts` 已透传 `context`；`buildContextHint` 已改用 `source="client-context"`，并移除错误的 `listInstalledSkills(project=...)` 语义；配套 route / service 单测已补。
  - **drift 修正（2026-06-30）**：原 "当前阻塞项" 与 "下一轮验收顺序" 两段过时。两项早期阻塞（`activeSource` 生命周期 + 历史 action/clarification 卡片重建）已在 Phase 3A 独立验收中修复——`setActiveId` 不再清空 `activeSource`（4 个 store 单测）、`projectMessagesToItems` 从 assistant 文本重建 ActionCard / clarification 卡片（6 个 store 单测），最小手测已落档 [`copilot-phase3a-manual-test.md`](./copilot-phase3a-manual-test.md)。重启入口按钮的待办归到本节上方"重启入口的推荐主轴 B / C"，不再视作 Phase 4 #1 阻塞。
2. 性能与流式输出：优化大模型响应速度，支持 text stream 中断/重试（指数退避）。
   - 背景（2026-06-29 定位）：询问"现在有多少个 skill"时，旧版 `features/ai/chat/service.ts` 固定 15s timeout 会在模型首包 / tool call 产出前先触发，前端收到"AI 请求超时"；但 debug log 显示 `snapshot.build` 仅约 15-19ms、`listInstalledSkills` 仅约 8ms，真实瓶颈在模型侧首包/工具决策延迟，而不是工具执行慢。
   - 原"下一步修复方向"：把"首包超时""工具调用等待""流中断重试"拆开处理；增更细粒度日志（request start / first tool call / first text chunk）。
   - **2-a ✅ 已落地（2026-07-02）——首包超时 + 用户可见报错（server-only）**：
     - 拆为两段超时：`STREAM_FIRST_CHUNK_TIMEOUT_MS = 120_000`（覆盖模型思考 + 工具决策 + 工具执行）/ `STREAM_IDLE_CHUNK_TIMEOUT_MS = 60_000`（已开流后 chunk 间隔）。常量定义见 [`stream-timeout.ts:21-25`](../../packages/server/src/features/ai/chat/stream-timeout.ts#L21-L25)。
     - 抽成 `iterateStreamChunksWithTimeout(source, opts)` 纯异步生成器；超时分 phase 抛 `StreamChunkTimeoutError(phase, timeoutMs)`，调用方按 phase 区分文案并把超时文本作为最后一个 chunk 推给前端。
     - 调用点 [`service.ts:189-274`](../../packages/server/src/features/ai/chat/service.ts#L189-L274)：超时也按"部分成功"处理——把 user + assistant（含超时文案）写盘，下一次打开仍能看到上下文。
     - 主链路埋点：`chat.first-chunk`（首包耗时）/ `chat.stream-timeout`（phase / waitedMs / timeoutMs / chunksBeforeTimeout）/ `chat.done` / `chat.error`。
     - 验收：server 全量 240/240（`stream-timeout.test.ts` 8 个 case + `service.test.ts` 既有覆盖）；`pnpm -C packages/server exec tsc -b --noEmit` 0 错。
     - **本轮**仅 server 端，**不**包含客户端自动重连 / 服务端断点续传。
   - **2-b 🟡 待启动（按业务诉求）——流中断重连 + 服务端断点续传**：
     - 客户端：流中途断开后能基于 `chatId` + 已接收 content 长度自动重连（指数退避，避免雪崩）。
     - 服务端：按 `conversationId + 已发送字节偏移` 续传（增量保存 chunks）；需要跨 server/client 的持久化改造。
     - 触发条件：业务/产品反馈 stream 中断对用户体感影响显著、或需在弱网/切换网络场景保证连续性。
3. ActionCard 二级确认细化：把"默认 discard"改为可对每个 conflict 单独选择 `push` / `discard` / `abort`。
4. ToolRegistry 扩写：L2 现有 6 个只读工具已覆盖基础探查；后续按需新增更高阶的规划类工具（如 `getInstallPlan`），不再重复补 `search_skills` 一类已落地能力。
5. ActionType 协议版本化：当前 `payload` 字段为 `Record<string, unknown>`，建议引入 zod schema + `version` 字段。
6. 批量执行口径：批量执行同样不是自动驾驶；必须由用户显式发起（例如“请批量执行”），执行前给出清单与二次确认；默认策略为“失败即停”并汇总失败原因。
7. **Copilot 概念边界（workspace vs project）** 🟡 部分落地（2026-06-30）：
   - **2026-06-30 观察**：在 `/copilot` 多轮对话中，模型把 workspace 当成项目、把 project 当成 workspace 的子模块（来源：handoff 阶段用户反馈）。
   - **正确拓扑**（design.md §1-2）：
     - Workspace = 每台机器 1 个的中心仓库 / 真源（`workspace.dir`）；下含 `packages/<id>/`（dev）+ `storage/<id>/<id>@v.tgz`（artifact）。
     - Project = 下游消费者（任意数量），下含 `.trae/skills/<id>/`（installed）+ `beehive-manifest.(yaml|yml|json)`。
     - 数据流：workspace → project（install/upgrade），project → workspace（push）。两者平级，workspace 不是 project 的父级，project 也不是 workspace 的子模块。
   - **方案 A ✅ 已落地（2026-06-30）**：`features/ai/chat/service.ts:buildTopologySegment()` 注入 system prompt 顶部（Workspace/Project 定义 + 数据流 + 严禁错误类比 + 工具读侧映射）；7 个单测。验证：server 240/240、tsc 0 错。
   - **方案 C 🟡 未启动**：`buildWorkspaceSnapshot` 填 `projects` 字段（按 privacy 约束只暴露 projectId 哈希，不暴露 absDir）；需先决定 projects 来源（向上扫 `beehive-manifest`？或全局配置？）。
   - **方案 B/D**：迭代后做（`listInstalledSkills` 重命名 / 拆出新工具；tools 统一加 scope 标签）。

## 实施日志

- 2026-06-17：完成设计沉淀（`agent-copilot-design.md` / `agent-copilot-plan.md`），路由名定为 `/workflow`
- 2026-06-18：v1 首版交付
  - Phase 1 全部完成
  - Phase 2 全部完成
  - 路由名从 `/workflow` 收敛为 `/copilot`
  - 6 种 actionType 全部接通：execute_push / execute_uninstall / execute_publish / execute_install / execute_upgrade / request_clarification（Phase 3 启用）
  - 会话持久化落地（unstorage fs 到 `<server>/public/conversations/`）
  - 实施偏差：Markdown 渲染改用 `XMarkdown`（不引入 `react-markdown` + `react-syntax-highlighter`）
  - 实施偏差：Action 块改为内嵌 ` ``` json action ` 而非流末尾追加 `event: block`

## 13. 设计骨架对齐（2026-06-22，文档补强）

> 本节为**文档补强**，未涉及代码改动。
> 详细五层定义与阶段划分见 [agent-copilot-design.md §13](../design/agent-copilot-design.md)。

**核心结论**：
- **三大设计目标**追加到 [agent-copilot-design.md §1.3](../design/agent-copilot-design.md)：健壮性 / 可扩展性 / 可学习性（作为 §1.2 核心原则的**补充**而非替代）
- **可评测性不作为独立目标**——是能力建设的自然结果
- **五层 Capability Stack** 追加到 [agent-copilot-design.md §13](../design/agent-copilot-design.md)：L1+L2 现在做 / L4+L5 中期触发 / L3 远期触发
- **优先级调整**：
  - L4（RAG）：从"永不主动做"上调到"中期触发"
  - L3（Skill-as-Agent）：从"中期"大幅后置到"远期"

**v1.x 增量范围（按 §13.2 阶段划分的"现在做"子集，2026-06-29 全部收口）**：
- L1：workspace snapshot 进 system message（已完成）
- L2：6 个只读工具已落地（维护视图优先，零散工具已补齐）；`getGlobalMaintenanceSummary.summary.skillsTotal` 统计口径已修正（对齐 `summary.skills.length` 真实总数）
- L4 完整：render 层 + chat 主链路 keywords 注入已全部接通（`features/ai/chat/service.ts` `extractKeywordsFromMessage(request.message)` → `renderWorkspaceSnapshot({ maxTotalChars, keywords })`）
- 配套：服务端 debug logger + AI/snapshot/tools 主链路 debugLog/timing 埋点 + snapshot.build sha256 8 路并发（O(N) → O(N/8)）

**Phase 4 状态调整**：
- 原计划 Phase 4 是"未开始 / 待 Phase 3 启动后并行"
- 2026-06-22 拆分：v1.x 增量子集（L1+L2+L4 雏形）**先行启动**，不等 Phase 3
- Phase 4 其余条目（流式重试 / ActionCard 细化 / ActionType 协议版本化）保持原节奏

**风险点**：
- 设计骨架是"蓝图"不是"实施计划"：每层都有触发条件，未达触发条件前不应实施
- 避免重蹈 v1 实施偏差：参考 §10.3 实施偏差表，新增功能时应记录"原设计 vs 实际实现 vs 原因"
- 本节仅文档变更：未涉及代码；下次开发前需重新 review 五层是否仍然合理

## 变更记录

- 2026-06-25：对齐当前 server/chat 协议与 ToolRegistry 的真实落地状态（`text/plain` chat + conversations store + `listInstalledSkills`）。
- 2026-06-25：补充 scope 与批量执行口径：默认全局；projectIdContext 仅作上下文提示（非强过滤）；批量执行需用户显式触发且默认失败即停。
- 2026-06-25：补充 L2 落地顺序：维护视图（汇总型只读工具）优先于零散工具补齐，避免下一步目标被误解为"堆工具"。
- 2026-06-25：**L2 P0 落地**——`getGlobalMaintenanceSummary` 工具已交付（contracts 类型 + server service + tools 注册 + 5 个单测；`packages/server` 全量 127/127、tsc 0 错）。零散只读工具（`list_workspace_skills` / `read_skill_doc` / `get_skill_versions` / `search_skills`）作为 L2 后续补齐。
- 2026-06-25：**L2 其余落地**——`read_skill_doc` + `get_skill_versions` 工具已交付（contracts 类型 + 两个 server service + tools 注册 + 9 个单测；`packages/server` 全量 145/145、tsc 0 错）。剩余零散工具（`list_workspace_skills` / `search_skills`）按需补齐。
- 2026-06-25：**L2 余下落地（L2 工具集完整）**——`list_workspace_skills` + `search_skills` 工具已交付（contracts 类型 + 两个 server service + tools 注册 + 15 个单测；`packages/server` 全量 160/160、tsc 0 错）。**ToolRegistry 现共 6 个工具**：`listInstalledSkills` / `getGlobalMaintenanceSummary` / `read_skill_doc` / `get_skill_versions` / `list_workspace_skills` / `search_skills`。
- 2026-06-25：**L4 雏形部分落地**——snapshot render 层已支持 limit / 分页 / 关键字优先级 / 总字符硬上限。`renderWorkspaceSnapshot` 增 `RenderSnapshotOptions`（`maxSkills=20` / `maxArtifacts=50` / `maxTotalChars=8000` / `keywords`）；新增 `prioritizeAndCap`（关键字得分排序 + cap）+ `clampByTotalChars`（超限截断 + tail marker）；Truncated summary 让 AI 知道裁了多少并主动调用 `list_workspace_skills` / `search_skills` / `getGlobalMaintenanceSummary` 拿全量。`features/ai/chat/service.ts` 当前仅接入 `maxTotalChars: 6000`（给对话历史留更多 context），chat 主链路的 keywords 注入仍待补。`packages/server` 全量 167/167、tsc 0 错；snapshot.test.ts 扩展 7 个 case。
- 2026-06-25：**联合验收补充**——确认 `backend-dev-plan.md` 与 `agent-handoff-prompt.md` 需同步收口；代码侧确认 `getGlobalMaintenanceSummary.summary.skillsTotal` 统计口径待修、L4 keywords 尚未接入真实 chat 主链路。
- 2026-06-29：**L4 完整收口 + 维护统计口径修正**——
  - `features/ai/chat/service.ts` 引入 `extractKeywordsFromMessage(request.message)` 纯函数（lowercase / dedupe / 长度 ≥2 ≤50 / 上限 8 个），把 keywords 透传给 `renderWorkspaceSnapshot({ maxTotalChars: 6000, keywords })`，chat 主链路真正能用关键字优先级排序；`features/ai/chat/service.test.ts` 7 个 case 全覆盖。
  - `maintenance-summary-service.ts` `skillsTotal` 改用 `summary.skills.length`（真实总数），与 `needsPush + workspaceChanged + synced + unknown` 分解结果一致；`maintenance-summary-service.test.ts` 2 个 case 验证（1 drift + 1 synced → skillsTotal=2；maxSkillsPerProject cap 时 sum == skillsTotal）。
- 2026-06-29：**配套新增 debug logger + 主链路埋点 + snapshot 并发化**——
  - `packages/server/src/shared/log/debug-logger.ts`（zero new deps）：`debugLog` / `timeAsync` / `timeSync` / `isDebugLogEnabled`；落盘 `<server 包根>/public/logs/debug-<date>.log`（基于 `import.meta.url` 解析，**与 process.cwd 解耦**）；敏感字段双层脱敏（`SENSITIVE_KEYS` 大小写不敏感 + `SENSITIVE_VALUE_RE` 命中 `sk-…` / `Bearer …`）；category sanitize 防路径穿越；`DEBUG_LOG=true` 强开，`NODE_ENV=test` / `CI=true` 默认关；写盘 best-effort 不抛错；13 个 test case 全覆盖。
  - AI / snapshot / tools 主链路埋点：`features/ai/chat/service.ts`（`chat.start` / `chat.config-load` / `chat.workspace-config-load` / `chat.history-load` / `chat.agent-create` / `chat.preflight-done` / `chat.first-chunk` / `chat.stream-timeout` / `chat.done` / `chat.error`）；`snapshot.ts`（`snapshot.build` timeAsync / `snapshot.render` timeSync / `snapshot.artifacts` debugLog）；`tools.ts` 6 个工具全部 `timedExecute` 包装（`timeAsync("tool.<name>")` + `tool.invoke` / `tool.ok` / `tool.error` + 入参形状摘要）；`maintenance-summary-service.ts` / `list-workspace-skills-service.ts` `svc.*` timeAsync 包装。
  - `snapshot.ts` sha256 并发化：`mapWithConcurrencyLimit(pending, SHA256_CONCURRENCY=8, ...)`，N 次串行 → N/8 路并发，`cap = min(limit, items.length)` 避免空转；真实运行日志：17 个 artifact → `snapshot.build durMs=23`。
  - `packages/server` 全量 188/188、tsc 0 错。
- 2026-06-30：**L4 P1 模型测试端点切换 + Ask Copilot 入口暂停**——
  - 模型测试端点：删 `POST /api/ai/config/test`（`ai-config-service.testAIConfig` + `ai-config-router.handleTest`）；新建 `POST /api/ai/model-validate`（`ai-model-validate-router.ts` + `ai-model-validate-service.ts`），**只读 server-side 当前生效 AIConfig**；已注册到 `app.ts`；contracts `AITestConfigRequest/Response` 改名 `AIModelValidateRequest/Response`；前端 `api.testAIConfig(form)` → `api.validateAIModel()`（无 body）；app.test.ts 删 2 条 /test 用例、新增 2 条 /model-validate 用例。
  - **Ask Copilot 入口暂停**（用户决定）：删 5 处按钮（Projects Table/Card、Workspace Overview Table/Card、Workspace Artifacts Table）；`utils/copilot-url.ts` 标注"暂未启用"；**底层 `features/ai/chat/service.ts:buildContextHint` + `ChatRequest.context` + `useChatService` context 字段 + 7 条 buildContextHint 单测全部保留**。当前 `/copilot` 页面内部仍会在进入时读取一次 `?projectId&skillId` 写入 `activeSource` 后清掉 URL。实测发现：UI 看似在传 `projectId/skillId`，但模型回答时未基于对应 project/skill 内容（仅靠 `<context>` 提示远远不够，模型没主动调 `read_skill_doc` / `listInstalledSkills`）。下一轮如要重启，建议改走 copilotStore `activeSource` + 工具强制检索，并先修 route 透传与 hint 语义。
  - `packages/server` 全量 219/219、tsc 0 错；contracts / client-ui 编译通过。
- 2026-06-30：**Phase 3 重定义为“读优先工作流”**——先做查询/问答/澄清/推荐受控操作（Phase 3A），写入型 workflow（模板生成 / writeToWorkspace）后置到 Phase 3B；继续坚持“Copilot 不自动驾驶，真实执行走 prepare → confirm → apply”。
- 2026-06-30：**验收同步**——Phase 3A 改写为“已部分落地，待修复验收阻塞项”：`request_clarification` UI、`ActionCard` 桥接、`activeSource` 基础状态已存在，但 `/api/ai/chat/:conversationId` 未透传 `context`、`buildContextHint` 仍引用不存在的 project 过滤能力、clarification 尚未结构化回传；因此不能标记为已完成。
- 2026-06-30：**验收复核同步**——已补上 `features/ai/chat/router.ts` `context` 透传、`buildContextHint` 工具语义修正、`clarification_reply` 结构化回传及对应单测；当前剩余阻塞项改为 `activeSource` 在 `setActiveId()` 时被清空、以及历史 `ActionCard` / clarification 卡片不会从会话消息重建。下一位模型应先修这两项，再补最小 `/copilot` 手测。
- 2026-06-30：**Phase 3A 代码层全部收口 + 测试侧加固**——
  - `copilotStore.ts` `setActiveId` 不再触碰 `activeSource`（修复了切换会话时上下文被清空的问题）；`projectMessagesToItems` 已能从 assistant 文本中的 ```json action``` 块重建 ActionCard / clarification 卡片（含 requiresConfirm / options / 重复 id 去重 / malformed 容错 / system 角色过滤）。配套新增 `packages/client-ui/src/stores/copilotStore.test.ts`（10 个 case：4 个 setActiveId + 6 个 projectMessagesToItems）。
  - `use-action-handler.test.ts` 补 2 个 case（`buildClarificationReply` payload 未知字段透传 + options 重复 value 不去重），现共 9 个 case 全绿。
  - server 侧新增 `packages/server/test/global-conversations-cleanup.ts` + `vitest.config.ts` 注册 `globalSetup`：vitest 启动前记录 baseline `.json` 列表，结束 teardown 只删"测后新增"的临时文件，保留测试前已存在的真实会话（用户真实会话不再被测试误删）。
  - server vitest 12 个文件 145/145 通过；client-ui vitest 2 个文件 19/19 通过；`pnpm -C packages/server build` 与 `pnpm -C packages/client-ui exec tsc -b --noEmit` 0 错。
  - 默认下一步改为"补最小 `/copilot` 手测文档"，见 handoff §下一步默认目标。
- 2026-06-30：登记"Copilot 概念边界（workspace vs project）"观察 —— 模型把 workspace 当项目、把 project 当子模块。已加 Phase 4 第 7 条，标记本轮不动；待 Phase 3A 最小手测收口后单独立 Phase 修。建议从 system prompt 加拓扑定义（A，零代码风险）入手。
- 2026-06-30：**Phase 3A 用户手测通过** —— 3 个 Test Case（澄清 → ActionCard → confirm/apply、带 `?projectId&skillId` 进入后的检索行为、历史会话刷新后 ActionCard 重建）均无问题。Phase 3A 代码 + 手测全部收口；下一步默认目标改为"独立验收复核"，由独立验收智能体按 `acceptance-review-prompt.md` 跑一次。
- 2026-06-30：登记"ActionCard 执行后锁定"需求 —— 用户提出"执行完后按钮不应再次可点"。已加 Phase 4 待办项；**顺序约束**：必须等 Phase 3A 独立验收通过后再启动（避免验收 scope 与新功能耦合）。实现口径已写入 handoff（copilotStore.executedActionIds + ActionCard.executed 视觉态 + projectMessagesToItems 不参与）。
- 2026-06-30：**Phase 3A 通过独立验收复核** —— 由独立验收智能体按 `acceptance-review-prompt.md` 跑一次完整验收（server 233/233、client-ui 19/19、tsc/build 0 错；§2 严重缺陷清单零命中）。Phase 3 / §Phase 3A 4 个子项全部由 🟡 改 ✅；最小手测记录沉淀到 [`copilot-phase3a-manual-test.md`](./copilot-phase3a-manual-test.md)（3 个 Test Case + 12 项正向证据）。下一步默认目标改为"补手测档收口（copilotStore 已落）+ useActionHandler hook 层 RTL 覆盖 + Ask Copilot 入口重启时 URL→store 链路梳理"，详见 handoff §下一步默认目标。
- 2026-06-30：**1c URL→store 链路梳理 + 入口侧 URL effect 清理** —— `packages/client-ui/src/pages/copilot/index.tsx` 删除 `useSearchParams` import + URL effect 整段（22 行）；`activeSource` 写入路径归零；store schema、`use-chat-service.ts` context 拼装、`ChatRequest.context` 服务端链路、`utils/copilot-url.ts` 工具均保留。验收：client-ui vitest 19/19 (2 files) + `pnpm -C packages/client-ui exec tsc -b --noEmit` 0 错。Phase 4 §1 入口重启代码 diff 缩小；重启时建议主轴 B（路由上下文反推）或 主轴 C（持久化会话元数据），URL effect 不再回来。下一位接手者跳过 URL 解析相关 context 推理，直接看 `copilotStore.activeSource` 即可。
- 2026-06-30：**§Phase 4 #7 方案 A 落地 + 删 dead code + 文档收口** —— `features/ai/chat/service.ts:buildTopologySegment()` 注入 system prompt 顶部（Workspace/Project 定义 + 数据流 + 严禁错误类比 + 工具读侧映射），7 个单测；`inferActionTypeFromLabel` dead code 删除（action-types.ts 22→12 行）；§13.2 阶段划分补全 + §10.3 实施偏差表追加 11 行偏差 + `use-chat-service.test.ts` 引用澄清 + 三份计划口径对齐。验收：server 240/240（+7）、client-ui 19/19、tsc/build 0 错。下一位接手者从 handoff §第 1 层与 §下一步默认目标直接读，避免再读这三轮的历史过程。
- 2026-07-02：**§Phase 4 #2-a 落地（首包超时 + 用户可见报错）** —— `stream-timeout.ts` 拆两段超时常量（first-chunk 120s / idle 60s）+ `iterateStreamChunksWithTimeout` 纯异步生成器 + `StreamChunkTimeoutError(phase, timeoutMs)`；`service.ts` 按 phase 区分文案 + 超时文本作为最后 chunk + 部分成功落盘；`chat.first-chunk` / `chat.stream-timeout` 主链路埋点。验收：server 全量 240/240（`stream-timeout.test.ts` 8 个 case）+ tsc 0 错。`#2-b 流中断重连 + 服务端断点续传`按业务诉求保留待启动，handoff §下一步默认目标同步更新。
