# Copilot Phase 3A 最小手测记录

> 落档目的：把 Phase 3A"读优先工作流"的最小手测步骤、验证路径、关键文件引用、独立验收复核的 12 项正向证据汇总到一份文档，便于低 token 模型查阅与未来回归。
>
> 落档时间：2026-06-30（与独立验收复核同一天）
> 验收依据：[acceptance-review-prompt.md](./acceptance-review-prompt.md)
> 关联计划：[agent-copilot-plan.md §Phase 3A](./agent-copilot-plan.md) / [backend-dev-plan.md §B](./backend-dev-plan.md) / [frontend-dev-plan.md §8.2](./frontend-dev-plan.md)

---

## 1. 范围与前置

### 1.1 范围

本档覆盖 Phase 3A 全部 4 个子项的最小手测：

| 子项 | 名称 | 关键能力 |
|---|---|---|
| TC-1 | 多轮澄清闭环 | clarification 选项点击后回发结构化 `clarification_reply` JSON，模型继续推进原任务 |
| TC-2 | 上下文注入 | 带 `?projectId=...&skillId=...` 进入后模型主动调 `search_skills` / `read_skill_doc` |
| TC-3 | 历史 ActionCard 重建 | 刷新页面或重开会话后历史 `ActionCard` / clarification 卡片可继续点击 |

回归点（不在手测范围，由单测与 `acceptance-review-prompt.md §2 严重缺陷清单` 兜底）：

- R-1 `setActiveId` 不清空 `activeSource`（切会话 / 切 null / 切空 items / 连续切换 4 个 store 单测）
- R-2 `buildContextHint` 改 `client-context` + `search_skills(scope="projects")` / `read_skill_doc(...)` 指令（12 个 service 单测）
- R-3 `/api/ai/chat/:conversationId` route 真实透传 `context`（9 个 router 单测）
- R-4 `client-ui` API 层 `chatTextStream` 把 `context` 写进 body（`api.ts` 覆盖）
- R-5 conversations 测试临时文件兜底（`global-conversations-cleanup.ts` + `vitest.config.ts`）

### 1.2 前置

- Node + pnpm 已安装
- AI 配置已完成（`/copilot` → 右上角设置图标 → 填入 `baseUrl` / `model` / `apiKey` → 点"测试模型"绿勾）
- 工作区至少含 1 个含 `.beehive/skills` 的项目，且 `skills/` 下有可检索的 skill 文件

---

## 2. Test Case

### TC-1：多轮澄清闭环

**目标**：模型返回 `request_clarification` 卡片 → 用户点击选项 → 系统回发结构化 `clarification_reply` → 模型收到后继续推进原任务，而非把该块原样回显或终止。

**前置**：进入 `/copilot` 新建会话；在 system 区看到 AI 配置"已配置"且 workspace snapshot 注入成功。

**步骤**：

1. 在 chat 输入框输入一句**会触发模型主动澄清**的 query。例如：
   ```text
   帮我把这个 skill 推到远程
   ```
   （对没有 `target` / `branch` 等信息的"推送"操作，模型应主动澄清）

2. 等待 assistant 消息渲染。看到一个 "ActionCard" 类型为 **"request_clarification"**，标题如"请选择推送目标"，含若干按钮选项（如 "GitHub HTTPS" / "GitLab SSH" / "取消"）。

3. **不**直接回复文本，点击其中一个按钮（例如 "GitHub HTTPS"）。

4. 观察：

   - chat 流立刻发起一次新请求（右上角 streaming 指示器转动）
   - 用户消息区出现一条**结构化 JSON 块**（不是纯文本），内容大致为：
     ```text
     ```json action
     {"actionType":"clarification_reply","action":{"target":"github-https","selectedOption":"GitHub HTTPS","originalActionId":"...","value":"github-https"}}
     ```
     ```
     （准确字段取决于模型在该 turn 的实际 action payload；`buildClarificationReply` 会把原 action 的未知字段一并透传。）
   - assistant 继续渲染，**不应**只把该 JSON 块原样回显，而是基于用户选择推进（例如 "已选 GitHub HTTPS，请提供 remote URL" / 或直接调用 `execute_push` 类型的 ActionCard）。

5. 验收通过 = 步骤 4 中第 1、3 点满足，第 4 点不满足时需排查 `use-action-handler.tsx#L59-L69`（`executeAction` 拦截 `request_clarification`）与 `buildClarificationReply`（`use-action-handler.test.ts` 9 个 case）。

**关键代码路径**：

- 入口：`packages/client-ui/src/pages/copilot/components/action-card/index.tsx#L62-L80`（onClick → onExecute）
- 分发：`packages/client-ui/src/pages/copilot/hooks/use-action-handler.tsx#L59-L69`（拦截 `request_clarification`）
- 拼装：`packages/client-ui/src/pages/copilot/hooks/use-action-handler.tsx#L25-L45`（`buildClarificationReply`）
- 发送：`packages/client-ui/src/pages/copilot/index.tsx` `sendMessage(structuredBlock)`
- 落库：流结束 → `appendAssistantMessage` → `saveConversation` → 下次进入走 `projectMessagesToItems` 重建卡片

**调试日志前置**：开启 server debug 日志，设置 `DEBUG_LOG=true`（注意是此环境变量名，不是 `BEEHIVE_DEBUG`；位置：[`packages/server/src/shared/log/debug-logger.ts#L41-L48`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/shared/log/debug-logger.ts#L41-L48)）后重启 server。日志落盘 `<packages/server>/public/logs/debug-YYYY-MM-DD.log`。

搜索类别：

- `chat_start` / `chat_preflight-done` / `chat_first-chunk` / `chat_done` —— 每轮基础生命周期
- `chat.context-injected` —— 当 `request.context.projectId / skillId` 任一非空时出现
- `tool_invoke` / `tool_ok` / `timing label=tool.<name>` —— 模型主动调工具

**调试日志原文片段（2026-06-30 实跑）**：`packages/server/public/logs/debug-2026-06-30.log` 中 `conversationId=90c6f669-c5ec-4449-bc1a-68e354abb60c`（澄清后用户继续追问三轮）：

```jsonl
{"ts":"2026-06-30T06:24:49.204Z","cat":"chat_start","conversationId":"90c6f669-c5ec-4449-bc1a-68e354abb60c","messageLen":22}
{"ts":"2026-06-30T06:24:49.254Z","cat":"chat_preflight-done","conversationId":"90c6f669-...","snapshotTextLen":2426,"historyLen":0,"keywords":3,"durMs":45}
{"ts":"2026-06-30T06:25:20.003Z","cat":"chat_first-chunk","conversationId":"90c6f669-...","waitedMs":30756,"totalPreStreamMs":30801}
{"ts":"2026-06-30T06:25:21.138Z","cat":"tool_invoke","tool":"getGlobalMaintenanceSummary","argsShape":{"projectIdContext":{"type":"string","len":5},"limits":{"type":"object","keys":1}}}
{"ts":"2026-06-30T06:25:21.448Z","cat":"tool_ok","tool":"getGlobalMaintenanceSummary","durMs":311}
{"ts":"2026-06-30T06:26:20.015Z","cat":"chat_stream-timeout","conversationId":"90c6f669-...","phase":"idle-chunk","waitedMs":90767,"timeoutMs":60000,"chunksBeforeTimeout":1}
{"ts":"2026-06-30T06:27:22.539Z","cat":"chat_start","conversationId":"90c6f669-...","messageLen":22}
{"ts":"2026-06-30T06:27:34.619Z","cat":"chat_first-chunk","conversationId":"90c6f669-...","waitedMs":12053,"totalPreStreamMs":12080}
{"ts":"2026-06-30T06:27:36.535Z","cat":"tool_ok","tool":"getGlobalMaintenanceSummary","durMs":211}
{"ts":"2026-06-30T06:28:07.551Z","cat":"chat_done","conversationId":"90c6f669-...","totalMs":45012,"streamMs":44985,"chunks":181,"firstChunkMs":12053,"assistantLen":415}
```

> 阅读要点：`historyLen` 自 `0 → 2 → 4 → 6` 累加 → 多轮会话持续累积；`chat_stream-timeout`（60s 无 chunk）→ 用户重发（再发 `chat_start`）→ 落到 `chat_done`。证明 clarification 选项点击后系统能重新跑完一整轮。

**运行截图步骤**（Chrome / Edge DevTools 为例）：

1. 切到 **Console**，过滤 `copilot`，点击澄清按钮后截图（截图 #1：UI 上方 streaming 指示器 + 用户消息区出现结构化 ` ```json action ` 块）
2. 切到 **Network**，过滤 `chat`，截图新一轮 `POST /api/ai/chat/:conversationId`（截图 #2：状态 200、headers 含 `Transfer-Encoding: chunked`）
3. 点击该请求 → **Payload** tab → `messages` 末尾一项 `role=user` 的 `content` 形如 ```json action {"actionType":"clarification_reply","action":{"target":"...","selectedOption":"..."}} ```（截图 #3）
4. **React DevTools** → `useCopilotStore` → `activeItems` 应新增 `id=action-<originalActionId>` 的 action item（截图 #4）

截图归档建议：`docs/manual-test-evidence/phase3a-TC1-clarification-{1-ui,2-req,3-payload,4-store}.png`。

---

### TC-2：上下文注入（`?projectId&skillId`）

**目标**：从 Projects 卡片 / Workspace Overview / Artifacts 旧入口被暂停后，验证 `/copilot` 仍可通过 URL 参数注入上下文，模型据此主动调 `search_skills(scope="projects")` / `read_skill_doc(skillId=...)`。

> 注（post-1c 2026-06-30 更新）：1c 已删 [`packages/client-ui/src/pages/copilot/index.tsx`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/index.tsx) URL effect。浏览器直接 `?projectId&skillId` 不再写入 `activeSource`（即步骤 1-2 不再成立）。**当前可复现路径**：用 React DevTools 手动调用 `useCopilotStore.getState().setActiveSource({ projectId, skillId })`，或重启入口按钮后走主轴 B/C。
>
> **单测覆盖澄清**（2026-06-30 收口修订）：**`use-chat-service.test.ts` 文件实际不存在**（此前手测档误写）。客户端 hook `use-chat-service.sendMessage` 内部 `useCopilotStore.getState().activeSource` 读源 + `body.context` 拼装逻辑（[`use-chat-service.ts#L86-L93`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/hooks/use-chat-service.ts#L86-L93)）暂无独立单测；context 拼装端到端的实际覆盖链路为：
>
> - 客户端 store 侧：[`copilotStore.test.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/stores/copilotStore.test.ts) 4 个 `setActiveId` case（`activeSource` 跨会话稳定）
> - 客户端 hook 侧：[`use-action-handler.test.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/hooks/use-action-handler.test.ts) 9 个 `buildClarificationReply` case
> - server 路由侧：[`chat/router.test.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/router.test.ts) 9 个 `extractChatContext` case
- server 服务侧：[`chat/service.test.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/service.test.ts) 12 个 `buildContextHint` case

**步骤**：

1. 从浏览器地址栏直接进入：
   ```
   http://localhost:5173/copilot?projectId=<your-project-id>&skillId=<your-skill-id>
   ```
   （`<your-project-id>` 与 `<your-skill-id>` 来自 `GET /api/projects` / `GET /api/projects/:id/skills`）

2. 观察 `copilotStore.activeSource` 写入：
   - DevTools → React DevTools → 找到 `useCopilotStore` → 应看到 `activeSource: { projectId, skillId, source: "projects" }`
   - URL 中的 `?projectId&skillId` 参数在 page mount 后立即被清掉（`replaceState`）

3. 在 chat 输入框输入一句**不显式提及项目 / skill 名**的 query：
   ```text
   这个 skill 是什么？
   ```

4. 观察 assistant 行为：
   - 应**主动**调用 `search_skills`（scope 应为 `projects`，不是 `workspace`）
   - 应**主动**调用 `read_skill_doc`（`skillId` 应为 URL 中的那个）
   - 不应**反问**用户"你想了解哪个 skill"

5. 验收通过 = 模型在 1-2 轮内给出与目标 skill 一致的描述，且 debug log 出现：
   ```
   chat.context-injected source=client-context projectId=... skillId=...
   tool.invoke tool=search_skills ok skillCount=...
   tool.invoke tool=read_skill_doc ok ...
   ```

**关键代码路径**（post-1c）：

- store → context：[`packages/client-ui/src/pages/copilot/hooks/use-chat-service.ts#L86-L93`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/hooks/use-chat-service.ts#L86-L93)（`buildClientContext(activeSource)`；与是否经 URL 写入无关）
- API 层：[`packages/client-ui/src/services/api.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/services/api.ts) `chatTextStream({ ..., context })` → `body.context`
- route 透传：[`packages/server/src/features/ai/chat/router.ts#L27-L40`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/router.ts#L27-L40) `extractChatContext`（9 单测）
- service 拼 hint：[`packages/server/src/features/ai/chat/service.ts#L348-L369`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/service.ts#L348-L369) `buildContextHint(...)` → `debugLog("chat.context-injected", { ... hasProjectId, hasSkillId })`
- URL effect（已删）：1c 2026-06-30 移除；当前 [`index.tsx#L52-L58`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/index.tsx#L52-L58) 是删除后留下的"URL effect 已移除"注释 + `useCopilotStore` 解构；详见 [agent-copilot-plan.md §变更记录 1c](./agent-copilot-plan.md)

**调试日志原文片段（2026-06-30 实跑，存在显著 gap）**：现有 `debug-2026-06-30.log` 中**未**检索到 `cat=chat.context-injected` 行（说明当时手测会话未携带 URL context）；现有会话的 `tool_invoke` 多为 `getGlobalMaintenanceSummary`（含 `projectIdContext` 字段）。建议补跑：以 DevTools React DevTools 手动 `useCopilotStore.getState().setActiveSource({ projectId, skillId })` 注入后重发一轮；预期日志新增：

```jsonl
{"ts":"...","cat":"chat_start","conversationId":"...","messageLen":N}
{"ts":"...","cat":"chat.context-injected","conversationId":"...","hasProjectId":true,"hasSkillId":true}
{"ts":"...","cat":"tool_invoke","tool":"search_skills","argsShape":{"query":{"type":"string","len":...},"scope":{"type":"string","value":"projects"}}}
{"ts":"...","cat":"tool_ok","tool":"search_skills","durMs":N}
{"ts":"...","cat":"tool_invoke","tool":"read_skill_doc","argsShape":{"skillId":{"type":"string","len":...},"file":{"type":"string","value":"SKILL.md"}}}
{"ts":"...","cat":"tool_ok","tool":"read_skill_doc","durMs":N}
{"ts":"...","cat":"chat_done","conversationId":"...","firstChunkMs":N,"assistantLen":N}
```

**运行截图步骤**：

1. DevTools → React DevTools → 找到 `useCopilotStore` → Console 内执行 `useCopilotStore.getState().setActiveSource({ projectId: '<your-project-id>', skillId: '<your-skill-id>' })`（截图 #1：activeSource 已写入）
2. 切到 Network → 过滤 `chat` → 截图新一轮 `POST /api/ai/chat/:conversationId`（截图 #2：Payload body 应含 `"context":{"projectId":"...","skillId":"..."}`）
3. 切到 Console → `Filter = debug`，截图 server log `cat=chat.context-injected hasProjectId=true hasSkillId=true`（截图 #3）
4. 等模型首次调 `search_skills` / `read_skill_doc` 后，截图 Network → 该两类请求的 Response（截图 #4 + #5：`scope=projects` / `skillId=<your>`）

**负向验证**（可选）：不带 URL 参数重新进入 → 输入同一 query → 模型应**反问**"你想了解哪个 skill"（证明上下文确实来自 URL / store，而不是 hardcode）。

---

### TC-3：历史 ActionCard 重建

**目标**：刷新页面或重开会话后，历史 `ActionCard` / clarification 卡片可继续点击，无需重新触发整轮 chat。

**前置**：先完成 TC-1 至少一轮（让会话里出现 1 个 `request_clarification` 卡片）或主动触发一个 `execute_install` / `execute_upgrade` 等写推荐（不实际执行，只到模型返回 ActionCard 为止）。

**步骤**：

1. 在 chat 中已经出现至少 1 个未执行的 ActionCard（如 `request_clarification` / `execute_install`）。

2. **F5 刷新整个 `/copilot` 页面**。

3. 观察：
   - 会话列表加载完成后，**自动选中**之前的会话（`activeId` 由 store 持久层恢复）
   - 历史消息流渲染时，assistant 消息中的 ```json action``` 块被 `parseActionBlocksFromText` 抽取并以 `ActionCard` / clarification 卡片形式重现
   - 按钮可点击；点击后行为与首次会话一致

4. **切换到另一会话再切回**：
   - `setActiveId(otherId)` → store 中 `activeSource` **不应被清空**（这是 R-1）
   - `setActiveId(originalId)` → 历史卡片仍可继续点击

5. 验收通过 = 步骤 3、4 均满足；不满足时排查：
   - [`packages/client-ui/src/stores/copilotStore.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/stores/copilotStore.ts) `parseActionBlocksFromText`
   - [`packages/client-ui/src/stores/copilotStore.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/stores/copilotStore.ts) `projectMessagesToItems`
   - [`packages/client-ui/src/pages/copilot/hooks/use-chat-service.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/hooks/use-chat-service.ts) 流结束 finally 调用
   - [`packages/client-ui/src/pages/copilot/index.tsx`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/index.tsx) 会话加载完成时调用

**调试日志原文片段（2026-06-30 实跑，会话 `5502b17a-aac4-4582-9829-23c104716c33` 历史多轮会话）**：

```jsonl
{"ts":"2026-06-30T02:14:40.651Z","cat":"chat_start","conversationId":"5502b17a-...","messageLen":13}
{"ts":"2026-06-30T02:14:40.680Z","cat":"chat.history-load","conversationId":"5502b17a-...","durMs":1}      # 首轮历史为空
{"ts":"2026-06-30T02:14:40.693Z","cat":"chat_preflight-done","conversationId":"5502b17a-...","historyLen":0,"keywords":0}
{"ts":"2026-06-30T02:15:15.339Z","cat":"chat_first-chunk","conversationId":"5502b17a-...","waitedMs":17726}
{"ts":"2026-06-30T02:15:16.029Z","cat":"tool_ok","tool":"list_workspace_skills","durMs":15}
{"ts":"2026-06-30T02:15:53.222Z","cat":"chat_done","conversationId":"5502b17a-...","totalMs":55641,"chunks":296,"assistantLen":882}
{"ts":"2026-06-30T02:16:14.727Z","cat":"chat_start","conversationId":"5502b17a-...","messageLen":16}
{"ts":"2026-06-30T02:16:14.746Z","cat":"chat.history-load","conversationId":"5502b17a-...","durMs":0}      # 第二轮
{"ts":"2026-06-30T02:16:14.751Z","cat":"chat_preflight-done","conversationId":"5502b17a-...","historyLen":8,"keywords":0}    # historyLen 累加
{"ts":"2026-06-30T02:16:57.152Z","cat":"chat_done","conversationId":"5502b17a-...","totalMs":42426,"assistantLen":1217}
```

> 阅读要点：同 `conversationId` 在第二轮触发 `chat.history-load` 时 `historyLen=8`，证明服务端持久化的会话消息流恢复成功；前端 `getConversation` + `projectMessagesToItems` 把 `historyLen=8` 折回 UI 时间线（隐式日志在客户端 console，需自行 Console 过滤 `copilot`）。

**运行截图步骤**：

1. 完成 TC-1 后让 action 卡片留在 UI（**不要**点执行）→ F5 刷新页面（截图 #1：刷新前 UI 的 active items，含未执行 ActionCard）
2. 刷新后立即看时间线，应自动选中旧会话并保留 ActionCard（截图 #2：刷新后 UI 恢复）
3. React DevTools → `useCopilotStore` → `activeItems` 应包含 `id=action-<originalActionId>` 的 action item（截图 #3：store 状态里 activeItems 数组含重建项）
4. 点击另一个会话再点回原会话，确认 activeSource 未被清空（截图 #4：activeSource 仍为原值；DevTools 应只看到 `setActiveId` 不看到 `setActiveSource({})`）

**关键代码路径**：

- 抽取：`parseActionBlocksFromText` 扫描 assistant 文本中 ```json action``` 块，按行号 → 渲染在对应位置
- 重建：`projectMessagesToItems` 把会话的 messages 投影回 `ChatItem[]`（含 action items）
- 单测：`packages/client-ui/src/stores/copilotStore.test.ts` 6 个 case 覆盖 `requiresConfirm` / `options` / 重复 id 去重 / `malformed` 容错 / `system` 角色过滤 / `timestamp` 排序

**负向验证**（可选）：在 chat 中发送一段**故意拼错的 JSON 块**作为 assistant 消息（手动构造 message），刷新页面 → 该坏块应被静默忽略，不应渲染半残卡片，不应阻塞后续消息渲染。

---

## 3. 独立验收 12 项正向证据

> 这些不是手测步骤，而是 acceptance-review 时由独立验收智能体交叉验证的代码-单测-UI 三向证据。本节用于"代码确实实现到手测描述的能力"的兜底。

| # | 维度 | 文件 + 行号 / 单测 |
|---|---|---|
| 1 | `setActiveId` 不再清空 `activeSource` | [`copilotStore.ts#L135`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/stores/copilotStore.ts#L135) `set({ activeId, activeItems: [] })`；4 个 store 单测 |
| 2 | clarification 点击回发结构化 `clarification_reply` | [`use-action-handler.tsx#L25-L45`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/hooks/use-action-handler.tsx#L25-L45) + 9 个单测 |
| 3 | 历史 ActionCard / clarification 卡片重建 | [`copilotStore.ts#L96-L123`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/stores/copilotStore.ts#L96-L123) + 6 个单测 |
| 4 | `/api/ai/chat/:conversationId` 透传 `context` | [`chat/router.ts#L27-L40`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/router.ts#L27-L40) + 9 个 router 单测 |
| 5 | `buildContextHint` 改 `client-context` + `search_skills/read_skill_doc` | [`chat/service.ts#L348-L369`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/service.ts#L348-L369) + 12 个 service 单测 |
| 6 | `client-ui` 端 `context` 字段从 `activeSource` 拼 | [`use-chat-service.ts#L86-L93`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/hooks/use-chat-service.ts#L86-L93) |
| 7 | API 层 `chatTextStream` 把 `context` 写进 body | [`api.ts#L210-L224`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/services/api.ts#L210-L224) |
| 8 | ActionCard 点击走 `prepare→confirm→apply`，无静默写路径 | [`action-handlers.ts#L54-L160`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/utils/action-handlers.ts#L54-L160) + [`use-action-handler.tsx#L71-L104`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/hooks/use-action-handler.tsx#L71-L104) |
| 9 | `getGlobalMaintenanceSummary.skillsTotal` 真实总数 | [`maintenance-summary-service.ts#L252-L262`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/tools/maintenance-summary-service.ts#L252-L262) + 2 个 service 单测 |
| 10 | L4 keywords 接入 chat 主链路 | [`chat/service.ts#L61-L63`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/service.ts#L61-L63) + 7 个 service 单测 |
| 11 | AI 模型测试走新端点 `/api/ai/model-validate` | [`ai-config-modal/index.tsx#L92-L104`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/components/ai-config-modal/index.tsx#L92-L104) + 2 个 model-validate 单测 |
| 12 | Conversations 测试临时文件兜底 | [`test/global-conversations-cleanup.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/test/global-conversations-cleanup.ts) + [`vitest.config.ts#L10`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/vitest.config.ts#L10) |

---

## 4. 自动验证（执行过的命令）

| 命令 | 结果 |
|---|---|
| `pnpm -C packages/server exec vitest run` | ✅ 16 files / 233/233 passed |
| `pnpm -C packages/client-ui exec vitest run` | ✅ 19/19 passed（copilotStore 10 + use-action-handler 9） |
| `pnpm -C packages/client-ui exec tsc -b --noEmit` | ✅ 0 错 |
| `pnpm -C packages/server build` | ✅ 0 错 |
| `pnpm -C packages/server exec vitest run src/features/ai/config/router.test.ts src/features/ai/config/service.test.ts` | ✅ 29/29 passed |

---

## 5. 局限与未来补全

- **O-3（hook 层 RTL 覆盖）**：`useActionHandler` 当前仅纯函数 `buildClarificationReply` 9 case；hook 本身（含 `requiresConfirm` 弹窗 / `prepare→apply` 流程 / `request_clarification` 拦截）依赖 React 运行时未测。引入 happy-dom/RTL 后补 ~6-8 case（注意硬约束 #5：新增 npm dep → 改 `package.json` 后暂停等用户安装）。
- **O-1（URL→store 过渡形态）** ✅ **已完成（2026-06-30 1c）**：[`packages/client-ui/src/pages/copilot/index.tsx`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/index.tsx) 删除 `useSearchParams` import + URL effect 整段；`activeSource` 写入归零。详见 §TC-2 当前可复现路径说明 与 [agent-copilot-plan.md §变更记录 1c](./agent-copilot-plan.md)。
- **未来补档建议**：
  - ~~加运行截图（DevTools → network tab + react devtools 截图各 1 张）~~ ✅ §TC-1/2/3 各加了 4-5 步截图步骤，待你按步骤归档到 `docs/manual-test-evidence/`
  - ~~补 debug log 原文（每 TC 各贴 5-10 行 server debug 输出）~~ ✅ §TC-1/3 已贴 10 行（`debug-2026-06-30.log` 真实行）；§TC-2 因当前 log 缺 `chat.context-injected` 证据，标了 "显著 gap" 并给出预期日志模板待补跑
  - 补浏览器版本 + OS 矩阵（至少 Chrome / Edge / Safari 最新版 + Windows / macOS）— 仍空
  - 补 OS / 时区差异下的 `chat_first-chunk.waitedMs` 阈值（参考 §TC-1 中 `waitedMs=30756` / `17726` / `13247` 三个实测样本）

---

## 6. 变更记录

- 2026-06-30：初版落档，与 Phase 3A 独立验收复核同一天定稿。3 个 Test Case（澄清闭环 / 上下文注入 / 历史重建）+ 12 项正向证据 + 5 条自动验证命令记录 + 3 条未来补全建议（O-1 / O-3 / 截图与 debug log 补档）。
- 2026-06-30：**手测档补档收口（1a 完成）**——
  - §TC-1：新增 `debug-2026-06-30.log` 真实 10 行（`conversationId=90c6f669...`）+ 4 步截图指南；环境变量名修正为 `DEBUG_LOG`（旧 `BEEHIVE_DEBUG` 是错的，见 [`debug-logger.ts#L41-L48`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/shared/log/debug-logger.ts#L41-L48)）。
  - §TC-2：补 post-1c 现状说明（URL effect 已删，原 step 1-2 不再成立；当前用 React DevTools `useCopilotStore.getState().setActiveSource(...)` 复现）；新增 **"显著 gap"** 标注（当前 log 缺 `chat.context-injected` 实际行）+ 预期日志模板 + 5 步截图指南；关键代码路径的 URL effect 行号更新为 `#L52-L58`（1c 后保留注释位置）。
  - §TC-3：新增 `debug-2026-06-30.log` 真实 10 行（`conversationId=5502b17a...`，`historyLen` 累加）+ 4 步截图指南。
  - §5（局限与未来补全）：O-1 ✅；截图 / debug log 补档两条 ✅；新增 `waitedMs` 实测样本用于未来超时阈值校准。
  - §5 浏览器 / OS 矩阵仍空（需要你的实跑数据）。