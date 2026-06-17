# 01. 整体架构、意图路由、工作流状态机

> Beehive Copilot 系列文章第 1 篇。本文讲**系统骨架**：前后端怎么分工、AI 收口的 4 类意图、创建 workflow 的 5 步状态机。
>
> 上一篇：[00-overview-and-principles](./00-overview-and-principles.md) · 下一篇：[02-frontend-block-ui](./02-frontend-block-ui.md)

## 本文覆盖

1. 整体架构（一张 ASCII 图）
2. 意图路由：4 类基线意图
3. 工作流状态机：5 步创建流程

---

## 1. 整体架构

看图说话：

```
┌──────────────────────────────────────────────────────┐
│                 前端 /copilot 页面                    │
│  左侧：会话列表                                       │
│  中间：聊天气泡 + Summary 卡片 + Action 按钮          │
│  底部：输入框                                         │
└──────────────────┬───────────────────┬───────────────┘
                   │ (1) 自然语言      │ (4) 操作 Payload
                   ▼                  │
┌──────────────────────────────────────────────────────┐
│                  后端 Server                          │
│  /api/ai/chat         ← 意图识别 + 状态机             │
│  /api/ai/config       ← 模型配置读写                  │
│  /api/ai/conversations ← 会话持久化                   │
│       │                                              │
│       │ (2) 决定调什么工具 / 给什么建议                │
│       ▼                                              │
│  ┌──────────────────────────────────────────────┐    │
│  │ ToolRegistry (工具注册表)                     │    │
│  │  - listInstalledSkills                        │    │
│  │  - getGlobalMaintenanceSummary                │    │
│  │  - read_skill_doc / get_skill_versions        │    │
│  │  - list_workspace_skills / search_skills      │    │
│  └──────────────────────────────────────────────┘    │
│       │                                              │
│       │ (3) 直接调底层 Service，不走 HTTP              │
│       ▼                                              │
│  Core / 既有 Projects / Workspace / Skills API      │
└──────────────────────────────────────────────────────┘
```

关键点：

- AI 调"工具"时**不通过 HTTP 自调本机 API**，而是直接 import 现有 service 函数。这是性能 + 类型安全的双重保证。
- 整个后端可以**不存任何会话状态**（v1.x 后消息持久化下沉到 server，但核心逻辑无状态），前端每次请求带上 `conversationId` 即可。

---

## 2. 意图路由：让 AI 不"瞎聊"

LLM 最怕开放域对话。我们定义了 4 类**基线意图**（可扩展但有门槛）：

| 意图 | 典型场景 |
|---|---|
| **Global Scan（全局扫描）** | "看看哪些项目需要 push" |
| **Maintain（单体维护）** | "skill-B 怎么 drift 了？"、"把某包删了重发" |
| **Create（创建向导）** | "帮我写个翻译 skill 的模板" |
| **Knowledge（知识问答）** | "doctor 输出里这行啥意思？" |

意图集合是 v1 的**基线**，不是封闭清单。要新增一种意图，必须满足：

1. 现有 4 类确实收不进来
2. 有明确触发模式
3. 不需要改 ToolRegistry 和 ActionType 的既有边界

这样做的目的：**保持边界清晰，避免 AI 越来越"万能"但越来越不可控**。

---

## 3. 工作流状态机：让复杂任务有节奏

光"能聊天"还不够。比如"创建一个新 skill"这种多步操作，必须有个状态机在背后推着走：

```
[Collecting] → [Generating] → [Installed] → [Ready_to_Push] → [Ready_to_Publish]
  收集意图       生成模板       已安装到项目    检测到完成可推回     准备发布
   (反问)        (推荐安装)     (推荐看状态)     (推荐 Push)        (推荐发布)
```

每一状态都对应"AI 现在最该问什么 / 推荐什么操作"。状态机不是显式数据库，而是藏在 system prompt + 工具调用 + Action 渲染的协同里。

Phase 3B 才完整落地"创建 workflow"，但状态机的骨架在 v1 设计里已经写好了。

---

## 4. 下一步

- [02-frontend-block-ui](./02-frontend-block-ui.md) — 前端怎么把 AI 的回复渲染成 Block，以及为什么 ActionType 是封闭枚举
- [03-backend-ai-gateway](./03-backend-ai-gateway.md) — 后端 AI Gateway 与 ToolRegistry 怎么实现的
