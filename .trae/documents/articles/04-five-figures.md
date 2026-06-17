# 04. 五张图看完整条链路

> Beehive Copilot 系列文章第 4 篇。本文挑了**5 张 Mermaid 图**把整套链路串起来：时序图、system prompt 拼装、tool loop 内部循环、ActionCard 链路、五层 Capability Stack 演进。
>
> 上一篇：[03-backend-ai-gateway](./03-backend-ai-gateway.md) · 下一篇：[05-end-to-end-flow](./05-end-to-end-flow.md)

## 本文覆盖

- **图 1**：端到端时序图
- **图 2**：system prompt 5 段拼接
- **图 3**：Vercel AI SDK 内部 tool loop
- **图 4**：ActionCard 渲染与执行链路
- **图 5**：五层 Capability Stack 触发条件

> 嫌文字叙述不够直观？直接看图。

---

## 图 1：端到端时序图（一次"看看哪些项目需要 push"）

```mermaid
sequenceDiagram
    autonumber
    actor User as 用户
    participant FE as /copilot 前端
    participant Store as useCopilotStore
    participant Router as chat/router.ts
    participant Service as chat/service.ts
    participant Snapshot as snapshot.ts
    participant Tools as tools.ts (ToolRegistry)
    participant Core as Core / Server 既有 Service
    participant LLM as 大模型 (OpenAI 兼容)
    participant FS as <server>/public/conversations/

    User->>FE: 输入"看看哪些项目需要 push" + 回车
    FE->>Store: getState().activeSource
    Store-->>FE: { projectId?, skillId? }
    FE->>FE: 本地 push user/assistant 占位气泡
    FE->>Router: POST /api/ai/chat/:convId { message, context }

    Router->>Router: extractChatContext(body)
    Router->>Service: startChat({ workspaceDir, conversationId, request })

    Service->>Snapshot: buildWorkspaceSnapshot(config)
    Snapshot->>FS: 读 packages/storage/projects
    FS-->>Snapshot: 真实目录结构
    Snapshot-->>Service: 结构化 snapshot
    Service->>Snapshot: renderWorkspaceSnapshot(s, { maxTotalChars: 6000, keywords })
    Snapshot-->>Service: 6000 字内纯文本

    Service->>Service: 拼 system = 人设 + 拓扑 + 格式约束 + snapshot + contextHint
    Service->>FS: readMessages(conversationId) 拉历史
    FS-->>Service: messages[]
    Service->>Service: messages = [...history, { role: user, content }]

    Service->>Tools: buildTools({ workspaceDir })
    Tools-->>Service: 6 个 tool() 工厂对象

    Service->>LLM: streamText({ model, system, messages, tools, stopWhen: stepCountIs(5) })

    loop 最多 5 轮"思考→调工具→拿结果"
        LLM-->>Service: tool_call { name: getGlobalMaintenanceSummary, args: {} }
        Service->>Tools: 路由到 execute()
        Tools->>Core: buildGlobalMaintenanceSummary(args)
        Core-->>Tools: 结构化结果
        Tools-->>Service: JSON.stringify(结果)
        Service-->>LLM: tool_result 回塞 messages
    end

    LLM-->>Service: text-delta 1 ("我来帮你看看...")
    Service-->>Router: enqueue(chunk)
    Router-->>FE: text/plain 流式 chunk
    FE->>FE: updateActiveItem(content += delta)
    FE->>FE: parseActionBlocks(fullText) 正则扫 JSON action 块

    LLM-->>Service: text-delta N (内嵌 JSON action 块)
    Service-->>Router: enqueue(chunk)
    Router-->>FE: chunk
    FE->>FE: parseActionBlocks 命中 → appendActiveItem({ type: "action" })

    LLM-->>Service: [DONE]
    Service->>FS: writeMessages(conversationId, [...history, user, assistant])
    Service->>Router: controller.close()
    Router->>FE: 流关闭
    FE->>Router: GET /api/ai/conversations/:id 拉权威态
    Router-->>FE: messages[]
    FE->>FE: projectMessagesToItems(messages) 重建 ActionCard
```

---

## 图 2：system prompt 拼装（5 段顺序拼接）

```mermaid
flowchart TB
    subgraph Final["finalSystem 字符串（喂给 streamText.system）"]
        direction TB
        S1["1. 人设段<br/>You are Beehive Copilot..."]
        S2["2. 拓扑段 buildTopologySegment()<br/>Workspace ≠ Project 父级<br/>读侧工具映射"]
        S3["3. 输出格式约束<br/>想推荐操作 → 必须嵌 JSON action 块<br/>actionType 必须是 6 个封闭值<br/>想澄清 → request_clarification + options"]
        S4["4. workspace snapshot<br/>renderWorkspaceSnapshot({ maxTotalChars: 6000, keywords })<br/>例：<br/>## Packages<br/>- skill-foo@1.2.0<br/>## Artifacts<br/>- skill-foo@1.1.0 sha256:abc<br/>## Projects<br/>- proj-a"]
        S5["5. context hint buildContextHint()<br/>仅当前端带 projectId/skillId 时存在<br/>强制模型调 search_skills / read_skill_doc"]
        S1 --> S2 --> S3 --> S4 --> S5
    end

    subgraph Msg["messages 数组（喂给 streamText.messages）"]
        direction TB
        M1["history[0]"]
        M2["history[1]"]
        M3["..."]
        M4["{ role: 'user', content: 你的输入 }"]
        M1 --> M2 --> M3 --> M4
    end

    subgraph ToolMap["tools map（喂给 streamText.tools）"]
        direction LR
        T1["listInstalledSkills"]
        T2["getGlobalMaintenanceSummary"]
        T3["read_skill_doc"]
        T4["get_skill_versions"]
        T5["list_workspace_skills"]
        T6["search_skills"]
    end

    Final --> ST[streamText]
    Msg --> ST
    ToolMap --> ST
    ST --> LLM[(大模型)]
```

---

## 图 3：Vercel AI SDK 内部 tool loop（`stopWhen: stepCountIs(5)`）

```mermaid
flowchart TD
    Start([streamText 启动]) --> Init["初始化 messages = system + history + user<br/>把 6 个 tool 注册进 toolSet"]
    Init --> Decision{LLM 决策}

    Decision -- "决定调工具" --> TC["产出 tool_call<br/>例: getGlobalMaintenanceSummary"]
    TC --> Exe["SDK 解析 schema<br/>校验入参"]
    Exe --> Run["调 execute → Core Service"]
    Run --> Result["把 result 塞回 messages<br/>作为 tool message"]
    Result --> StepCheck{"步骤数<br/>≥ 5 ?"}

    StepCheck -- "否" --> Decision
    StepCheck -- "是" --> ForceStop["强制停止<br/>避免死循环"]
    ForceStop --> End(["流结束"])

    Decision -- "决定输出文本" --> Text["开始吐 text-delta<br/>推到 textStream"]
    Text --> DoneCheck{"流结束?"}
    DoneCheck -- "否" --> Text
    DoneCheck -- "是" --> End

    style Start fill:#e3f2fd
    style End fill:#c8e6c9
    style ForceStop fill:#ffcdd2
    style TC fill:#fff9c4
    style Run fill:#f8bbd0
    style Decision fill:#e1f5ff
```

---

## 图 4：ActionCard 渲染与执行（前端 Block UI + 老 API）

```mermaid
flowchart LR
    subgraph FE["前端 (client-ui)"]
        direction TB
        Stream["useChatService 收到 textStream<br/>累加 fullText"]
        Parse["parseActionBlocks(fullText)<br/>正则匹配 JSON action 块"]
        Card["ActionCard 渲染<br/>requiresConfirm=true<br/>→ AlertTriangle 图标"]
        Click["用户点按钮"]
        Confirm["二次确认<br/>Modal.confirm 或<br/>prepare→conflicts→apply"]
        Old["调老 API<br/>/api/projects/:id/install/apply<br/>或 /api/projects/:id/push 等"]
        Stream --> Parse --> Card --> Click --> Confirm --> Old
    end

    subgraph Server["后端 (Server)"]
        direction TB
        OldAPI["既有 Projects / Workspace / Skills API<br/>(与 Copilot 完全独立)"]
        CoreAPI["Core 层逻辑<br/>(install/push/publish/upgrade)"]
        OldAPI --> CoreAPI
    end

    Old -.HTTP.-> OldAPI

    style Card fill:#fff9c4
    style Confirm fill:#ffccbc
    style Old fill:#c8e6c9
    style CoreAPI fill:#c8e6c9
```

---

## 图 5：五层 Capability Stack 触发条件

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

## 下一步

- [05-end-to-end-flow](./05-end-to-end-flow.md) — 从代码角度看完整链路（8 个步骤的真实代码）
- [06-prompt-shape-stages](./06-prompt-shape-stages.md) — prompt 在每一阶段长什么样（5 阶段对照表）
