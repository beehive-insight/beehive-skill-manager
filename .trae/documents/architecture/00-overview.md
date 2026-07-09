# 00 · 架构总览

> 5 分钟看懂 `@beehive-insight/skills` 的当前架构状态。
> 详细分项见同目录其它文档；本文只给地图。

---

## 1. 一句话定位

`@beehive-insight/skills` 是一个**本地 Skill 管理器**：

- **核心（`packages/core`）是唯一事实来源**——所有写操作（install / upgrade / uninstall / push / publish）都在此实现
- **CLI（`packages/cli`）+ Server（`packages/server`）+ Client UI（`packages/client-ui`）均复用 Core**
- 目标：让 skill 可集中管理（私有可控）、可分发给项目（`.trae/skills/<id>/`），且 **drift 不静默覆盖**

---

## 2. 包结构（详见 [01-monorepo-layout.md](./01-monorepo-layout.md)）

```
beehive-skill-manager/
├── packages/
│   ├── core/            # 唯一事实来源：drift、install/upgrade/uninstall、push、doctor
│   ├── cli/             # beehive-skill 命令入口（src/commands/）
│   ├── server/          # 本地 HTTP API（/api/*），给 client-ui 用
│   ├── client-ui/       # React + antd + TailwindCSS 的管理端
│   └── contracts/       # Server ↔ UI 的类型契约（共享 types / zod schema）
├── .trae/
│   ├── documents/       # 设计 / 计划 / 文档（本文所在）
│   ├── rules/           # 强制规则（safe-rule.md 等）
│   └── skills/          # 自研 skills（frontend-ui-components-skill / project-context-skill）
├── pnpm-workspace.yaml  # pnpm monorepo 配置
└── package.json         # 顶层脚本：dev:ui / dev:server
```

### 2.1 包职责边界

| 包 | 职责 | 禁止 |
|---|---|---|
| `core` | 业务逻辑、drift 判定、文件操作 | 依赖 React、antd、HTTP 框架 |
| `cli` | 命令解析、参数校验、调用 core | 引入新的 HTTP 框架、引入 React |
| `server` | Express 路由、参数校验、调用 core | 在 route handler 中直接操作文件系统（必须走 service → core） |
| `client-ui` | UI 渲染、用户交互、调用 server API | 引入 node-only 的 fs / path 模块 |
| `contracts` | 共享 types、zod schema | 包含业务逻辑 |

---

## 3. 数据流（详见 [02-data-flow.md](./02-data-flow.md)）

```
                ┌──────────────┐
                │  Workspace   │   每台机器 1 个中心仓库 / 真源
                │  (中心仓)    │   packages/<id>/         (dev 真源)
                │              │   storage/<id>/<id>@v.tgz (artifact)
                └──────┬───────┘
                       │
                       │ install / upgrade
                       │ (drift 需先处理)
                       ▼
                ┌──────────────┐
                │   Project    │   下游消费者（任意数量）
                │  (项目侧)    │   .agents/skills/<id>/  (canonical, 规划中 §C2)
                │              │   .trae/skills/<id>/    (symlink → canonical, 规划中)
                │              │   .cursor/skills/<id>/  (symlink → canonical, 规划中)
                │              │   beehive-manifest.yaml
                └──────┬───────┘
                       │
                       │ push (把本地修改推回 workspace)
                       ▼
                ┌──────────────┐
                │  Workspace   │
                │  (中心仓)    │
                └──────────────┘
```

> **Workspace 不是 project 的父级，project 也不是 workspace 的子模块。两者平级。**
>
> **Canonical 层（规划中）**：`.agents/skills/<id>/` 是多 target 共享的单一事实来源，
> 各 target 目录（`.trae/skills/<id>/` 等）通过 symlink 指向 canonical。
> 详见 [02-data-flow.md §1.2](./02-data-flow.md) 和 [05-key-mechanisms.md §11](./05-key-mechanisms.md)。

### 3.1 关键不变式

- **Core 为准**：CLI / Server / UI **禁止**独立实现写路径
- **drift 不静默覆盖**：本地对已安装 skill 的修改必须显式处理（`push` / `discard` / `abort`）
- **安全默认**：
  - 敏感配置（token / 内网地址）**不得在代码中提供默认值**
  - 默认**不启用**任何公网下载源
  - 仅允许显式配置的本地 source（workspace / dir）参与 install / upgrade
- **统一版本（lockedstep）**：所有 `@beehive-insight/skill-*` 在一次 release 中使用同一个版本号

---

## 4. 当前能力地图（详见 [03-current-state.md](./03-current-state.md)）

### 4.1 CLI 命令

| 命令 | 作用 | 状态 |
|---|---|---|
| `init` | 初始化 workspace | ✅ 已落地 |
| `create` | 在 workspace 真源中创建新 skill | ✅ 已落地 |
| `publish` | 把 skill 打包为 artifact | ✅ 已落地 |
| `install` | 从 source 装到 project | ✅ 已落地 |
| `upgrade` | 升级已安装 skill（drift 需先处理） | ✅ 已落地 |
| `uninstall` | 卸载 skill | ✅ 已落地 |
| `list / status / diff` | 查询状态 | ✅ 已落地 |
| `push` | 把 project 端的本地修改推回 workspace | ✅ 已落地 |
| `config` | 查看 / 修改配置 | ✅ 已落地 |
| `doctor` | 诊断环境与状态 | ✅ 已落地 |

### 4.2 Server 端点

| 端点 | 作用 | 状态 |
|---|---|---|
| `GET /api/health` | 健康检查 | ✅ |
| `GET/POST /api/projects` | 项目管理 | ✅ |
| `POST /api/projects/:id/install/prepare` | 准备安装 | ✅ |
| `POST /api/projects/:id/install/apply` | 实际执行安装 | ✅ |
| `POST /api/projects/:id/upgrade/prepare` | 准备升级 | ✅ |
| `POST /api/projects/:id/upgrade/apply` | 实际执行升级 | ✅ |
| `POST /api/projects/:id/push` | 推回 workspace | ✅ |
| `POST /api/projects/:id/publish` | 发布 | ✅ |
| `POST /api/projects/:id/uninstall` | 卸载 | ✅ |
| `GET /api/workspace/...` | workspace 视角 | ✅ |
| `GET/PUT /api/ai/config` | AI 配置（Copilot） | ✅ |
| `POST /api/ai/chat/:conversationId` | Copilot 聊天（流式） | ✅ |
| `GET /api/ai/conversations` | 会话列表 | ✅ |
| `POST /api/ai/model-validate` | AI 模型只读验证 | ✅ |

### 4.3 Copilot 能力

- ✅ 6 种 `ActionType` 封闭枚举（`execute_install` / `execute_upgrade` / `execute_push` / `execute_publish` / `execute_uninstall` / `request_clarification`）
- ✅ `ToolRegistry`：listInstalledSkills / readSkillDoc / getSkillVersions / listWorkspaceSkills / searchSkills / getGlobalMaintenanceSummary
- ✅ `buildTopologySegment` / `buildContextHint` 注入 system prompt
- ✅ 流式分段超时（`firstChunk 120s` / `idle 60s`）
- ✅ 只读 `model-validate` 端点（dev/prod 行为一致）
- ⏳ Skill-as-Agent / 元工具 / 流中断重连：见 [../design/03-roadmap.md](../design/03-roadmap.md)

---

## 5. 当前基线（详见 [03-current-state.md §3 Baseline](./03-current-state.md)）

| 项 | 状态 | 备注 |
|---|---|---|
| `pnpm -C packages/server exec vitest run` | ✅ **16 files / 240 / 240 passed** | |
| `pnpm -C packages/client-ui exec vitest run` | ✅ **2 files / 19 / 19 passed** | |
| `pnpm -C packages/client-ui exec tsc -b --noEmit` | ✅ 0 错 | |
| `pnpm -C packages/client-ui build` | ✅ 通过 | chunk size warning（已知） |
| `pnpm -C packages/server exec tsc -b --noEmit` | ❌ **2 个 TS6310 错误** | `Referenced project ... may not disable emit`（core/contracts 的 `noEmit` 与 server 项目引用冲突） |
| `pnpm -C packages/server build` | ❌ 失败 | 同上 + `service.test.ts` 的 `thinking` 字段缺 |

> **旧文档（`backend-dev-plan.md` / `frontend-dev-plan.md`）写"tsc 0 错 / build 0 错"是过期信息。** 2026-07-08 实测：server tsc / build **有问题**，需要单独修复（任务卡片见 [../tasks/TASK-2026-07-08-001-fix-server-tsc.md](../tasks/TASK-2026-07-08-001-fix-server-tsc.md)）。

---

## 6. 文档地图

```
.trae/documents/
├── README.md              # 文档入口
├── design/                # 产品需求（"做什么"）
│   ├── 00-product-vision.md
│   ├── 01-features.md
│   ├── 02-user-stories.md
│   ├── 03-roadmap.md     # 路线图（被产品愿景约束）
│   ├── 04-constraints.md
│   └── 05-acceptance.md
├── architecture/          # 架构 / 已落地（本文档所在）
├── tasks/                 # 任务 / 验收（"现在该做什么"）
├── frontend/              # 前端闭环
├── backend/               # 后端闭环（server + cli + core）
├── articles/              # 沉淀产物
├── rules/                 # 强制规则
└── archive/               # 临时暂存（review 后删）
```

---

## 7. 5 分钟理解路径（推荐阅读顺序）

1. 本文档（`00-overview.md`）
2. [02-data-flow.md](./02-data-flow.md) — 数据流图解
3. [03-current-state.md](./03-current-state.md) — 已落地能力清单
4. [../design/00-product-vision.md](../design/00-product-vision.md) — 产品定位
5. [../tasks/current-sprint.md](../tasks/current-sprint.md) — 当前要做什么
