# 08. 状态、Q&A 与收尾

> Beehive Copilot 系列文章第 8 篇收尾。本文三件事：**当前实现状态**、**给小白反直觉设计的 Q&A**、**一句话总结**。
>
> 上一篇：[07-capability-stack](./07-capability-stack.md) · 完整索引：[00-index](./00-index.md)

## 本文覆盖

1. 当前实现状态（已交付 / 待办）
2. 给小白的几个"为什么"（5 条反直觉设计问答）
3. 一句话总结
4. 进一步阅读

---

## 1. 当前实现状态（截至 2026-06-30）

### 已交付 ✅

- 服务端 AI 网关 + ToolRegistry（6 个只读工具）
- `/api/ai/chat`（plain-text 流）+ `/api/ai/config`（dev/prod 分层）+ `/api/ai/conversations`（消息级持久化）
- 客户端 `/copilot` 一级路由，Ant Design X Block UI + Zustand
- 6 种 ActionType 全部接通（含 `request_clarification`）
- L1（snapshot 注入）+ L2（工具集）+ L4（关键字优先级 + 总字符硬上限）三件套
- `request_clarification` UI + 澄清 → ActionCard → confirm/apply 链路
- 上下文注入（带 `?projectId&skillId` 进入 `/copilot` 后模型会主动调 `search_skills` / `read_skill_doc`）

### 进行中 / 待办 🟡

- Phase 3B：创建 workflow 状态机后置
- Phase 4：流式重试 / ActionCard 二级确认细化 / ActionType 协议版本化
- workspace vs project 概念边界（方案 A 已落地；方案 C 未启动）

---

## 2. 给小白的几个"为什么"

最后挑几个"看起来反直觉但其实很关键"的设计决策讲讲：

### 为什么 Action 是封闭枚举而不是开放字符串？

- LLM 自由输出 actionType = 失控源
- 封闭枚举 = 100% 写操作走二次确认 = "绝不静默执行"原则的硬保障

### 为什么 AI 调工具不绕 HTTP 调本机 API？

- 性能：省一次序列化 + 网络往返
- 类型安全：直接调 TypeScript service，IDE 都能补全
- 一致性：Core / Server 内部逻辑是 single source of truth

### 为什么 snapshot 注入到 system message 而不是每次问再查？

- LLM 没有"记忆"，必须在 prompt 里塞事实
- 不预先注入，模型答"全局性问题"时只能盲猜
- 配合关键字优先级 + 总字符硬上限，可控

### 为什么 Copilot 强调"复用现有 API"而不是自己造一套？

- Core / Server 已经有 prepare → confirm → apply 链路，**经过验证**
- AI 自己造逻辑 = 测试覆盖从 80% 跌到 0
- 复用 = 风险最低

### 为什么 v1 偏要用 XMarkdown 而不是 react-markdown？

- 与 Ant Design X 主题保持一致
- 减少样式冲突
- 真要做更细的代码高亮，**未来再评估**是否引入 react-syntax-highlighter

---

## 3. 一句话总结

Beehive Copilot 的设计核心不是"接了个大模型"，而是：

1. **边界清晰** —— 什么 AI 干、什么用户干、什么老 API 干，分得明明白白
2. **失败可控** —— 所有写操作都过二次确认，所有 ActionType 封闭枚举
3. **能力可扩展** —— L1-L5 五层骨架有触发条件，不堆屎山
4. **状态可恢复** —— 会话 + 消息持久化下沉到 server，刷新不丢

如果只记一句话：

> **Copilot 是一个有边界、有状态机、绝不静默执行的专属智能体；它的大脑是 LLM，手脚是既有 Core/Server API，脸是 Block UI。**

读设计文档别贪多，先把原则 1-3 和五层骨架吃透，再去看 `agent-copilot-design.md` 会顺畅很多。

---

## 4. 进一步阅读

### 本系列其他篇

- [00-overview-and-principles](./00-overview-and-principles.md) — 概述与三条硬原则
- [01-architecture-and-intent](./01-architecture-and-intent.md) — 整体架构与意图路由
- [02-frontend-block-ui](./02-frontend-block-ui.md) — 前端 Block UI 与 Action 封闭枚举
- [03-backend-ai-gateway](./03-backend-ai-gateway.md) — 后端 AI Gateway 与 ToolRegistry
- [04-five-figures](./04-five-figures.md) — 五张图看完整条链路
- [05-end-to-end-flow](./05-end-to-end-flow.md) — 端到端 8 个步骤
- [06-prompt-shape-stages](./06-prompt-shape-stages.md) — prompt 在每一阶段长什么样
- [07-capability-stack](./07-capability-stack.md) — L1-L5 五层演进骨架

### 原始设计文档

- [agent-copilot-design.md](../../design/agent-copilot-design.md) — 完整设计说明（权威源）
- [agent-copilot-plan.md](../../plans/agent-copilot-plan.md) — 分阶段实施计划 + 实施日志
- [copilot-phase3a-manual-test.md](../../plans/copilot-phase3a-manual-test.md) — Phase 3A 手测记录

### 本系列与原始文档的关系

> 本系列是以上述三份文档为**权威源**、可独立阅读的"小白友好版"。
> 如需追溯原始定义或实施记录，请跳转对应文档。
