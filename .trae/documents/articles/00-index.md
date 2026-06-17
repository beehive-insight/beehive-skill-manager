# Beehive Copilot 技术设计系列

> 系列文章，把 Copilot（智能助手）的技术设计讲透。
> 面向刚接触本项目的同学，每篇独立可读。

## 阅读路径

**第一次读**：按 `00 → 01 → 02 → 03 → 05 → 06 → 04 → 07 → 08` 顺序，每篇 1 个关注点。
**回头查**：按目录索引找对应章节。

## 目录

| 编号 | 标题 | 关注点 | 推荐时机 |
|---|---|---|---|
| [00-overview-and-principles](./00-overview-and-principles.md) | 概述与三条硬原则 | Copilot 是什么、为什么这样设计 | 第一次接触必读 |
| [01-architecture-and-intent](./01-architecture-and-intent.md) | 整体架构、意图路由、工作流状态机 | 整体地图 + 4 类意图 + 5 步创建工作流 | 想快速看懂系统骨架 |
| [02-frontend-block-ui](./02-frontend-block-ui.md) | 前端 Block UI 与 Action 封闭枚举 | ActionCard 怎么渲染、为什么枚举不能开 | 写前端 / 调前端交互 |
| [03-backend-ai-gateway](./03-backend-ai-gateway.md) | 后端 AI Gateway 与 ToolRegistry | Vercel AI SDK / 6 个工具 / dev·prod 配置 | 写后端 / 调工具 |
| [04-five-figures](./04-five-figures.md) | 五张图看完整条链路 | 时序图 / 拼装图 / tool loop / Action 链路 / 五层演进 | 想一眼看懂交互 |
| [05-end-to-end-flow](./05-end-to-end-flow.md) | 一句话从敲回车到看见结果的全过程 | 8 个代码步骤的真实链路 | 调试时逐节对照 |
| [06-prompt-shape-stages](./06-prompt-shape-stages.md) | prompt 在每一阶段长什么样 | 5 阶段对 LLM 的具体暴露面 + 对照表 | 想动手写新 prompt |
| [07-capability-stack](./07-capability-stack.md) | L1-L5 五层演进骨架 | 何时上 RAG / 元工具 / Skill-as-Agent | 设计 / 规划阶段 |
| [08-status-and-qa](./08-status-and-qa.md) | 状态、Q&A、收尾 | 已交付 / 待办 / 反直觉设计 / 一句话总结 | 项目维护 |

## 一句话总览

> **Copilot 是一个有边界、有状态机、绝不静默执行的专属智能体；它的大脑是 LLM，手脚是既有 Core/Server API，脸是 Block UI。**

如果只读一篇文章，读 [00-overview-and-principles](./00-overview-and-principles.md)。

## 原始设计文档与系列文章的关系

- 原始设计文档：[agent-copilot-design.md](../../design/agent-copilot-design.md) — 完整设计说明
- 原始计划文档：[agent-copilot-plan.md](../../plans/agent-copilot-plan.md) — 分阶段实施计划 + 实施日志
- 原始手测记录：[copilot-phase3a-manual-test.md](../../plans/copilot-phase3a-manual-test.md) — Phase 3A 手测记录

> 本系列是以上述三份文档为本源、可独立阅读的"小白友好版"。如需追溯原始定义或实施记录，跳转到对应文档。

---

## 关于硬原则的一句话提醒

Copilot 的所有设计都围绕 3 条硬原则：

1. **绝不静默执行**：AI 写操作的活儿必须经用户的手
2. **复用现有基础设施**：不重新发明文件解压、版本对比
3. **消除无效交流**：用预设意图 + 反问模板收敛用户输入

这三个原则在 [00-overview-and-principles](./00-overview-and-principles.md) 第 2 节有完整展开。
