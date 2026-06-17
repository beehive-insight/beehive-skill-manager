# 07. L1-L5 五层演进骨架

> Beehive Copilot 系列文章第 7 篇。随着 Copilot 能力增长，工具越加越多、模型选择越来越差是最常见的坑。本文讲**怎么避免能力堆成屎山**：5 层 Capability Stack，每层都有**明确的触发条件**。
>
> 上一篇：[06-prompt-shape-stages](./06-prompt-shape-stages.md) · 下一篇：[08-status-and-qa](./08-status-and-qa.md)

## 本文覆盖

1. 5 层 Capability Stack 总览
2. 为什么是 5 层而不是平铺
3. 临界点判断（避免过早抽象）

---

## 1. 5 层 Capability Stack

随着 Copilot 能力增长，最容易踩的坑是"工具越加越多、模型选择越来越差"。

设计提出 **5 层 Capability Stack**，每层有**明确的触发条件**，没达到就**不做**：

| 层 | 名字 | 作用 | 触发条件 |
|---|---|---|---|
| **L1** | 事实层 | workspace snapshot 注入 system message | ✅ 现在做 |
| **L2** | 能力层 | ToolRegistry 扩写 | ✅ 现在做 |
| **L4** | 检索层 | 注入撞 context window 时上 RAG | 🟡 雏形已落地（关键字优先级 + 6000 字硬上限），完整 RAG 未到（中期触发：注入超 1M token） |
| **L5** | 架构层 | 元工具 + 意图路由标准化 | 🟡 中期（工具数 > 10） |
| **L3** | 成长层 | Skill-as-Agent（已安装 skill 反向成为 Copilot 能力） | ⚪ 远期（业务明确要求） |
| **L6+** | 未来层 | 权限 / 审计 / 多模态 / 治理 | 🆕 按需 |

> **关于 L4 的口径**：当前 `renderWorkspaceSnapshot({ maxTotalChars: 6000, keywords })` 已落地"关键字优先级 + 总字符硬上限"的雏形（见 [service.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/service.ts) 的 `startChat`），但这不是完整的 RAG 检索层。完整 RAG（向量检索 + 动态选 top-K）仍是中期触发项。

### 触发条件可视化

```mermaid
flowchart LR
    L1["L1 事实层<br/>✅ 现在做<br/>snapshot 注入 system"]
    L2["L2 能力层<br/>✅ 现在做<br/>ToolRegistry 6 个工具"]
    L4["L4 检索层<br/>🟡 雏形已落地<br/>完整 RAG 中期触发"]
    L5["L5 架构层<br/>🟡 中期触发<br/>工具数 > 10"]
    L3["L3 成长层<br/>⚪ 远期触发<br/>Skill-as-Agent"]
    L6["L6+ 未来层<br/>🆕 按需新增"]

    L1 --> L2 --> L4 --> L5
    L5 -.业务明确后.-> L3
    L6 -.按需.-> L4

    style L1 fill:#c8e6c9
    style L2 fill:#c8e6c9
    style L4 fill:#fff9c4
    style L5 fill:#fff9c4
    style L3 fill:#eeeeee
    style L6 fill:#e1f5ff
```

---

## 2. 为什么是 5 层而不是平铺？

LLM 工具数 ~20-30 时选择准确率显著下降。如果走"每加一个能力就手写 ToolEntry"路径，到一定规模会撞两个墙：

1. **模型选择能力墙** —— 工具太多 LLM 选不对
2. **维护成本墙** —— 每次新增都要写 description / parameters / execute

5 层骨架的反制组合拳：

- **L4** 用动态选 top-K 给模型
- **L5** 从"平铺 N 工具"转"少量元工具 + 动态路由"
- **L3** 从"手写 ToolEntry"转"Skill 自描述 + 运行时发现"

---

## 3. 临界点判断（避免过早抽象）

| 工具规模 | 推荐做法 |
|---|---|
| 工具 < 10 | 直接平铺 |
| 工具 10-30 | 加分类标签 + description 优化 |
| 工具 > 30 | 必须上 L5 元抽象 |

**当前 6 个工具 → 远未到临界点 → L4/L5/L3 暂不实施是对的**。

这反映了设计的克制：不会因为"理论可行"就提前抽象，而是等到临界点出现再升级架构。

---

## 4. 下一步

- [08-status-and-qa](./08-status-and-qa.md) — 当前实现状态 / 反直觉设计 Q&A / 一句话总结
