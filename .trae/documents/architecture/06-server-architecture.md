# 06 · Server 架构

> 本文档承接旧 `design/server-architecture-design.md`，精简到只保留当前架构基线。
> 历史事件流已归档到 `archive/`。

---

## 1. 总览

Server 是一个 Express 应用，对外暴露 REST API + 一条流式 chat 端点。

```
packages/server/src/
├── app.ts                                    # Express 应用装配
├── app.test.ts                               # 集成测试
├── features/
│   ├── projects/                             # /api/projects/*
│   ├── workspace/                            # /api/workspace/*
│   └── ai/                                   # /api/ai/*
│       ├── chat/                             # 流式 chat + ToolRegistry
│       ├── config/                           # AI 配置
│       ├── conversations/                    # 会话持久化
│       └── model-validate/                   # 只读模型验证
└── shared/
    └── log/
        └── debug-logger.ts                   # 统一日志
```

**禁止**：
- route handler 直接操作文件系统（必须走 service → core）
- 引入新的 HTTP 框架（Express 锁死）
- 引入 pino / winston 等新日志库
- Tool execute 通过 HTTP fetch 自调本机 API

---

## 2. 启动与运行

### 2.1 启动

```bash
pnpm dev:server   # 默认 http://127.0.0.1:7711
```

### 2.2 配置

- 默认端口：7711
- 默认 host：127.0.0.1（仅本机）
- 数据目录：`<workspace>` + `<project>` 取决于调用者
- AI 配置来源：`env` / `client`（`AIConfigSource`）

### 2.3 环境变量

| 变量 | 含义 |
|---|---|
| `BEEHIVE_*` | 全局配置（详见 `config/env.ts`） |
| `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL` | AI env 模式配置 |
| `PORT` | 覆盖默认 7711 |

---

## 3. 路由注册（app.ts）

```typescript
// app.ts 主要装配（简化）
app.use("/api/health", healthRouter);
app.use("/api/projects", projectsRouter);
app.use("/api/workspace", workspaceRouter);
app.use("/api/ai/config", aiConfigRouter);
app.use("/api/ai/chat", aiChatRouter);
app.use("/api/ai/conversations", aiConversationsRouter);
app.use("/api/ai/model-validate", aiModelValidateRouter);
```

---

## 4. 各 feature 模块

### 4.1 `features/projects/`

**职责**：
- 项目注册 / 列表 / 删除
- install / upgrade 的 prepare + apply 流程
- push / publish / uninstall
- 项目状态查询（含 drift 判定）

**关键文件**：

```
projects/
├── router.ts                  # Express 路由
├── service.ts                 # 业务逻辑（调 core）
├── projects-service.ts        # 项目聚合查询
├── *.test.ts                  # 单测
```

**数据流**：

```
HTTP request
   ↓
router.ts (参数校验 zod)
   ↓
service.ts (调 core)
   ↓
core (写文件 / 算 drift)
   ↓
service.ts (构造响应)
   ↓
HTTP response
```

### 4.2 `features/workspace/`

**职责**：
- workspace 总览
- workspace 真源下 skill 的查询（详情 / 文件 / 文档）
- import / publish

**关键文件**：

```
workspace/
├── router.ts
├── service.ts
├── workspace-doc-service.ts   # 文档读取（限长 + 路径越界防护）
└── *.test.ts
```

### 4.3 `features/ai/`

#### 4.3.1 `chat/`

**职责**：Copilot 聊天 + ToolRegistry + 流式响应

**关键文件**：

```
chat/
├── router.ts                       # 路由 + extractChatContext
├── service.ts                      # 主流程：buildTopologySegment / buildContextHint
├── tools.ts                        # ToolRegistry
├── snapshot.ts                     # 上下文快照（SHA256 并发）
├── provider.ts                     # AI SDK provider 封装
├── stream-timeout.ts               # 分段超时（firstChunk 120s / idle 60s）
└── *.test.ts                       # 单元 + 集成测试
```

**流式响应协议**：
- Content-Type：`text/plain; charset=utf-8`
- 格式：纯文本流（v1.x）
- 错误：流中断前/后都需明确错误信号

**Tool 调用**：

```typescript
// tools.ts
tool({
  name: "listInstalledSkills",
  description: "...",
  inputSchema: z.object({ projectId: z.string() }),
  execute: async (input, ctx) => {
    return await listInstalledSkillsService(input);  // 直连 service
  }
});
```

#### 4.3.2 `config/`

**职责**：AI 配置的 GET / PUT

**关键文件**：

```
config/
├── router.ts
├── service.ts                     # 包含 apiKey 脱敏 + patch 语义
└── service.test.ts
```

**安全约定**：
- GET 响应中 `apiKeyMasked: "***<last4>"`
- PUT 请求中 `apiKey: undefined`=保留 / `null`=清空 / `""`=清空 / `"sk-..."`=覆盖

#### 4.3.3 `conversations/`

**职责**：会话列表查询

#### 4.3.4 `model-validate/`

**职责**：**只读**验证当前生效的 AIConfig（不接收 body）

**关键设计**：
- 任何情况都 200，由 `ok` 区分成败
- 端到端耗时 `latencyMs`
- 错误信息脱敏
- dev/prod 行为一致（dev 模式不允许走"测试保存"路径）

---

## 5. 共享工具

### 5.1 `shared/log/debug-logger.ts`

```typescript
import { debugLog, timeAsync, timeSync } from "../../shared/log/debug-logger.js";

debugLog("chat.start", { conversationId });
const result = await timeAsync("list.skills", () => listSkills());
```

**特性**：
- 落盘到 `<server 包根>/public/logs/debug-<date>.log`
- 敏感字段自动脱敏
- 性能埋点（timeAsync 返回 durMs）

### 5.2 错误中间件

- 统一 `{ error: { code, message, details? } }` 格式
- 不暴露 stack trace 到客户端
- 服务端 log 记录完整 stack

---

## 6. 测试约定

- 测试框架：vitest
- 集成测试：`app.test.ts`（覆盖主要端到端流）
- 单元测试：每个 service / tool 配套 `.test.ts`
- 临时文件：`src/test-utils/temp.ts` 的 `createTempDir` / `cleanupTempDir`

**当前 baseline**（详见 [03-current-state.md §3](./03-current-state.md)）：

- ✅ 16 files / 240 / 240 passed
- ❌ tsc 有 2 个 TS6310 错误（待修）
