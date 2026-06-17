# 工作交接文档

> 项目：`@beehive-insight/skills` Monorepo
> 目标：给下一个智能体提供**低 token、可直接开工**的交接入口

---

## 第 1 层：开始任务 Prompt

- 工作目录：`e:\alphabetabc-fe\beehive-insight\beehive-skill-manager`
- 阶段：MVP 已完成；当前进入 Copilot v1.x 增量
- 默认目标：**§Phase 4 #7 方案 A 已落地（2026-06-30）**；本轮默认 = 按业务诉求从 §下一步默认目标 中择一推进

本轮范围（如用户未指定，从 §第 2 层 §下一步默认目标 3 档中按需择一）

暂不做：
- `generateSkillTemplate` / `writeToWorkspace`（Phase 3B，远期）
- 自动写代码 / 自动落盘 / 自动批量执行

### 硬性约束（口诀 5 行）

1. Drift 不静默覆盖 / 卸载不删 unmanaged
2. 敏感配置无默认值 / Core = 唯一事实源
3. Copilot 不自动驾驶（action 必须 prepare→confirm→apply）
4. 路径穿越防护（tar entry）/ 批量执行失败即停
5. 新增 npm 依赖立刻停 / 不静默改 design/plan

### 开工顺序

1. 先读本文件 §第 1 层与 §第 2 层
2. 再按需读：`agent-copilot-plan.md` / `frontend-dev-plan.md` / `backend-dev-plan.md` / `agent-copilot-design.md` 对应章节
3. 最后读任务直接相关代码，不要先大范围扫仓库

---

## 第 2 层：当前态索引

### 当前真实状态

- Copilot v1 已交付；`/copilot` 路由、会话持久化、ActionCard 基础链路可用
- v1.x L1/L2/L4 已完成：workspace snapshot、6 个只读工具、keywords 主链路注入
- AI 配置"测试模型"已落地：`POST /api/ai/model-validate` + 前端按钮 + apiKey 遮罩污染修复
- ✅ **Phase 3A 已通过独立验收（2026-06-30）**（context 透传 / client-context hint / clarification_reply / activeSource 稳定 / ActionCard 重建；server 233/233、client-ui 19/19）
- ✅ **§Phase 4 #7 方案 A 已落地（2026-06-30）**：`buildTopologySegment()` 注入 system prompt 顶部（Workspace/Project 拓扑 + 数据流 + 严禁错误类比 + 工具读侧映射）；server 240/240（+7）
- Ask Copilot 旧入口按钮（5 处）已全部移除；`/copilot` 不再消费 URL 上的 `?projectId&skillId`；`activeSource` 字段 / `setActiveSource` action 仍保留在 `stores/copilotStore.ts`（schema 中），`use-chat-service.ts:84-87` 仍从 `activeSource` 拼 `ChatRequest.context`；当前**仅"无外部调用方"**（URL effect 已删、入口按钮已删），并非"字段不存在"。重启入口（主轴 B 路由反推 / 主轴 C 持久化）**待业务诉求**——见 §下一步默认目标 §2

### 底层保留状态

- `chat/service.ts:322 buildTopologySegment()` / `chat/service.ts:348 buildContextHint()`
- `ChatRequest.context`（`packages/contracts`）
- `useChatService` 拼 context 字段（`pages/copilot/hooks/use-chat-service.ts:84-87`）
- `copilotStore.activeSource` + `setActiveSource` action
- `utils/copilot-url.ts`（0 调用方，保留作 Phase 4 入口设计复用）

### 下一步默认目标

1. **概念边界扩展**（方案 A 已落，待业务诉求决定是否续推）
   - 方案 C 🟡：`buildWorkspaceSnapshot` 填 `projects` 字段（按 privacy 约束只暴露 projectId 哈希）；需先决 projects 来源（向上扫 `beehive-manifest`？或全局配置？）

2. **Phase 4 待办**（按价值/用户诉求顺序）
   - ✅ **§Phase 4 #2-a 已落地（2026-07-02）**：首包 / idle 分段超时（`STREAM_FIRST_CHUNK_TIMEOUT_MS=120_000` / `STREAM_IDLE_CHUNK_TIMEOUT_MS=60_000`）+ 用户可见报错（按 phase 区分文案：first-chunk 报"等待首包 / 工具决策超时"、idle-chunk 报"流式响应中断"）+ 超时也按"部分成功"落盘（user + assistant 含超时文案）；`stream-timeout.ts` 8 个单测 + server 240/240。入口 `packages/server/src/features/ai/chat/{stream-timeout.ts, service.ts:189-274}`；详见 [design §6.5](../design/agent-copilot-design.md)。**注**：本条只覆盖"超时错误的可见化"，**不是**流中断后客户端重连 / 服务端断点续传。
   - 🟡 **§Phase 4 #2-b 待启动（按业务诉求）——SSE 流中断/重试**：
     - 背景：debug log 频繁出现 `chat_stream-timeout` 首包 30s+ 高价值诉求；与 #2-a 不同，本条解决"流中途断开"后的恢复，不是"等待首字节"的超时。
     - 客户端：流中途断开后能基于 `chatId` + 已接收 content 长度自动重连（指数退避，避免雪崩）。
     - 服务端：按 `conversationId + 已发送字节偏移` 续传（增量保存 chunks）；跨 server/client 持久化改造。
     - 触发条件：业务/产品反馈 stream 中断对用户体感影响显著、或需在弱网 / 切换网络场景保证连续性。
   - ActionCard 二级确认细化（每个 conflict 独立 `push` / `discard` / `abort`）
   - ActionCard 执行后锁定（`copilotStore.executedActionIds: Set<string>` + `ActionCard.executed` 视觉态 + `projectMessagesToItems` 不参与；约 4 处代码 + 4 个单测）
   - Copilot 入口重启（**待业务诉求**；主轴 B 路由反推 ≈ 4 处代码；主轴 C 持久化 ≈ 跨 server/client 改造）

3. **按需触发**（业务/产品决定后启动）
   - `read-skill-doc-service` / `get-skill-versions-service` / `search-skills-service` 内部 `svc.*` 埋点补齐
   - ActionType 协议版本化（`payload` 引入 schema + `version`）
   - 批量执行口径补齐：必须用户显式发起，默认失败即停

### 任务入口

- Copilot 前端：`packages/client-ui/src/pages/copilot/*` + `stores/copilotStore.ts`
- 澄清 / Action 协议：`pages/copilot/utils/{action-types,action-handlers}.ts` + `hooks/use-action-handler.tsx` + `hooks/use-action-handler.test.ts`
- 上下文注入：`pages/copilot/index.tsx` + `hooks/use-chat-service.ts`（从 `copilotStore.activeSource` 拼 `ChatRequest.context`）
- server AI chat：`packages/server/src/features/ai/chat/{router,service,snapshot,tools,stream-timeout,provider}.ts` + 同名 `.test.ts`（其中 `stream-timeout.test.ts` 覆盖分段超时 8 个 case；`extractChatContext` 在 `router.ts`，`buildContextHint` / `buildTopologySegment` 在 `service.ts`）
- server AI 配置 / 模型测试：`packages/server/src/features/ai/{config,model-validate}/{router,service}.ts`（model-validate 是新端点 `POST /api/ai/model-validate`，只读 server-side）
- server AI 会话持久化：`packages/server/src/features/ai/conversations/{store,router}.ts` + `store.test.ts`
- 项目写操作：`packages/server/src/features/projects/*`
- 工具 service（5 个只读工具，L2 已补齐；`listInstalledSkills` 内置在 `tools.ts`）：`packages/server/src/features/ai/tools/{maintenance-summary,read-skill-doc,get-skill-versions,list-workspace-skills,search-skills}-service.ts` + 同名 `.test.ts`

### 文档入口

- 计划：`.trae/documents/plans/{agent-copilot-plan,frontend-dev-plan,backend-dev-plan}.md`
- 设计：`.trae/documents/design/{design,agent-copilot-design}.md`
- 验收：`.trae/documents/plans/acceptance-review-prompt.md`
- 手测：`.trae/documents/plans/copilot-phase3a-manual-test.md`

### 验证原则

- 只跑与本任务直接相关的测试 / 编译 / 最小人工验证
- 改 UI：至少手测 `澄清 → 生成 ActionCard → 用户确认执行`
- 改 AI 链路：优先验证 `features/ai/chat/{router,service,snapshot,tools,stream-timeout}.ts`、相关 tool/service 单测与 `client-ui` 编译
- 当前 baseline：server 16 文件 240/240；client-ui 2 文件 19/19；`tsc -b --noEmit` 0 错；`pnpm -C packages/server build` 0 错
- conversations 兜底：`packages/server/vitest.config.ts` 已注册 `globalSetup: ["./test/global-conversations-cleanup.ts"]`，teardown 只删"测后新增"的临时文件

### 使用原则

- 本文件只保留"下一位智能体立刻开工所需"的最小信息
- 已完成能力写回 plan / design；不要在本文件堆历史过程
- 若默认目标已完成，请从这里移除，不继续累积

### 变更记录

> 简版 audit trail；完整过程见各 plan / design §变更记录。

- 2026-06-30：**§Phase 4 #7 方案 A 落地**（`buildTopologySegment` + 7 个单测；server 240/240）
- 2026-07-02：**§Phase 4 #2-a 落地**（首包超时 + idle 超时 + 用户可见报错；server-only；`stream-timeout.ts` 8 个单测；server 240/240）。`§Phase 4 #2-b 流中断重连 + 服务端断点续传`按业务诉求保留待启动
- 2026-07-02：**handoff drift 收口 + #2-b 语义重置**——删除"#2-a 已覆盖 SSE 中断/重试"的歧义条目（首包/idle 超时 ≠ 流中断重连，是两个不同能力）；重写 §当前真实状态第 4 条（`activeSource` 字段仍存在，仅 0 调用方）；§底层保留状态 + §任务入口 server AI 路径对齐真实代码（`chat/` 子目录 + `model-validate/` + `conversations/` + 5 个 tools service）。baseline 数字复测：server 240/240（16 文件）、client-ui 19/19（2 文件）。
- 2026-07-02：**plan/design drift 收口**——按 `ai-chat-{router,service}.ts` → `chat/{router,service}.ts` / `ai-config-{router,service}.ts` → `config/{router,service}.ts` / `ai-conversations-*` → `conversations/*` / `ai-model-validate-*` → `model-validate/*` / `tools.ts` / `snapshot.ts` → `chat/tools.ts` / `chat/snapshot.ts` 的新目录结构，统一修正 8 份文档中 50+ 处路径引用（含 vitest 命令路径、链接锚点行号）；`server-architecture-design.md` 的 §迁移对照表（第 121-124 行）与 §3.3 模板注释（第 296 行）保留为迁移史 / 示例代码；类名 / 方法名（如 `AIConfigService.testAIConfig`）保留（仍真实存在）。零代码改动。
- 2026-06-30：**doc 收口**（§13.2 阶段划分补全 / §10.3 偏差表 +11 / `use-chat-service.test.ts` 引用澄清 / 三份计划对齐 / `inferActionTypeFromLabel` dead code 删除）
- 2026-06-30：**1c URL→store 链路清理**（`useSearchParams` + URL effect 整段删；`activeSource` 写入归零）
- 2026-06-30：**Phase 3A 通过独立验收**（server 233/233、client-ui 19/19；context 透传 / `clarification_reply` / `setActiveId` 不清空 source / ActionCard 重建 / 最小手测 3 TC + 12 正向证据）
- 2026-06-30：L4 完整收口 + 维护统计口径修正（`extractKeywordsFromMessage` + `skillsTotal = summary.skills.length`）
- 2026-06-30：debug logger + 主链路埋点 + snapshot sha256 8 路并发（zero new deps；17 artifact 23ms）
- 2026-06-30：L2 6 个只读工具完整落地（`listInstalledSkills` / `getGlobalMaintenanceSummary` / `read_skill_doc` / `get_skill_versions` / `list_workspace_skills` / `search_skills`）
- 2026-06-30：AI 模型测试端点切换（`/api/ai/config/test` → `/api/ai/model-validate`，只读 server-side）
- 2026-06-30：Phase 3 重定义为"读优先工作流"；Ask Copilot 入口暂停
- 2026-06-29：v1.x L1 事实层 + L4 雏形落地
- 2026-06-18：v1 首版交付（6 种 actionType 全部接通 + 会话持久化）
