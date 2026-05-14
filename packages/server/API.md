# Skills Server API

## 基本信息

- Base URL：`http://127.0.0.1:7711`
- Content-Type：`application/json`
- JSON body 限制：`2mb`
- CORS：仅在 `Origin` 为 `http(s)://localhost(:port)` 或 `http(s)://127.0.0.1(:port)` 时放行，并支持 `GET,POST,DELETE,OPTIONS`

## 通用错误返回

- 404：`{ "error": "not_found" }`
- 400：`{ "error": "bad_request", "message": "..." }`
- 500：`{ "error": "internal_error", "message": "..." }`

当请求体 JSON 解析失败时固定返回：

- 400：`{ "error": "bad_request", "message": "JSON 解析失败" }`

## Health

### GET /api/health

用于探活。

**响应**

- 200：`{ "ok": true }`

---

## Projects

### 依赖（重要）

Projects API 依赖 server 进程 `process.cwd()` 对应的配置中存在 `workspace.dir`，因为 Projects 列表 DB 存储在 `<workspace.dir>/.beehive-skills-manager-db/` 下；缺失时会返回：

- 400：`{ "error": "bad_request", "message": "workspace.dir 缺失" }`

### 数据结构：ProjectRef

由服务端持久化管理的项目引用。

- `id`: string（由 `projectDir` 计算得到的短 hash）
- `projectDir`: string（绝对路径）
- `label?`: string
- `addedAt`: string（ISO 时间）

### GET /api/projects

获取项目列表。

**响应**

- 200：`ProjectRef[]`

### POST /api/projects

新增/更新一个项目（同一 `projectDir` 会得到相同 `id`，若已存在会覆盖更新 `projectDir/label`）。

**请求体**

- `projectDir`: string（必填；会被 `path.resolve` 处理为绝对路径，且必须存在且为目录）
- `label?`: string

**响应**

- 200：`ProjectRef`
- 400：当 `projectDir` 缺失、不是目录、或不存在

### DELETE /api/projects/:id

删除项目（仅从列表删除，不会删除项目目录）。

**响应**

- 200：`{ "ok": true }`

### GET /api/projects/:id/summary

获取项目概览（读取项目配置、扫描已安装 skills、计算 drift 等）。

**响应**

- 200：`ProjectSummary`
- 404：项目不存在

### GET /api/projects/:id/config

获取项目的配置条目（用于 UI 展示“配置从哪里来”）。

**响应**

- 200：`ConfigEntry[]`
- 404：项目不存在

### GET /api/projects/:id/doctor

对项目配置执行 doctor 校验并返回结果。

**响应**

- 200：`doctorConfig(config)` 的返回值（透传）
- 404：项目不存在

---

## Projects · Install

Install 流程分两步：

1. `prepare`：检查冲突（existing/drift）并给出允许的 resolution actions
2. `apply`：携带 resolutions 执行真正的安装

### POST /api/projects/:id/install/prepare

**请求体**

- `source?`: `"workspace" | "dir"`（可选；默认由项目 config 决定）
- `items`: array（必填）
  - `skillId`: string（必填）
  - `version?`: string（当 `source=workspace` 时必填）
  - `packageName?`: string（可选）

**响应**

- 200：`PrepareResponse`

其中 `PrepareResponse.items[*].status` 常见值：

- `ready`：可直接 apply
- `conflict`：需要 resolution（`conflict.kind` 为 `existing` 或 `drift`）
- `error`：输入或环境错误（如缺少配置、参数缺失等）

### POST /api/projects/:id/install/apply

**请求体**

- `source?`: `"workspace" | "dir"`
- `items`: array（必填）
  - `skillId`: string（必填）
  - `version?`: string（当 `source=workspace` 时必填；当 `source=dir` 时会以目录内版本为准）
  - `packageName?`: string（可选）
- `resolutions?`: array（可选；当 prepare 返回 conflict 时需要提供）
  - `skillId`: string
  - `action`: string（通常为 `abort | discard | backup | push`，且必须在 prepare 返回的 allowedActions 内）

**响应**

- 200：`ApplyResponse`

其中 `ApplyResponse.items[*].status` 常见值：

- `ok`：成功
- `skipped`：跳过（例如 resolution=abort、或策略为 noop 等）
- `error`：失败（error 为字符串）

说明：

- `onExisting=noop|overwrite-managed` 时，apply 可能在未提供 `resolutions` 的情况下直接 `ok/skipped`（由项目配置决定）。
- `onExisting=prompt` 且目标目录已存在时，apply 可能会要求提供 `resolutions` 才能继续。

---

## Projects · Upgrade

Upgrade 与 Install 类似，也分 `prepare/apply` 两步。

### POST /api/projects/:id/upgrade/prepare

**请求体**

- `source?`: `"workspace" | "dir"`
- `items`: array（必填）
  - `skillId`: string（必填）
  - `toVersion?`: string（可选；由 contracts 定义）

**响应**

- 200：`PrepareResponse`

### POST /api/projects/:id/upgrade/apply

**请求体**

- `source?`: `"workspace" | "dir"`
- `items`: array（必填）
  - `skillId`: string（必填）
  - `toVersion?`: string（可选；由 contracts 定义）
- `resolutions?`: array（可选；语义同 install/apply）

**响应**

- 200：`ApplyResponse`

---

## Projects · Uninstall

### POST /api/projects/:id/uninstall

卸载一个或多个 skills。

**请求体**

- `skillIds`: string[]（必填）
- `force?`: boolean（可选；默认 false）

**响应**

- 200：`ApplyResponse`

说明：

- `force=false` 时若发现 unmanaged files：该项会返回 `status=error`（不会删除任何文件）；`force=true` 时会删除 managed + tool files，但仍保留 unmanaged files，并在成功时用 `items[*].message` 提示数量。

---

## Projects · Push

### POST /api/projects/:id/push

将已安装 skill 的 managed files 推回 workspace（覆盖写入），用于解决冲突时的“push”动作，也可单独调用。

**请求体**

- `skillId`: string（必填）

**响应**

- 200：`ApplyResponse`（单项）

失败场景：

- 若项目配置缺少 `workspace.dir`，会返回 `status=error` 且 `error="workspace.dir 缺失，无法 push"`

---

## Workspace

Workspace API 基于“当前运行 server 的工作目录”加载 beehive 配置（`ConfigService.loadEffectiveConfig({ cwd: process.cwd() })`）。

因此使用前需要确保配置里存在：

- `workspace.dir`: string

### GET /api/workspace/summary

返回 workspace 关键路径与存在性检查结果。

**响应**

- 200：`WorkspaceSummary`

### GET /api/workspace/skills

扫描 workspace 的 packages 目录，列出可用的 skills（并尝试读取版本、检查是否存在 `SKILL.md`）。

**响应**

- 200：`WorkspaceSkill[]`

### GET /api/workspace/artifacts

列出 workspace 的 storage 中已发布的 tgz artifacts（文件名模式：`<skillId>@<version>.tgz`）。

**响应**

- 200：`WorkspaceArtifact[]`

### POST /api/workspace/artifacts/delete

删除某个已发布 artifact。

**请求体**

- `skillId`: string（必填；`/^[a-z0-9][a-z0-9-_]*$/i`）
- `version`: string（必填；不得包含 `/`、`\`、`..`）

**响应**

- 200：`{ "ok": true }`
- 404：artifact 不存在

### GET /api/workspace/docs/:skillId

读取某个 skill 的 `SKILL.md` 文档内容。

**路径参数**

- `skillId`: string（同上校验规则）

**Query**

- `limit?`: number（可选；默认 `200000`；`0` 表示不截断；当文件大于 limit 时只返回前 limit 字节）

**响应**

- 200：`WorkspaceDocResponse`
- 404：`SKILL.md` 不存在

### POST /api/workspace/import

将外部目录作为一个 skill 导入到 workspace packages 下（若目标已存在，会先 rename 为 `.backup.<ts>` 再导入；失败会尝试回滚）。

**请求体**

- `skillId`: string（必填）
- `fromDir`: string（必填；必须存在且为目录）

附加校验：

- `fromDir/beehive-skill.json` 必须存在，且其中的 `id` 必须等于 `skillId`

**响应**

- 200：`WorkspaceImportResponse`（包含 `backupDir?`）

### POST /api/workspace/publish

将 workspace packages 下的某个 skill 打包为 tgz 并发布到 storage。

行为约束：

- 若目标 artifact 已存在且内容 hash 不同，直接 400（版本不可变冲突）
- 若目标 artifact 已存在且内容相同，返回 `status="unchanged"`

**请求体**

- `skillId`: string（必填）

**响应**

- 200：`WorkspacePublishResponse`
