# 00. 概述与三条硬原则

> Beehive Copilot 系列文章第 0 篇。建议**第一次接触 Copilot 时只读这一篇**，足够建立整体心智模型。

---

## 0. 写在前面：为什么要读这篇文章

Beehive Skill Manager 是一个用来管理"技能包（skill）"的工具，类似一个本地版的包管理器，但管理的不是 npm 包，而是给 AI 助手用的 skill。

随着 skill 数量变多，用户开始问"我项目里哪些东西该维护了？""帮我写个模板？""drift 是什么意思？"这类问题时，一个普通聊天框就不够用了。

于是我们做了一个 **Copilot**（原计划叫 `/workflow`，后改名为 `/copilot`）。它不是一个 ChatGPT 复刻品，而是一个**有明确边界、带状态机的"专属智能体"**。

这篇文章要回答的核心问题是：

- 这个 Copilot 到底是个什么东西？
- 它跟我们直接调 ChatGPT API 有什么区别？
- 为什么说它"绝不静默执行"？
- 它怎么做到"既能对话，又能安全地帮我们干活"？

读完本文后，推荐下一站：[01-architecture-and-intent](./01-architecture-and-intent.md) 看清系统骨架。

---

## 1. 一句话理解 Copilot

> **Copilot = 大脑（LLM）+ 手脚（既有 API）+ 脸（前端 Block UI）**

- **大脑**：后端的 AI Agent 服务，负责理解你说啥、决定要不要查资料、要不要建议一个操作。
- **手脚**：Beehive 早就有的一套 `Server / Core` API（install / push / publish / doctor ...）。Copilot 自己不写新逻辑，它只负责"组装"这些老接口。
- **脸**：前端的 `/copilot` 页面，用"积木块（Block）"而不是"一坨文本"来呈现 AI 的回复。

把三者放一起就得到：

```
用户说话 → 前端转给后端 → 后端 AI 思考（可能调工具查状态） →
返回"文本 + 操作建议" → 前端把操作建议渲染成按钮 → 用户点按钮 → 走老 API 执行
```

理解了这三件事，就理解了这个系列文章的全部背景。下一步推荐 [01-architecture-and-intent](./01-architecture-and-intent.md) 看整体骨架。

---

## 2. 三条不能碰的硬原则

Copilot 的所有设计决策，都围绕这三条原则展开。**理解这三条，后面所有看似奇怪的设计都顺理成章了。**

### 原则 1：绝不静默执行（最核心）

LLM 自己"动手"是非常危险的——它可能会误判、误操作、误删东西。

所以设计定了一个死规矩：

> **AI 可以"读"任何东西（查项目状态、查 drift、查 skill 文档），但"写"的活儿必须经用户的手。**

具体落地：AI 想让项目"重新安装一个 skill"时，它不会自己悄悄去调安装 API，而是返回一个"操作卡片（ActionCard）"放在界面上。用户必须亲手点一下"确认"，执行才真正发生。

### 原则 2：复用现有基础设施

Beehive 已经有一整套跑得稳的 install / push / publish / doctor 链路。Copilot **不允许**自己实现文件解压、配置合并、版本比对这些逻辑。

它的"手脚"就是这些老 API，本身只负责"组合拳"。

### 原则 3：消除无效交流

LLM 最容易犯的毛病是"猜你想干啥"。本项目通过**预设意图清单 + 反问模板**，把用户的话收敛到已知场景。如果模型真的搞不清楚，就会主动发一个"澄清卡片"给你选，而不是硬猜。

---

## 3. 下一步

理解了这三件事，就理解了这个系列文章的全部背景。

- [01-architecture-and-intent](./01-architecture-and-intent.md) — 整体架构 / 意图路由 / 状态机
- [03-backend-ai-gateway](./03-backend-ai-gateway.md) — 后端 AI Gateway 与 ToolRegistry
- [02-frontend-block-ui](./02-frontend-block-ui.md) — 前端 Block UI 与 Action 封闭枚举
