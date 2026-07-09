# 02 · 数据流

> workspace ↔ project 的数据流，以及 drift 判定的来龙去脉。

---

## 1. 三大实体

### 1.1 Workspace（中心仓 / 真源）

每台机器 1 个。位置由 `workspace.dir` 配置（默认 `~/.beehive-insight/workspace`）。

**目录结构**：

```
<workspace>/
├── packages/
│   └── <skill-id>/                   # dev 真源（含 beehive-skill.json + files/）
│       ├── beehive-skill.json
│       ├── SKILL.md
│       ├── references/
│       └── ...
└── storage/
    └── <skill-id>/
        └── <skill-id>@<version>.tgz # 已发布 artifact（不可变）
```

**职责**：
- 集中存放所有 skill 的"创作源"
- 维护 artifact 不可变快照（带 sha256 锁定）
- 接收 project 端的 `push`（本地修改回灌）

### 1.2 Project（项目侧 / 消费者）

任意数量。每个 project 独立维护。

**目录结构（当前）**：

```
<project>/
├── beehive-manifest.(yaml|yml|json)         # 期望态（用户手写）
│   # spec 两种格式：
│   #   字符串："<id>@<version>"
│   #   对象：  { id, version, source?, packageName? }
│
├── beehive-manifest.state.(yaml|yml|json)   # 实际态（工具生成快照）
│
├── .trae/
│   └── skills/
│       └── <skill-id>/                       # 已安装的 skill 文件
│           ├── beehive-skill.json
│           ├── SKILL.md
│           ├── beehive-skill.meta.json       # 安装基线（hash / version / source）
│           └── ...
```

**目录结构（规划中，路线图 §C2 落地后）**：

```
<project>/
├── beehive-manifest.(yaml|yml|json)
├── beehive-manifest.state.(yaml|yml|json)
│
├── .agents/                                   # Canonical 层（单一事实来源）
│   └── skills/
│       └── <skill-id>/                        # 真实文件 + meta.json
│           ├── beehive-skill.json
│           ├── SKILL.md
│           ├── beehive-skill.meta.json        # meta.target = ["trae", "cursor"]
│           └── ...
│
├── .trae/
│   └── skills/
│       └── <skill-id>                         # Symlink → .agents/skills/<skill-id>
├── .cursor/
│   └── skills/
│       └── <skill-id>                         # Symlink → .agents/skills/<skill-id>
```

> `skillsDir` 默认 `.trae/skills`，但 `config/defaults.ts` 中可配（`targets.<target>.skillsDir`）。
> canonical 层（`.agents/skills/`）是**增量增强**，单 target 安装时可不使用 canonical 层。

**Manifest 查找行为**：CLI 在 `install/upgrade` 无参数时调用 `core/manifest/project.ts:findProjectManifest()`，从 `cwd` **向上**查找 `beehive-manifest.(yaml|yml|json)`，找到后以 manifest 所在目录为 `projectDir`。

### 1.3 Skill（落地的内容包）

skill 本身：
- 自描述：`beehive-skill.json`（必有） + `SKILL.md`（可选）
- 内容：`references/` `assets/` `scripts/` `examples/` 等
- 版本：semver

---

## 2. 数据流

### 2.1 总览

```
                ┌──────────────┐
                │  Workspace   │
                │  (中心仓)    │   packages/<id>/         (dev 真源)
                │              │   storage/<id>/<id>@v.tgz (artifact 不可变)
                └──────┬───────┘
                       │
                       │ install / upgrade
                       │ (drift 必须先处理)
                       ▼
                ┌──────────────┐
                │   Project    │
                │  (项目侧)    │   .trae/skills/<id>/    (installed)
                │              │   beehive-manifest.yaml (声明)
                │              │   .trae/state.json      (drift 记录)
                └──────┬───────┘
                       │
                       │ push
                       │ (project 端修改 → workspace 真源)
                       ▼
                ┌──────────────┐
                │  Workspace   │
                │  packages/   │
                └──────────────┘
```

### 2.2 三种流向

#### A. workspace → project（install / upgrade）

**触发**：
- `beehive install <id>` 
- `beehive upgrade <id>`

**步骤**：

```
1. core 读取 beehive-manifest.yaml
2. core 检测目标 .trae/skills/<id>/ 是否存在 → 不存在：install；存在：upgrade
3. core 检查 drift（upgrade 路径必须先解决）
   ├─ 有 drift：返回 OperationConflict{ kind: 'drift', allowedActions: [push, discard, abort] }
   └─ 无 drift：直接进入准备
4. core 解析 source
   ├─ workspace：从 packages/<id>/ 读 + 打包
   └─ dir：从外部目录读 + 打包
5. core 写 .trae/skills/<id>/ + 更新 state.json
```

**drift 处理三选一**（**显式确认，禁止静默**）：

| Action | 含义 |
|---|---|
| `push` | 把 project 端本地修改推回 workspace 真源 |
| `discard` | 丢弃 project 端本地修改，按源覆盖 |
| `abort` | 取消本次 install/upgrade |

#### B. project → workspace（push）

**触发**：
- `beehive push <id>` 
- Copilot 的 `execute_push` Action

**步骤**：

```
1. core 读取 .trae/skills/<id>/ 内容
2. core 对比 workspace packages/<id>/ 现状
3. core 备份 workspace 当前内容（push.bak）
4. core 用 project 端内容覆盖 workspace
5. core 更新 workspace state
```

**回滚**：push.bak 在出现异常时自动恢复。

#### C. workspace → storage（publish）

**触发**：
- `beehive publish <id>`
- Copilot 的 `execute_publish` Action

**步骤**：

```
1. core 读取 packages/<id>/ 内容
2. core 计算 sha256 + version（来自 beehive-skill.json）
3. core 打包为 tgz
4. core 写入 storage/<id>/<id>@<version>.tgz
5. core 返回 { version, sha256, size, status: 'created' | 'unchanged' }
```

---

## 3. Drift 判定机制

### 3.1 什么是 drift

> Project 端对已安装 skill 的本地修改，与 source（已发布的版本）不一致。

### 3.2 判定逻辑

```
beehive-skill.meta.json (位于 .trae/skills/<id>/)  ←  安装基线（version / source / hash）
beehive-manifest.state (project 根)               ←  实际态快照
workspace state                                    ←  workspace packages/<id>/ 上一份（push 时的）内容 sha256

drift = (project 当前内容 hash !== meta 基线 hash)
       && meta 基线 hash 存在
```

> **注**：详细实现见 `packages/core/src/skills/drift.ts`；drift 元信息（added/modified/deleted）由 `core` 实时计算 vs `beehive-skill.meta.json` 基线得出。

### 3.3 同步状态（`workspaceSyncStatus`）

| 状态 | 含义 | 处理 |
|---|---|---|
| `unknown` | 无 workspace 记录 | 可直接 install/upgrade |
| `synced` | project ↔ workspace 一致 | 可直接 upgrade |
| `project_modified` | project 端有 drift | **必须**先 push / discard / abort |
| `workspace_changed` | workspace 端已变 | install/upgrade 会被提示同步 |

### 3.4 关键不变式

> **drift 不静默覆盖**：任何 install / upgrade 操作遇到 `project_modified`，必须显式选择 push / discard / abort。
> 详细代码：`packages/core/src/skills/drift.ts`
> 详细类型：`packages/contracts/src/index.ts` 中 `DriftSummary` / `OperationConflict`

---

## 4. Source 类型

| Source | 描述 | 启用方式 |
|---|---|---|
| `workspace` | workspace 真源（packages/） | **默认** |
| `dir` | 外部目录（任意本地路径） | manifest 中显式指定 |
| `artifact` | 已发布的 tgz（storage/） | install 时由版本号解析 |
| ~~`git`~~ | ❌ 计划中（见 [../design/03-roadmap.md §A2](../design/03-roadmap.md) | 路线图 A2 |
| ~~`http`~~ | ❌ 计划中（见 [../design/03-roadmap.md §A1](../design/03-roadmap.md) | 路线图 A1 |
| ~~`registry`~~ | ❌ 计划中（见 [../design/03-roadmap.md §A3](../design/03-roadmap.md) | 路线图 A3 |

**安全默认**：仅 `workspace` 和 `dir` 可用；其他源必须显式配置 + 显式确认。
