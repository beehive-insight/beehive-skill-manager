# Client UI 开发执行计划（packages/client-ui）

> 本文档是管理端前端的唯一执行计划。整体设计原则/边界以 [design.md](../design/design.md) 为准；后端/CLI/Core 里程碑以 [backend-dev-plan.md](./backend-dev-plan.md) 为准；前端设计细节以 [client-ui-design.md](../frontend/client-ui-design.md) 为准。

## 1. Summary

- 目标：交付本地 Web 管理端（Projects + Workspace + Workflow 三个一级视角），以"可见性 + 降低误操作"为核心价值。
- 架构：Client UI（Vite/React）→ Local Server（HTTP）→ Core（唯一事实源）→ 文件系统（workspace/project）。
- 核心约束：
  - 所有写操作必须复用 Core/Server，不在 UI 内复制业务规则。
  - drift 不允许静默覆盖：UI 写操作走 prepare → confirm → apply。

## 2. 依赖文档与范围切分

- 全局设计与约束：见 [design.md](../design/design.md)
- 阶段里程碑与当前进度：见 [backend-dev-plan.md](./backend-dev-plan.md)（阶段 13 / 13.1）
- 前端设计细节（IA/路由/状态治理/组件规则）：见 [client-ui-design.md](../frontend/client-ui-design.md)

## 3. 前端包与工程约定

- 代码包：`packages/client-ui`
- 技术栈：React + TailwindCSS + Less + antd；router=react-router；hooks=ahooks；state=zustand；icons=lucide-react
- 命名约定：`pages/components` 小写或 kebab-case；组件出口 `index.tsx`

## 4. UI 交付物（按功能验收）

> 本节只列"前端需要交付的能力"，不重复 backend/contracts 的详细 API 规格。

### 4.1 Projects 视角（Project 内 skills）

- Projects 列表
  - 添加/删除项目（UI 仅记忆项目列表，不是事实源）
  - Card/List 切换；空态/错误态统一
- Project 详情 Tabs
  - Skills：Table + rowSelection 批量；批量 uninstall；行级 push/uninstall
  - Operations：批量 prepare/apply（多 skillId）
  - 冲突确认：ConflictResolutionModal（展示 driftSummary；actions 受 allowedActions 门禁）
  - Config：展示 config entries（key/value/source）
  - Doctor：展示诊断输出（可复制）

### 4.2 Workspace 视角（真源与发布产物）

- Overview（workspace/packages 源目录）
  - skills 源目录列表（Card/List）
  - Publish（版本不可变校验失败时可操作报错）
  - Import 覆盖源目录（必须二次确认；导入前备份；失败自动回滚恢复）
  - Docs 入口：从某个 skill 的 View Doc 进入（docs 只读）
- Artifacts（workspace/storage 发布产物）
  - 版本化 tgz 列表（Card/List）
  - 删除某个版本 artifact（只影响 storage，不删除 packages）
- Docs（只读预览）
  - 支持大文件截断预览与显式 Load full
  - 返回行为：当前实现 Back 直接跳转到 overview

### 4.3 Agent Copilot 视角（对话式工作流编排，v1 已交付 2026-06-18）

- 详细设计与计划见：[agent-copilot-design.md](../design/agent-copilot-design.md) 与 [agent-copilot-plan.md](./agent-copilot-plan.md)。
- 前端职责：`/copilot` 路由（**注意：原 `/workflow` 已收敛为 `/copilot`**），Block-based UI（`Bubble.List` + `XMarkdown` + `ActionCard`），将 6 种 actionType（`execute_push` / `execute_uninstall` / `execute_publish` / `execute_install` / `execute_upgrade` / `request_clarification`，其中 `request_clarification` Phase 3 启用）对接已有的 Core 执行链路。
- 已落地：
  - Sider 历史会话列表（`Conversations`）+ Content 时间线（`Bubble.List`）+ `Sender` 输入
  - `<NotConfigured />` 友好引导页（AI 未配置时）
  - `<AiConfigModal />` 配置 Provider / BaseURL / ApiKey / Model，并提供“测试模型”按钮验证当前配置可用性
  - `use-action-handler` 实现 prepare → confirm → apply 链路（install/upgrade 复用 `ConflictResolutionModal`）
  - Zustand `useCopilotStore` 管理会话上下文
  - 服务端 AI 网关（SSE `/api/ai/chat` + ToolRegistry + 配置 dev/prod 分层）
  - 2026-06-18 跟进：按钮统一移到 Content Header、新建对话自动持久化、删除会话右侧同步刷新、timeline 视觉改进（角色标识 / 时间戳 / 气泡宽度 860px→720px）、15s 超时兜底、输入框提交后立即清空
- v1.x 增量范围（来自 [agent-copilot-design.md §13.2](../design/agent-copilot-design.md) "现在做"层）：
  - L1（服务端能力，少量前端配合）：workspace snapshot 进 system message，前端无需大改
  - L2（ToolRegistry 扩 3-5 个只读工具）：少量前端调整（新增工具的元数据/描述展示）
  - L4 雏形（性能补丁）：纯服务端 L1 注入 limit 保护，前端无需改
- Phase 3A（读优先工作流）当前状态：**✅ 已通过独立验收（2026-06-30）**。
  - ✅ 多轮澄清：结构化 `clarification_reply` 已落地（9 个 buildClarificationReply 单测，覆盖 payload 未知字段透传 + options 重复 value 不去重）
  - ✅ 查询到操作的桥接：保持现有 `ActionCard` → `prepare -> confirm -> apply` 链路
  - ✅ 历史 action/clarification 卡片可重建：`projectMessagesToItems` 从 assistant 文本提取 ```json action``` 块，6 个 store 单测覆盖（含 requiresConfirm / options / 重复 id 去重 / malformed 容错 / system 角色过滤 / timestamp 排序）
  - ✅ `activeSource` 生命周期：`setActiveId` 不再清空 `activeSource`，4 个 store 单测覆盖（切换 / 切 null / 切空 items / 连续切换），跨轮次上下文稳定保留
  - ✅ 最小 `/copilot` 手测文档已落档：[`copilot-phase3a-manual-test.md`](./copilot-phase3a-manual-test.md)（3 个 Test Case + 12 项正向证据）
  - ✅ 独立验收复核：server 233/233、client-ui 19/19、`pnpm -C packages/server build` 与 `pnpm -C packages/client-ui exec tsc -b --noEmit` 0 错；§2 严重缺陷清单零命中
- 待落地（Phase 3B 写优先工作流）：创建 workflow（`[收集] → [模板建议] → [安装] → [推送] → [发布]` 状态机）与更重的写入型工具协同
- 待落地（Phase 4 体验优化）：SSE 中断/重试、ActionCard 二级确认细化（每个 conflict 单独选择 push/discard/abort）、ActionCard 执行后锁定（`executedActionIds: Set<string>` + `executed` 视觉态，按钮永久禁用；`projectMessagesToItems` 重建的 action 不参与）
- ✅ 上下文注入（2026-06-30 通过独立验收）：5 处入口按钮（Projects / Workspace Overview / Artifacts）已删；Copilot Page 当前仍会在进入时读取一次 `?projectId&skillId` 写入 `activeSource`，随后清掉 URL；底层 `features/ai/chat/service.ts:buildContextHint` + `useChatService context` 字段 + `copilotStore.activeSource` 状态均保留。route 透传 + hint 语义修正 + `setActiveId` 不清空 `activeSource` + `projectMessagesToItems` 重建历史卡片均已落地（10 个 store 单测 + 9 个 action-handler 单测），最小 `/copilot` 手测记录已落到 [`copilot-phase3a-manual-test.md`](./copilot-phase3a-manual-test.md)。详见 [agent-copilot-plan.md §Phase 4.1](./agent-copilot-plan.md)。

## 5. 状态治理与可复用组件（强制）

详细规则见 [client-ui-design.md](../frontend/client-ui-design.md) 的"状态治理（loading / empty / error）"。

- 错误：`ApiErrorAlert` + `getErrorMessage`
- 空态：统一 `EmptyState`（替代 Table 默认 empty / 页面散落 Empty）
- JSON：`JsonViewer`
- 文档/文本：`TextViewer`（必要时截断保护）

## 6. UI 组件规则（强制）

详细规则见 [client-ui-design.md](../frontend/client-ui-design.md) 的"组件规则（仓库约束）"。

- Modal：使用 `destroyOnHidden`
- Alert：使用 `title`

## 7. Progress（截至 2026-06-01）

进度以 [backend-dev-plan.md](./backend-dev-plan.md) 为准；本节只补充"前端已落地"的写实摘要：

- ✅ 基础骨架：App Layout + Ant Design Menu 导航（Workspace/Projects）+ Project Tabs
- ✅ Projects：Add 项目（Modal）+ Remove 二次确认；Card/List 双模式；空态/错误态统一
- ✅ Skills：rowSelection 批量卸载；写操作 prepare/apply；冲突确认弹窗（driftSummary）
- ✅ Workspace：
  - Overview：Card 显示 dir + files 列表（最多 5 个 +N more）；View Files 按钮不再受 hasDoc 限制
  - Artifacts：删除操作使用 `useLatest` 保持最新依赖；Card/List 双模式
  - Docs（重写）：左侧文件树（Ant Design Tree）展示所有受管文件；默认自动选中 SKILL.md；右侧预览区展示文件内容；Card body 设置 `overflow: auto`
- ✅ 状态治理：ErrorBoundary、全局 message/notification、统一 EmptyState/ApiErrorAlert/JsonViewer
- ✅ 组件规范与 ahooks 最佳实践（2026-05-27）：
  - 统一 named export（`export { ComponentName }`，禁止 `export default`）
  - 新增 `AsyncContent` 组件封装 loading/error/empty/content 状态
  - 多状态使用 `useSetState`；回调使用 `useMemoizedFn`；需要最新依赖的回调使用 `useLatest`
  - 重复计算值（如 `trim()`）抽为常量
- ✅ 主题与视觉改进（2026-05-26）：
  - 全局暖灰黑底色 `#111318` + 面板/边框/文字对比度提升
  - Ant Design 主题 token（colorBgContainer/colorBgElevated/borderRadius）形成清晰层级
  - 侧栏使用 Ant Design Menu 组件，active 状态白色高亮
  - 侧栏标题醒目化、workspace/project 页眉区域亮度统一
- ✅ 未配置友好引导页（2026-06-01）：
  - AppLayout 启动时全局检查 workspace.dir 配置，缺失时展示 NotConfigured 友好引导页
  - 替代零散 400/500 错误，提升首次体验
- ✅ Workspace Docs 文件树增强（2026-06-01）：
  - 文件树以 skillId 为根节点展示（如 `skill-foo` > `SKILL.md` / `scripts/run.ts`）
  - 目录层级更清晰，切换 skillId 时自动重置选中状态
- ✅ 体验一致性优化（2026-06-01，共 7 项）：
  - Project 详情页 Header 与 Workspace/Projects 风格统一：Ant Design Layout Header + text-[30px] + tailwindStyle
  - Config/Doctor 面板从 antd Card 切换为统一 panel 样式（rounded-xl bg-app-panel border）
  - Workspace 子页面（Overview/Artifacts）移除双层 text-[30px] 标题，内容区改用 flex-1 自适应
  - Docs 预览区移除硬编码 h-[calc(100%-65px)]，改为 flex-1 自适应布局
  - Project 详情页 Content overflow: hidden → overflow: auto，修复 3 个子路由滚动
  - 全局 scrollbar 定制（6px 细条 + 暗色半透明滑块 + Firefox scrollbar-width: thin）
  - 文件：`project/index.tsx`、`project/config/index.tsx`、`project/doctor/index.tsx`、`workspace/overview/index.tsx`、`workspace/artifacts/index.tsx`、`workspace/docs/index.tsx`、`index.css`

## 8. 下一步（MVP 完成后增量优化，按优先级排列）

> **Phase 3A 已通过独立验收（2026-06-30）；下一轮默认首选 = 补手测档收口 + useActionHandler hook 层 RTL 覆盖 + Ask Copilot 入口重启时 URL→store 链路梳理**（详见 §8.2 与 handoff §下一步默认目标 §1a/§1b/§1c）；其余方向（Phase 4 / 性能 / 运维）按需选择。

### 8.1 v1.x 增量（已完成 2026-06-29；"现在做"子集 2026-06-22 决策）

- ✅ L1 事实层：workspace snapshot 进 system message（已完成；**服务端为主**，前端无需大改）
- ✅ L2 能力层：ToolRegistry 6 个只读工具已落地（`listInstalledSkills` / `getGlobalMaintenanceSummary` / `read_skill_doc` / `get_skill_versions` / `list_workspace_skills` / `search_skills`；**服务端为主**，前端按需调整工具描述展示）
- ✅ L4 完整：snapshot render 层 + chat 主链路 keywords 注入全部接通（`renderWorkspaceSnapshot({ maxTotalChars, keywords })` + `extractKeywordsFromMessage`；**纯服务端**，前端无需改）

### 8.2 Copilot Phase 3A（读优先工作流）✅ 已通过独立验收（2026-06-30）

> 最小 `/copilot` 手测文档已落档：[`copilot-phase3a-manual-test.md`](./copilot-phase3a-manual-test.md)（澄清 → ActionCard → confirm/apply、带上下文进入后的检索行为、历史 ActionCard 重建）；独立验收复核：server 233/233、client-ui 19/19、`pnpm -C packages/server build` 与 `pnpm -C packages/client-ui exec tsc -b --noEmit` 0 错；§2 严重缺陷清单零命中。其余方向（Phase 4 / 性能 / 运维）按需选择。

- ✅ 多轮澄清：结构化 `clarification_reply` 已落地；`use-action-handler.test.ts` 共 9 个 case 全绿
- ✅ 查询到操作的桥接：保持现有 `ActionCard` → `prepare -> confirm -> apply` 链路
- ✅ 历史 action/clarification 卡片可重建：`copilotStore.test.ts` 6 个 case 覆盖 `projectMessagesToItems`
- ✅ `activeSource` 生命周期：`copilotStore.test.ts` 4 个 case 覆盖 `setActiveId` 不清空 source
- ✅ server 侧 conversations 测试临时文件兜底：`packages/server/test/global-conversations-cleanup.ts` + `vitest.config.ts` 注册 `globalSetup`（vitest 启动前 baseline，结束 teardown 只删"测后新增"的临时文件）
- ✅ 最小 `/copilot` 手测文档（带 `?projectId=...&skillId=...` 进入后模型会主动调 `search_skills` / `read_skill_doc`，debug log 的 `chat.context-injected` 与 `tool.invoke` 验证）：见 [`copilot-phase3a-manual-test.md`](./copilot-phase3a-manual-test.md)

### 8.3 Copilot 体验增强（Phase 4）

- SSE 中断/重试
- ActionCard 二级确认细化（每个 conflict 单独选择 push/discard/abort）

### 8.4 性能与组件沉淀

- 按需 code-splitting（build 有 chunk size 提示）
- CodeBlock（复制）、loading skeleton、统一 Confirm 弹窗

### 8.5 Skills 运维增强

- 批量 push、force uninstall、批量 upgrade

### 8.6 已完成的"下一步"项

- ✅ Agent Copilot v1（2026-06-18）— `/copilot` 路由首版已落地
- ✅ Agent Copilot 跟进（2026-06-18 晚批次）— timeline 视觉 / 持久化 / 超时兜底
- ✅ Agent Copilot 设计骨架对齐（2026-06-22，文档补强）— L1-L5 Capability Stack
- ✅ v1.x L1（服务端）：workspace snapshot 注入 system message（2026-06-24）
- ✅ 体验一致性第一批（2026-06-01）— Project 详情页 Header 对齐、Workspace 子页面标题清理、全局 scrollbar 定制等 7 项
- ✅ Skills 列表增强（2026-06-16）— 名称模糊查询、drift sync 状态快速过滤

> 注：原 "### 8.1 Copilot 路由（2026-06-18 v1 交付）" 已整合到 §4.3 + §8.5，避免重复。

## 变更记录

- 2026-06-25：同步 v1.x L1 的已完成状态，并保持 L2/L4 作为后续增量方向。
- 2026-06-30：**v1.x L2/L4 收口 + §8 默认首选对齐**：把 §8.1 v1.x 增量（L2 / L4）从 🟡 标为 ✅，描述从"扩 3-5 个只读工具"修正为"6 个只读工具已落地"，§8 banner 从"v1.x 增量"切换为"Phase 3A 最小 /copilot 手测文档"；§8.6 增补 v1.x L2 / L4 已完成条目。
- 2026-06-30：**L4 P1 模型测试端点切换**：前端 `api.testAIConfig(form)` → `api.validateAIModel()`（无 body），`AiConfigModal.handleTest` 同步改造。**Ask Copilot 上下文注入入口暂停**（用户决定）：删 5 处按钮（Projects Table/Card、Workspace Overview Table/Card、Workspace Artifacts Table）；Copilot Page 不再提供这些入口按钮，但页面内部仍会在进入时读取一次 `?projectId&skillId` 写入 `activeSource` 后清掉 URL；`utils/copilot-url.ts` 标注"暂未启用"。client-ui `tsc -b --noEmit` 通过。
- 2026-06-30：更新后续路线：Phase 3 先做“读优先工作流”（澄清 + 查询结果桥接 + `activeSource` 上下文注入重启），写入型 workflow 后置。
- 2026-06-30：**验收同步**：前端文档口径改为“Phase 3A 已部分落地但未通过验收”。`request_clarification` UI、`ActionCard` 桥接、`activeSource` 基础状态已存在；但 clarification 仍未结构化回传，且上下文链路仍依赖后端 route 透传修复后再做真实闭环验证。
- 2026-06-30：**验收复核同步**：clarification 结构化回传与 route 透传已补齐，并新增 `use-action-handler.test.ts`。当前剩余问题改为 `activeSource` 生命周期不稳定、历史 `ActionCard` / clarification 卡片不会从会话消息重建、以及缺最小 `/copilot` 手测；这些项将交接给低 token 模型继续完成。
- 2026-06-30：**Phase 3A 代码层全部收口 + 测试侧加固**：
  - 新增 `packages/client-ui/src/stores/copilotStore.test.ts`（10 个 case：`setActiveId` 不清空 `activeSource` 4 个 + `projectMessagesToItems` 重建 action/clarification 卡片 6 个）
  - `use-action-handler.test.ts` 补 2 个 case（payload 未知字段透传 + options 重复 value 不去重），现共 9 个 case 全绿
  - server `packages/server/test/global-conversations-cleanup.ts` + `vitest.config.ts` 注册 `globalSetup`：vitest 启动前 baseline，结束 teardown 只删"测后新增"的会话文件，保留测试前已存在的真实 .json
  - 默认下一步改为"补最小 `/copilot` 手测文档"
- 2026-06-30：**Phase 3A 通过独立验收复核**：§Phase 3A 顶部口径由"代码层全部收口"改为"✅ 已通过独立验收（2026-06-30）"；§8.2 标题与"下一轮默认首选"由"最小手测文档"改为"补手测档收口 + useActionHandler hook 层 RTL 覆盖 + Ask Copilot 入口重启时 URL→store 链路梳理"；新增 [`copilot-phase3a-manual-test.md`](./copilot-phase3a-manual-test.md) 引用（3 个 Test Case + 12 项正向证据）；Phase 4 体验优化追加"ActionCard 执行后锁定"条目。
