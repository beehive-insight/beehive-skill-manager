# 文档与代码验收 Prompt

你将对 `@beehive-insight/skills` 的当前改动做一次**完整验收**。目标不是只看文档，也不是只看代码，而是确认：

- 文档是否已经把"真实完成态 / 下一步 / 遗留问题"写清楚
- 代码是否真的实现了文档声称的能力
- 测试 / build / 关键自测是否足以支撑"通过验收"的结论

## 前置：识别本次开始任务 Prompt（软提示）

在做完整验收前，请确认：

1. 本次任务开头复制的是 `agent-handoff-prompt.md` 的“第 1 层：开始任务 Prompt”
2. Read `agent-handoff-prompt.md` 第 2 层，确认“下次任务/状态快照/遗留项”口径，并将其中 🟡 项纳入回归验证
3. 若未识别到"开始任务 Prompt"，请先回用户确认本次任务范围再继续

这一段是软提示，不阻塞流程；但跳过它容易导致"只验证新代码、忽略遗留项"。

## 0. 验收范围

本次验收必须同时覆盖以下 3 类内容：

1. **文档验收**
   - `/.trae/documents/design/design.md`
   - `/.trae/documents/plans/backend-dev-plan.md`
   - `/.trae/documents/plans/frontend-dev-plan.md`
   - `/.trae/documents/plans/agent-copilot-plan.md`
   - `/.trae/documents/plans/agent-handoff-prompt.md`

2. **代码验收**
   - `packages/server/src/features/ai/*`
   - `packages/contracts/src/index.ts`
   - 若本次改动波及前端，还需补看 `packages/client-ui/src/pages/copilot/*` 与 `packages/client-ui/src/services/api.ts`

3. **测试与可运行性验收**
   - 与本次改动直接相关的 `vitest`
   - 必要时的 `pnpm -C packages/server build`
   - 若本次有 UI 行为改动，补充最小人工验证步骤

## 1. 权威输入

只允许以下文档作为需求与阶段口径来源；若代码与文档冲突，以文档为准，并把冲突列为验收发现：

1. `/.trae/documents/design/design.md`
2. `/.trae/documents/design/agent-copilot-design.md`
3. `/.trae/documents/backend/config-spec.md`
4. `/.trae/documents/plans/backend-dev-plan.md`
5. `/.trae/documents/plans/frontend-dev-plan.md`
6. `/.trae/documents/plans/agent-copilot-plan.md`
7. `/.trae/documents/plans/agent-handoff-prompt.md`

## 2. 本轮重点验收点

当前默认重点是 **Phase 3A：读优先工作流**。如果本轮实现的是该方向，验收必须优先覆盖以下问题；命中任一严重缺陷时，应直接判定为“未完全通过验收”：

1. **多轮澄清闭环是否真实可用**
   - 文件（前端）：`packages/client-ui/src/pages/copilot/utils/action-types.ts` / `packages/client-ui/src/pages/copilot/hooks/use-action-handler.tsx` / `packages/client-ui/src/pages/copilot/components/*`
   - 验收点：
     - 模型返回 `request_clarification` 时，前端是否能渲染出明确、可继续操作的 UI
     - 澄清结果是否能转成结构化输入，而不是只显示一段文本让用户自己重输
     - 若只是“协议里有这个 actionType”，但前端没有真正闭环，必须报问题

2. **查询结果到受控操作的桥接是否成立**
   - 文件：`packages/client-ui/src/pages/copilot/utils/action-handlers.ts` / `packages/client-ui/src/pages/copilot/hooks/use-action-handler.tsx` / `packages/server/src/features/projects/*`
   - 验收点：
     - 模型是否基于只读查询结果生成 `execute_install` / `execute_upgrade` / `execute_push` 等 `ActionCard`
     - 真实执行是否继续复用既有 `prepare -> confirm -> apply`，而不是新增静默写路径
     - 若出现“模型直接执行写操作”或“跳过 confirm”，必须报为高优先级问题

3. **上下文注入是否按新方案接通**
   - 文件：`packages/client-ui/src/stores/copilotStore.ts` / `packages/client-ui/src/pages/copilot/index.tsx` / `packages/client-ui/src/pages/copilot/hooks/use-chat-service.ts` / `packages/server/src/features/ai/chat/service.ts`
   - 验收点：
     - 是否改走 `activeSource` + chat `context`，而不是恢复单纯 URL `?projectId&skillId`
     - 模型是否会在有上下文时主动调 `read_skill_doc` / `listInstalledSkills` / `getGlobalMaintenanceSummary` 等工具再作答
     - 如果只是把 context 塞进请求，但回答仍不基于对应 project/skill 状态，必须报问题

4. **文档是否已反映“Phase 3A 读优先”**
   - 文件：`agent-copilot-plan.md` / `backend-dev-plan.md` / `frontend-dev-plan.md` / `agent-handoff-prompt.md`
   - 验收点：
     - 文档是否明确“先做查询/问答/澄清/推荐受控操作，写入型 workflow 后置”
     - `agent-handoff-prompt.md` 是否保持低 token、可直接交接，而不是继续堆历史细节

### 2.1 回归验收点（若本轮波及相关模块）

如果本轮顺手改动了以下模块，仍需补充回归验证：

1. **维护视图统计口径**
   - 文件：`packages/server/src/features/ai/maintenance-summary-service.ts`
   - 验收点：`getGlobalMaintenanceSummary.summary.skillsTotal` 仍需与真实总数一致

2. **L4 keywords 主链路**
   - 文件：`packages/server/src/features/ai/chat/service.ts`
   - 验收点：`renderWorkspaceSnapshot()` 的 `keywords` 能力仍需接在真实 chat 主链路上

3. **AI 配置模型测试**
   - 文件：`packages/server/src/features/ai/model-validate/service.ts` / `packages/client-ui/src/pages/copilot/components/ai-config-modal/index.tsx`
   - 验收点：模型测试按钮、超时控制、错误脱敏、`apiKey` 不回显不得回退

## 3. 文档验收标准

你必须确认以下几点：

1. **完成态一致**
   - `design / plan / handoff` 对同一能力的状态描述一致
   - 不允许一份写“已完成”，另一份还写“待补齐”

2. **下一步明确**
   - `agent-handoff-prompt.md` 的“下一步默认目标”必须指向真正未完成的事项
   - 不允许继续把已完成能力写成默认下一步
   - handoff 必须尽量短，只保留“当前状态 / 下一步 / 入口文件 / 验证方式”

3. **交接可执行**
   - 低配模型看到 handoff 后，能知道：
     - 现在已经完成了什么
     - 还差什么
     - 应该先改哪个文件
     - 改完如何自测

4. **验收遗留可追踪**
   - 剩余问题必须写入文档，不允许只存在于对话里

## 4. 代码验收标准

你必须基于真实代码、契约和测试给结论，不能只根据文档声明判定“已完成”。

至少检查：

1. `tools.ts` 中工具注册是否与文档声称一致
2. `contracts/src/index.ts` 中输出 schema 是否与实现一致
3. 关键 service 的真实行为是否符合文档口径
4. 相关测试是否覆盖了本次修复的边界条件
5. 若声称“主链路已接通”，必须确认真实入口代码已使用该能力

## 5. 测试要求

至少执行与改动直接相关的测试；若改动在 server/AI 侧，优先建议：

```bash
pnpm -C packages/server exec vitest run src/features/ai/chat/tools.test.ts src/features/ai/tools/list-workspace-skills-service.test.ts src/features/ai/tools/search-skills-service.test.ts src/features/ai/chat/snapshot.test.ts src/features/ai/chat/service.test.ts
pnpm -C packages/server build
```

如果本次改动补充了新的测试文件，也要一并执行。

如果本次改动涉及 Clarification / Context / Copilot Action 链路，建议补充：

```bash
pnpm -C packages/client-ui exec tsc -b --noEmit
pnpm -C packages/server exec vitest run src/features/ai/chat/service.test.ts
```

以及最小人工验证：

- 打开 `/copilot`
- 发送一个故意模糊的问题（例如“帮我升级一下 skill”）
  - 期望：出现 `request_clarification` UI，而不是只返回模糊建议
- 补齐 project / skill 后继续
  - 期望：出现 `ActionCard`，点击后仍走 `prepare -> confirm -> apply`
- 若从某个 Project / Skill 上下文进入 Copilot
  - 期望：回答前会基于对应 project/skill 状态进行检索，而不是泛泛而谈

若本次改动新增或改动“模型测试按钮/接口”，建议补充并执行：

```bash
pnpm -C packages/server exec vitest run src/features/ai/config/router.test.ts src/features/ai/config/service.test.ts
```

以及最小人工验证：

- 打开 `/copilot` → AI 模型配置 → 输入/修改 provider/baseURL/apiKey/modelName
- 不点击保存，直接点击“测试模型”：
  - 期望成功：提示“可用”并展示延迟（毫秒）
  - 期望失败：提示“不可用/超时”，且界面与 Network 响应不出现 apiKey 明文

## 6. 输出要求

验收结果必须优先输出 **findings**，按严重级别排序；如果没有问题，要明确写“未发现问题”，不能只写总结。

输出必须包含：

1. **Findings**
   - 先列问题，再给总结
   - 每个问题都要附代码或文档链接

2. **验收结论**
   - 明确写：
     - 是否认可文档声称的完成态
     - 是否通过代码验收
     - 是否整体通过验收

3. **验证记录**
   - 写清跑了哪些测试 / build / 人工检查

4. **文档更新建议**
   - 若未通过，指出哪些文档需要同步更新
   - 若已通过，指出哪些状态可以推进为“已完成”

## 7. 特别注意

- review 默认是“找问题”模式，不要只写表扬
- 不要复述或展示任何敏感信息
- 不要跳过代码直接认定“文档说完成就算完成”
- 不要把历史记录误判为当前状态；如果文档中保留历史段落，需结合当前“实施状态 / 下一步 / 变更记录”综合判断

## 8. 推荐调用方式

下次用户可直接说：

> `Use Skill: project-context-skill 请按 .trae/documents/plans/acceptance-review-prompt.md 对当前成果做完整验收`

## 9. 变更记录

- 2026-06-25：新增验收专用 prompt，统一“文档 + 代码 + 测试”的完整验收口径，避免下次只做文档 review 或只做静态代码 review。
