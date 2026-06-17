# Server API 详细规范

> 详细端点清单、请求/响应、错误码、示例。
> 速查表见 [../architecture/04-api-surface.md §2](../architecture/04-api-surface.md)。
> 架构细节见 [../architecture/06-server-architecture.md](../architecture/06-server-architecture.md)。

---

## 1. 通用约定

### 1.1 基础 URL

```
http://127.0.0.1:7711
```

### 1.2 Content-Type

| 类型 | 端点 |
|---|---|
| `application/json` | 所有端点（除 chat） |
| `text/plain; charset=utf-8` | `POST /api/ai/chat/:conversationId`（流式） |

### 1.3 错误格式

```json
{
  "error": {
    "code": "DRIFT_CONFLICT",
    "message": "检测到本地修改，需要先处理",
    "details": { "skillId": "my-skill" }
  }
}
```

### 1.4 错误码

| HTTP | 业务码 | 含义 |
|---|---|---|
| 400 | `INVALID_REQUEST` | 参数错误 |
| 400 | `DRIFT_CONFLICT` | drift 冲突未解决 |
| 404 | `NOT_FOUND` | 资源不存在 |
| 409 | `ALREADY_EXISTS` | 资源已存在 |
| 500 | `INTERNAL_ERROR` | 系统错误 |

### 1.5 认证

本地服务（`127.0.0.1`）默认无鉴权。部署到非本地需自行加 reverse proxy 鉴权。

---

## 2. Projects API

### 2.1 `GET /api/projects`

列出所有 project。

**响应**：

```json
{
  "projects": [
    {
      "id": "project-1",
      "projectDir": "/path/to/project",
      "label": "My Project",
      "addedAt": "2026-07-01T00:00:00.000Z"
    }
  ]
}
```

### 2.2 `POST /api/projects`

注册新 project。

**请求**：

```json
{
  "projectDir": "/path/to/project",
  "label": "My Project"
}
```

**响应**：`201 Created` + `ProjectRef`

### 2.3 `DELETE /api/projects/:id`

移除 project。

**注意**：不删除 `.trae/skills/`，只从注册表移除。

### 2.4 `GET /api/projects/:id`

获取 project 详情（含所有 skill 状态）。

**响应**：

```json
{
  "project": { ... },
  "manifestFound": true,
  "stateFound": true,
  "skills": [
    {
      "id": "my-skill",
      "version": "1.0.0",
      "target": "trae",
      "installedAt": "...",
      "source": "workspace",
      "drift": false,
      "workspaceSyncStatus": "synced",
      "dir": ".trae/skills/my-skill"
    }
  ],
  "errors": []
}
```

### 2.5 `POST /api/projects/:id/install/prepare`

准备安装（dry-run）。

**请求**：

```json
{
  "source": "workspace",
  "items": [
    { "skillId": "my-skill", "version": "1.0.0" }
  ]
}
```

**响应**：

```json
{
  "items": [
    { "status": "ready", "skillId": "my-skill" }
  ]
}
```

**冲突时**：

```json
{
  "items": [
    {
      "status": "conflict",
      "skillId": "my-skill",
      "conflict": {
        "kind": "drift",
        "allowedActions": ["push", "discard", "abort"],
        "driftSummary": { "added": [], "modified": ["SKILL.md"], "deleted": [] }
      }
    }
  ]
}
```

### 2.6 `POST /api/projects/:id/install/apply`

实际执行安装。

**请求**：

```json
{
  "source": "workspace",
  "items": [...],
  "resolutions": [
    { "skillId": "my-skill", "action": "push" }
  ]
}
```

**响应**：

```json
{
  "items": [
    { "status": "ok", "skillId": "my-skill" },
    { "status": "skipped", "skillId": "other-skill", "message": "..." },
    { "status": "error", "skillId": "...", "error": "..." }
  ]
}
```

### 2.7 `POST /api/projects/:id/upgrade/prepare`

准备升级（同 install/prepare 结构）。

### 2.8 `POST /api/projects/:id/upgrade/apply`

实际执行升级（同 install/apply 结构）。

### 2.9 `POST /api/projects/:id/push`

推回 workspace。

**请求**：

```json
{ "skillId": "my-skill" }
```

**响应**：

```json
{
  "skillId": "my-skill",
  "fromDir": "...",
  "targetDir": "...",
  "backupDir": "..."
}
```

### 2.10 `POST /api/projects/:id/publish`

发布。

**请求**：

```json
{ "skillId": "my-skill" }
```

**响应**：

```json
{
  "skillId": "my-skill",
  "version": "1.0.0",
  "artifactPath": "...",
  "sha256": "abc123...",
  "size": 12345,
  "status": "created"
}
```

### 2.11 `POST /api/projects/:id/uninstall`

卸载。

**请求**：

```json
{ "skillIds": ["my-skill"], "force": false }
```

---

## 3. Workspace API

### 3.1 `GET /api/workspace`

workspace 总览。

### 3.2 `GET /api/workspace/skills`

列出所有 skill。

### 3.3 `GET /api/workspace/skills/:id`

单个 skill 详情。

### 3.4 `GET /api/workspace/skills/:id/files`

skill 文件列表。

### 3.5 `GET /api/workspace/skills/:id/doc`

读取 skill 文档（限长 + 路径越界防护）。

**查询参数**：

| 参数 | 含义 | 默认 |
|---|---|---|
| `file` | 相对路径（POSIX 形式） | `SKILL.md` |
| `limit` | 最大字符数 | 20000 |

**响应**：

```json
{
  "skillId": "my-skill",
  "path": "SKILL.md",
  "content": "...",
  "truncated": false,
  "totalSize": 1234
}
```

### 3.6 `POST /api/workspace/import`

从外部目录导入。

**请求**：

```json
{
  "skillId": "my-skill",
  "fromDir": "/path/to/source"
}
```

### 3.7 `GET /api/workspace/artifacts/:id`

artifact 列表。

---

## 4. AI / Copilot API

### 4.1 `GET /api/ai/config`

读取 AI 配置。

**响应**：

```json
{
  "source": "client",
  "editable": true,
  "config": {
    "provider": "openai",
    "baseURL": "https://api.openai.com/v1",
    "modelName": "gpt-4",
    "hasApiKey": true,
    "apiKeyMasked": "***xyz1"
  }
}
```

### 4.2 `PUT /api/ai/config`

写入 AI 配置（patch 语义）。

**请求**：

```json
{
  "provider": "openai",
  "baseURL": "https://api.openai.com/v1",
  "apiKey": "sk-...",
  "modelName": "gpt-4"
}
```

**apiKey patch 语义**：
- `undefined` / 缺失 → 保留
- `null` → 清空
- `""` → 清空
- `"sk-..."` → 覆盖

### 4.3 `POST /api/ai/model-validate`

**只读**验证当前生效配置。不接收 body。

**响应**：

```json
{
  "ok": true,
  "latencyMs": 1234,
  "message": "模型返回的前 200 字符..."
}
```

**错误时**：

```json
{
  "ok": false,
  "latencyMs": 120000,
  "message": "[脱敏后的错误信息]"
}
```

> 任何情况都 200，由 `ok` 区分成败。

### 4.4 `POST /api/ai/chat/:conversationId`

Copilot 聊天（**流式**）。

**请求**：

```json
{
  "message": "列出所有项目的维护状态",
  "context": {
    "projectId": "project-1",
    "skillId": "my-skill"
  }
}
```

**响应**：
- Content-Type: `text/plain; charset=utf-8`
- 流式 plain text

**超时保护**：
- 首包超时 120s
- 已开流后 chunk 间隔 60s

### 4.5 `GET /api/ai/conversations`

会话列表。

---

## 5. 类型契约

所有请求/响应类型定义在 [../../packages/contracts/src/index.ts](../../packages/contracts/src/index.ts)。

核心类型：
- `ProjectRef` / `ProjectSummary` / `SkillSummary` / `DriftSummary`
- `InstallPrepareRequest/Response` / `UpgradePrepareRequest/Response` / `PushRequest` / `UninstallRequest` / `WorkspacePublishRequest/Response` / `WorkspaceImportRequest/Response`
- `ChatRequest/Response` / `AIConfig*` / `AIModelValidate*`

---

## 6. 测试

- 集成测试：`packages/server/src/app.test.ts`（端到端主要流）
- 单元测试：每个 `features/<domain>/<name>.test.ts`
- 当前：16 files / 240 / 240 passed（详见 [current-state.md](./current-state.md)）

---

## 7. 相关文档

- 速查表：[../architecture/04-api-surface.md §2](../architecture/04-api-surface.md)
- 架构：[../architecture/06-server-architecture.md](../architecture/06-server-architecture.md)
- Copilot 架构：[../architecture/07-copilot-architecture.md](../architecture/07-copilot-architecture.md)
- 当前状态：[current-state.md](./current-state.md)
