# 04 · API 表面（CLI + Server）

> 完整 API 列表（CLI 命令 + Server 端点），用于查阅与跨包引用。

---

## 1. CLI 命令

> 入口：`packages/cli/src/program.ts`
> 业务逻辑统一在 `packages/core/src/`

| 命令 | 作用 | 关键参数 | 主要 core 调用 |
|---|---|---|---|
| `init` | 初始化 workspace | `[--dir <path>]` | `workspace.init` |
| `create <id>` | 在 workspace 真源中创建新 skill | `<id> [--from-template <name>]` | `workspace.template` |
| `publish <id>` | 把 skill 打包为 artifact | `<id>` | `workspace.publish` |
| `install [skill...]` | 从 source 装到 project | `[--source workspace\|dir] [--from <dir>]`（无参数时读 manifest） | `installer.install` |
| `upgrade [skill...]` | 升级已安装 skill | `[--to <version>]`（无参数时读 manifest） | `installer.upgrade` |
| `uninstall <id...>` | 卸载 skill | `<ids...> [--force]` | `installer.uninstall` |
| `list` | 列出 project 已安装 skill | `[--project <dir>]` | `manifest.project.list` |
| `status` | 查看 project 状态（含 drift） | `[--project <dir>]` | `manifest.project.status` |
| `diff <id>` | 查看 drift 详情 | `<id> [--project <dir>]` | `skills.drift.diff` |
| `push <id>` | 把 project 端修改推回 workspace | `<id>` | `workspace.push` |
| `config` | 查看 / 修改配置 | `[get\|set] [key] [value]` | `config.service` |
| `doctor` | 诊断环境与状态 | `[]` | `services.doctor` |

**全局选项**：

| 选项 | 说明 |
|---|---|
| `--workspace <dir>` | 覆盖 workspace 目录 |
| `--project <dir>` | 覆盖 project 目录 |
| `--json` | 输出 JSON（机器可读） |
| `--yes` / `-y` | 跳过确认 |

> 完整选项与示例见 [packages/cli/README.md](../../packages/cli/README.md)。

---

## 2. Server 端点

> 入口：`packages/server/src/app.ts`
> 路由注册：`features/<domain>/router.ts`
> 业务逻辑：`features/<domain>/service.ts`（调 core）

### 2.1 共享

| 方法 | 路径 | 作用 |
|---|---|---|
| `GET` | `/api/health` | 健康检查 |

### 2.2 Projects

| 方法 | 路径 | 作用 | 请求体 |
|---|---|---|---|
| `GET` | `/api/projects` | 列出所有 project | — |
| `POST` | `/api/projects` | 注册新 project | `{ projectDir, label? }` |
| `DELETE` | `/api/projects/:id` | 移除 project | — |
| `GET` | `/api/projects/:id` | 获取 project 详情 | — |
| `POST` | `/api/projects/:id/install/prepare` | 准备安装（dry-run） | `InstallPrepareRequest` |
| `POST` | `/api/projects/:id/install/apply` | 实际执行安装 | `InstallApplyRequest` |
| `POST` | `/api/projects/:id/upgrade/prepare` | 准备升级 | `UpgradePrepareRequest` |
| `POST` | `/api/projects/:id/upgrade/apply` | 实际执行升级 | `UpgradeApplyRequest` |
| `POST` | `/api/projects/:id/push` | 推回 workspace | `PushRequest` |
| `POST` | `/api/projects/:id/publish` | 发布 | `WorkspacePublishRequest` |
| `POST` | `/api/projects/:id/uninstall` | 卸载 | `UninstallRequest` |

**请求/响应类型**：见 [../../packages/contracts/src/index.ts](../../packages/contracts/src/index.ts)

### 2.3 Workspace

| 方法 | 路径 | 作用 | 请求体 |
|---|---|---|---|
| `GET` | `/api/workspace` | workspace 总览 | — |
| `GET` | `/api/workspace/skills` | workspace 真源下所有 skill | — |
| `GET` | `/api/workspace/skills/:id` | 单个 skill 详情 | — |
| `GET` | `/api/workspace/skills/:id/files` | skill 文件列表 | — |
| `GET` | `/api/workspace/skills/:id/doc` | 读取 skill 文档（限长） | `?file=<path>&limit=<n>` |
| `POST` | `/api/workspace/import` | 从外部目录导入 | `WorkspaceImportRequest` |
| `GET` | `/api/workspace/artifacts/:id` | artifact 列表 | — |

### 2.4 AI / Copilot

| 方法 | 路径 | 作用 | 请求体 | 响应 |
|---|---|---|---|---|
| `GET` | `/api/ai/config` | 读取 AI 配置 | — | `AIConfigResponse` |
| `PUT` | `/api/ai/config` | 写入 AI 配置（patch） | `AIConfigPutRequest` | `AIConfigPutResponse` |
| `POST` | `/api/ai/model-validate` | **只读**验证当前配置 | `AIModelValidateRequest`（空） | `AIModelValidateResponse` |
| `POST` | `/api/ai/chat/:conversationId` | Copilot 聊天（流式） | `ChatRequest` | `text/plain` 流（详见 [07-copilot-architecture.md](./07-copilot-architecture.md)） |
| `GET` | `/api/ai/conversations` | 会话列表 | — | `Conversation[]` |

### 2.5 Server 通用约定

- **Content-Type**：`application/json`（除 chat 流式外）
- **错误格式**：`{ error: { code, message, details? } }`
- **认证**：本地服务（`127.0.0.1`）默认无鉴权；部署到非本地需自行加 reverse proxy 鉴权
- **超时**：chat 流式两段超时（`firstChunk 120s` / `idle 60s`）

---

## 3. 跨包引用规则

| 调用方 | 被调用方 | 方式 |
|---|---|---|
| `cli` → `core` | 函数直接 import | ✅ |
| `server` → `core` | service 层 import | ✅ |
| `client-ui` → `server` | HTTP（fetch / axios） | ✅ |
| `client-ui` → `core` | ❌ 禁止 | 直接 fs 访问不跨包 |
| `cli` → `server` | ❌ 禁止 | CLI 不依赖 server |
| `core` → `server` | ❌ 禁止 | core 不依赖 HTTP |
| `core` → `cli` / `client-ui` | ❌ 禁止 | core 是叶子依赖 |

---

## 4. 类型契约（contracts）

所有 `server` ↔ `client-ui` 共享类型定义在 [../../packages/contracts/src/index.ts](../../packages/contracts/src/index.ts)。

**核心类型**：

- 项目侧：`ProjectRef` / `ProjectSummary` / `SkillSummary` / `DriftSummary`
- 操作侧：`InstallPrepareRequest/Response` / `UpgradePrepareRequest/Response` / `PushRequest` / `UninstallRequest` / `WorkspacePublishRequest/Response` / `WorkspaceImportRequest/Response` / `WorkspaceSummary` / `WorkspaceSkill` / `WorkspaceArtifact` / `WorkspaceDocResponse`
- AI：`ChatRequest/Response` / `AIConfig*` / `AIModelValidate*`
- Copilot Tools：`GlobalMaintenanceSummary*` / `ReadSkillDoc*` / `GetSkillVersions*` / `ListWorkspaceSkills*` / `SearchSkills*`

**核心枚举**：

- `AllowedConflictAction`：`"abort" | "discard" | "backup" | "push"`
- `InstallSource`：`"workspace" | "dir"`
- `OperationConflict.kind`：`"existing" | "drift"`
- `workspaceSyncStatus`：`"unknown" | "synced" | "project_modified" | "workspace_changed"`
- `WorkspacePublishResponse.status`：`"created" | "unchanged"`
