# 07 · Copilot 架构

> 本文档承接旧 `design/agent-copilot-design.md`，精简到只保留当前架构基线。
> 历史事件流与产品演进背景已归档到 `archive/`。

---

## 1. 总览

Copilot 是 Server 内的一个子系统，对外通过 `/api/ai/chat/:conversationId` 暴露流式 chat 端点。

**核心组件**：

```
features/ai/
├── chat/
│   ├── router.ts                  # 路由 + extractChatContext
│   ├── service.ts                 # 主流程（系统 prompt 拼装 + 流循环）
│   │   ├── buildTopologySegment() # 注入 system prompt 顶部
│   │   └── buildContextHint()     # 注入 project / skill 上下文
│   ├── tools.ts                   # ToolRegistry（6 个 tool）
│   ├── snapshot.ts                # 上下文快照（SHA256 并发）
│   ├── provider.ts                # AI SDK provider 封装
│   └── stream-timeout.ts          # 分段超时（firstChunk 120s / idle 60s）
├── config/                        # /api/ai/config
├── conversations/                 # /api/ai/conversations
└── model-validate/                # /api/ai/model-validate（只读）
```

---

## 2. 数据流

### 2.1 chat 流

```
HTTP POST /api/ai/chat/:conversationId
   ↓
router.ts
   ├─ 解析 ChatRequest { message, context? }
   ├─ extractChatContext()  ← 解析 projectId / skillId 上下文
   └─ 转发到 service
        ↓
service.ts
   ├─ buildTopologySegment()        ← 注入 system prompt 顶部
   ├─ buildContextHint(context)     ← 注入 project / skill 提示
   ├─ create AI SDK agent + tools
   ├─ 启动流循环
   │     ├─ emit first chunk
   │     ├─ 处理 tool calls
   │     └─ 写 debug log
   └─ 写流式响应（text/plain）
        ↓
HTTP response (text/plain; charset=utf-8, 流式)
```

### 2.2 流式响应协议

| 项 | 值 |
|---|---|
| Content-Type | `text/plain; charset=utf-8` |
| 编码 | UTF-8 |
| 格式 | 纯文本流（v1.x 落地） |
| 错误 | 流中断前 / 后均有明确错误信号 |

### 2.3 超时

| 阶段 | 超时 |
|---|---|
| 首包前 | `STREAM_FIRST_CHUNK_TIMEOUT_MS = 120_000` |
| 已开流后 chunk 间隔 | `STREAM_IDLE_CHUNK_TIMEOUT_MS = 60_000` |

触发：抛 `StreamChunkTimeoutError`（带 `phase` / `waitedMs` / `timeoutMs` / `chunksBeforeTimeout`）

---

## 3. ToolRegistry

### 3.1 已注册 Tools（6 个）

| Tool | 用途 | L 阶段 | 输入 | 输出 |
|---|---|---|---|---|
| `listInstalledSkills` | 列出 project 已安装 skill | L1 | `{ projectId }` | `SkillSummary[]` |
| `readSkillDoc` | 读取 skill 文档 | L1 | `{ skillId, file?, limit? }` | `ReadSkillDocOutput` |
| `getSkillVersions` | 列出版本 | L1 | `{ skillId, maxVersions? }` | `GetSkillVersionsOutput` |
| `listWorkspaceSkills` | 列出 workspace 真源 skill | L1 | `{ limit?, cursor? }` | `ListWorkspaceSkillsOutput` |
| `searchSkills` | 跨 workspace + projects 搜索 | L2 | `{ query, scope?, ... }` | `SearchSkillsOutput` |
| `getGlobalMaintenanceSummary` | 全局维护视图汇总 | L2 P0 | `{ projectIdContext?, limits?, cursor? }` | `GlobalMaintenanceSummary` |

> L3 / L4 / L5 见 [../design/03-roadmap.md §Copilot](../design/03-roadmap.md)

### 3.2 Tool 安全口径（适用于所有 tool）

1. **不输出 absDir** 等本机敏感路径；path 用 POSIX-relative 形式
2. **强 limit 保护**（max chars / max items）
3. **路径越界防护**（拒绝 `..` / 绝对路径 / 盘符 / 符号链接越界）
4. **query 强校验**（长度 + 转义）
5. **execute 直连 service**（禁 HTTP 自调）

### 3.3 Tool 注册约定

```typescript
// features/ai/chat/tools.ts
import { tool } from "ai";
import { z } from "zod";
import { listInstalledSkillsService } from "../../projects/projects-service.js";

export const tools = {
  listInstalledSkills: tool({
    description: "列出指定 project 已安装的 skill 列表",
    inputSchema: z.object({ projectId: z.string() }),
    execute: async (input) => {
      return await listInstalledSkillsService(input);  // 直连 service
    }
  })
};
```

---

## 4. ActionType 协议

### 4.1 封闭枚举（6 种）

| ActionType | 含义 |
|---|---|
| `execute_install` | 执行 install |
| `execute_upgrade` | 执行 upgrade |
| `execute_push` | 执行 push |
| `execute_publish` | 执行 publish |
| `execute_uninstall` | 执行 uninstall |
| `request_clarification` | 请求用户澄清（不是写操作） |

### 4.2 协议规则

- **ActionType 是封闭枚举**——新增需严格审批
- **绝不静默执行**——所有写操作必须由用户显式确认
- **服务端校验**——[packages/server/src/features/ai/chat/...](../../packages/server/src/features/ai/chat/) 解析 + 路由
- **UI 渲染**——ActionCard + 确认对话框

### 4.3 流程

```
LLM 输出 ActionType + payload
   ↓
Server 解析
   ↓
返回给 UI（含完整 payload）
   ↓
UI 渲染 ActionCard
   ↓
用户点击"确认"
   ↓
UI 调对应 API（install/upgrade/push/...）
   ↓
Server 执行
```

---

## 5. System Prompt 拼装

### 5.1 三个段落

```
[System prompt]
├── 1. 角色定位（base）
├── 2. 拓扑段（buildTopologySegment）
│     - Workspace / Project 定义
│     - 数据流
│     - 严禁错误类比
│     - 工具读侧映射
└── 3. 上下文段（buildContextHint）
      - projectId / skillId 提示
      - 仅在 context 非空时注入
```

### 5.2 关键约束

- `buildTopologySegment()` **必须**在 system prompt 顶部
- `buildContextHint()` **仅在 context 非空时**注入
- 不修改 user message、不污染历史

---

## 6. 调试与日志

### 6.1 主要埋点

```
chat.start                       # chat 启动
chat.config-load                 # 配置加载
chat.workspace-config-load       # workspace 配置加载
chat.history-load                # 历史加载
chat.agent-create                # AI agent 创建
chat.preflight-done              # 预处理完成
chat.first-chunk                 # 首包耗时
chat.stream-timeout              # 分段超时（phase / waitedMs / timeoutMs / chunksBeforeTimeout）
chat.done                        # 正常结束
chat.error                       # 错误
snapshot.artifacts               # 快照（count / concurrency）
```

### 6.2 工具埋点

- `tool.<name>.call`
- `tool.<name>.result`

### 6.3 实现

统一用 `shared/log/debug-logger.ts` 的 `debugLog` / `timeAsync` / `timeSync`。

---

## 7. 安全与脱敏

| 维度 | 规则 |
|---|---|
| apiKey 脱敏 | 永远不回填 raw key，只回 `***<last4>` |
| 路径脱敏 | 工具不输出 `absDir` |
| 错误脱敏 | 流错误信息脱敏后再返前端 |
| Provider 鉴权 | AI SDK provider 走 `process.env` 或 client 配置 |
| 写操作确认 | ActionCard 强制 confirm |
| 数据不外泄 | 工具结果限制大小 + 截断 |

---

## 8. 已落地能力 vs 路线图

| 项 | 状态 | 详情 |
|---|---|---|
| 6 种 ActionType 封闭枚举 | ✅ | |
| ToolRegistry 注册机制 | ✅ | 6 个 tool |
| `buildTopologySegment` | ✅ | 7 个单测 |
| `buildContextHint` | ✅ | |
| 分段超时 | ✅ | 8 个单测 |
| 只读 `model-validate` | ✅ | |
| `snapshot.build` SHA256 并发 | ✅ | `SHA256_CONCURRENCY=8` |
| L5 元工具 / 意图路由 | ❌ | 路线图（Tool > 10 启动） |
| Skill-as-Agent | ❌ | 路线图 |
| 流中断重连 | ❌ | 路线图 |
| ActionType 协议版本化 | ❌ | 路线图 |

详见 [../design/03-roadmap.md §D](../design/03-roadmap.md)
