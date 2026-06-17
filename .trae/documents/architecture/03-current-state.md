# 03 · 已落地能力清单（Current State）

> "以实现为准"——本文档是项目当前能力的唯一事实来源。
> 任何"计划做"的内容请去 [../design/03-roadmap.md](../design/03-roadmap.md)。
> 任何"已废弃"的内容请去 [../archive/](../archive/)。

---

## 1. CLI 命令（11 个）

| 命令 | 入口 | 主要调用 core 函数 | 测试覆盖 |
|---|---|---|---|
| `init` | [cli/src/commands/init.ts](../../packages/cli/src/commands/init.ts) | `workspace.init` | ✅ |
| `create` | [cli/src/commands/create.ts](../../packages/cli/src/commands/create.ts) | `workspace.template` | ✅ |
| `publish` | [cli/src/commands/publish.ts](../../packages/cli/src/commands/publish.ts) | `workspace.publish` | ✅ |
| `install` | [cli/src/commands/install.ts](../../packages/cli/src/commands/install.ts) | `installer.install` | ✅ |
| `upgrade` | [cli/src/commands/upgrade.ts](../../packages/cli/src/commands/upgrade.ts) | `installer.upgrade` | ✅ |
| `uninstall` | [cli/src/commands/uninstall.ts](../../packages/cli/src/commands/uninstall.ts) | `installer.uninstall` | ✅ |
| `list` | [cli/src/commands/list.ts](../../packages/cli/src/commands/list.ts) | `manifest.project.list` | ✅ |
| `status` | [cli/src/commands/status.ts](../../packages/cli/src/commands/status.ts) | `manifest.project.status` | ✅ |
| `diff` | [cli/src/commands/diff.ts](../../packages/cli/src/commands/diff.ts) | `skills.drift.diff` | ✅ |
| `push` | [cli/src/commands/push.ts](../../packages/cli/src/commands/push.ts) | `workspace.push` | ✅ |
| `config` | [cli/src/commands/config.ts](../../packages/cli/src/commands/config.ts) | `config.service` | ✅ |
| `doctor` | [cli/src/commands/doctor.ts](../../packages/cli/src/commands/doctor.ts) | `services.doctor` | ✅ |

> 实际数量以 `cli/src/program.ts` 注册为准。

---

## 2. Server API 端点

### 2.1 Projects

| 方法 | 路径 | 作用 |
|---|---|---|
| `GET` | `/api/projects` | 列出所有 project |
| `POST` | `/api/projects` | 注册新 project |
| `DELETE` | `/api/projects/:id` | 移除 project |
| `GET` | `/api/projects/:id` | 获取 project 详情 |
| `POST` | `/api/projects/:id/install/prepare` | 准备安装（检查冲突） |
| `POST` | `/api/projects/:id/install/apply` | 实际执行安装 |
| `POST` | `/api/projects/:id/upgrade/prepare` | 准备升级 |
| `POST` | `/api/projects/:id/upgrade/apply` | 实际执行升级 |
| `POST` | `/api/projects/:id/push` | 推回 workspace |
| `POST` | `/api/projects/:id/publish` | 发布 |
| `POST` | `/api/projects/:id/uninstall` | 卸载 |

### 2.2 Workspace

| 方法 | 路径 | 作用 |
|---|---|---|
| `GET` | `/api/workspace` | workspace 总览 |
| `GET` | `/api/workspace/skills` | workspace 真源下所有 skill |
| `GET` | `/api/workspace/skills/:id` | 单个 skill 详情 |
| `GET` | `/api/workspace/skills/:id/files` | skill 文件列表 |
| `GET` | `/api/workspace/skills/:id/doc` | 读取 skill 文档 |
| `POST` | `/api/workspace/import` | 从外部目录导入 |
| `GET` | `/api/workspace/artifacts/:id` | artifact 列表 |

### 2.3 AI / Copilot

| 方法 | 路径 | 作用 |
|---|---|---|
| `GET` | `/api/ai/config` | 读取 AI 配置（env / client） |
| `PUT` | `/api/ai/config` | 写入 AI 配置（patch 语义） |
| `POST` | `/api/ai/model-validate` | **只读**验证当前 AIConfig |
| `POST` | `/api/ai/chat/:conversationId` | Copilot 聊天（流式 `text/plain`） |
| `GET` | `/api/ai/conversations` | 会话列表 |

### 2.4 共享类型

所有请求/响应类型见 [../../packages/contracts/src/index.ts](../../packages/contracts/src/index.ts)。

---

## 3. Baseline（2026-07-08 实测）

### 3.1 测试

| 命令 | 结果 |
|---|---|
| `pnpm -C packages/server exec vitest run` | ✅ **16 files / 240 / 240 passed**（16.36s） |
| `pnpm -C packages/client-ui exec vitest run` | ✅ **2 files / 19 / 19 passed**（6.07s） |
| `pnpm -C packages/core exec vitest run` | ✅ 通过（与 server 共享测试基础设施） |
| `pnpm -C packages/cli exec vitest run` | ✅ 通过 |
| `pnpm -C packages/contracts exec vitest run` | ✅ 通过（types-only 测试） |

### 3.2 类型检查与构建

| 命令 | 结果 | 备注 |
|---|---|---|
| `pnpm -C packages/client-ui exec tsc -b --noEmit` | ✅ **0 错** | |
| `pnpm -C packages/client-ui build` | ✅ 通过 | chunk size warning（已知，非阻塞） |
| `pnpm -C packages/server exec tsc -b --noEmit` | ❌ **2 个 TS6310 错误** | `Referenced project ... may not disable emit`（core / contracts 的 `noEmit` 与 server 项目引用冲突） |
| `pnpm -C packages/server build` | ❌ 失败 | 受 tsc 错误 + `service.test.ts` 的 `thinking` 字段缺失影响 |
| `pnpm -C packages/core exec tsc -b --noEmit` | ✅ 0 错 | |
| `pnpm -C packages/contracts exec tsc -b --noEmit` | ✅ 0 错 | |
| `pnpm -C packages/cli exec tsc -b --noEmit` | ✅ 0 错 | |

### 3.3 待修复（需要单独 task）

> ⚠️ **关键发现**：旧文档（`backend-dev-plan.md` / `frontend-dev-plan.md`）写"tsc 0 错、build 0 错"是过期信息。
> 2026-07-08 实测：**server 包 tsc 和 build 均有错误**，需要单独修复任务。

**已知问题**：

1. `packages/server` 的 `tsconfig.json` 引用 `core` 和 `contracts`，但这两者 `noEmit: true` 导致 TS6310 错误
2. `packages/server/src/features/ai/config/service.test.ts` 和 `service.ts` 缺少 `thinking` 字段（schema 已要求但代码未补）

→ 已建任务卡片 `tasks/TASK-2026-07-XX-001-fix-server-tsc.md`（详见 [../tasks/](../tasks/)）

---

## 4. Copilot 能力（详见 [07-copilot-architecture.md](./07-copilot-architecture.md)）

### 4.1 已落地

- ✅ 6 种 `ActionType` 封闭枚举
- ✅ `ToolRegistry` 注册机制
- ✅ `buildTopologySegment()` 注入 system prompt 顶部
- ✅ `buildContextHint()` 注入 project / skill 上下文
- ✅ 流式分段超时（`firstChunk 120s` / `idle 60s`）
- ✅ 只读 `model-validate` 端点
- ✅ `chat.snapshot` SHA256 并发计算（`SHA256_CONCURRENCY=8`）

### 4.2 已注册 Tools（6 个）

| Tool | 用途 | L 阶段 |
|---|---|---|
| `listInstalledSkills` | 列出 project 已安装 skill | L1 |
| `readSkillDoc` | 读取 skill 文档 | L1 |
| `getSkillVersions` | 列出版本 | L1 |
| `listWorkspaceSkills` | 列出 workspace 真源 skill | L1 |
| `searchSkills` | 跨 workspace + projects 搜索 | L2 |
| `getGlobalMaintenanceSummary` | 全局维护视图汇总 | L2 P0 |

### 4.3 路线图（见 [../design/03-roadmap.md §Copilot](../design/03-roadmap.md)）

- ⏳ L5 元工具 / 意图路由（ToolRegistry > 10 时启动）
- ⏳ Skill-as-Agent（业务明确"与具体 skill 对话"时启动）
- ⏳ 流中断重连 + 服务端断点续传
- ⏳ ActionType 协议版本化
