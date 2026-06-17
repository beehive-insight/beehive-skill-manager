# 📚 Beehive Skill Manager · 文档体系

> 本目录是 `@beehive-insight/skills` 项目的**唯一文档入口**。
> 任何接手者（含 AI 助手）从这里开始。

---

## 🚀 5 分钟理解项目

1. **产品定位** → [design/00-product-vision.md](./design/00-product-vision.md)
2. **架构总览** → [architecture/00-overview.md](./architecture/00-overview.md)
3. **数据流** → [architecture/02-data-flow.md](./architecture/02-data-flow.md)
4. **当前能力** → [architecture/03-current-state.md](./architecture/03-current-state.md)
5. **当前要做什么** → [tasks/current-sprint.md](./tasks/current-sprint.md)

---

## 📂 目录结构

```
documents/
├── design/                # 🎯 产品需求（"做什么"）
│   ├── 00-product-vision.md
│   ├── 01-features.md
│   ├── 02-user-stories.md
│   ├── 03-roadmap.md
│   ├── 04-constraints.md
│   └── 05-acceptance.md
│
├── architecture/          # 🏗️ 架构 / 已落地（"怎么做 / 已做了什么"）
│   ├── 00-overview.md
│   ├── 01-monorepo-layout.md
│   ├── 02-data-flow.md
│   ├── 03-current-state.md
│   ├── 04-api-surface.md
│   ├── 05-key-mechanisms.md
│   ├── 06-server-architecture.md
│   └── 07-copilot-architecture.md
│
├── tasks/                 # ✅ 任务 / 验收（"现在该做什么"）
│   ├── README.md
│   ├── current-sprint.md
│   ├── backlog.md
│   ├── templates/
│   │   └── task-template.md
│   ├── TASK-2026-07-08-001-fix-server-tsc.md
│   ├── TASK-2026-07-08-003-http-source-spike.md
│   └── done/              # 已完成归档（按月）
│       └── 2026-07/
│           └── TASK-2026-07-08-002-doc-converge.md
│
├── frontend/              # 🎨 前端闭环
│   ├── client-ui-design.md
│   ├── components.md
│   └── current-state.md
│
├── backend/               # ⚙️ 后端闭环（server + cli + core）
│   ├── config-spec.md
│   ├── cli-commands.md
│   ├── server-api.md
│   ├── core-mechanisms.md
│   └── current-state.md
│
├── articles/              # 📝 沉淀产物（Copilot 五张图等）
│
├── rules/                 # 🚨 强制规则
│   └── safe-rule.md
│
└── archive/               # 🗄️ 临时暂存（review 后删除）
    ├── 2026-Q1-Q2/        # 旧 plan / 旧 design
    └── changelog/         # 旧 design 原文
```

---

## 🧭 按角色查文档

| 我是... | 先读 |
|---|---|
| **新接手者** | [architecture/00-overview.md](./architecture/00-overview.md) → [design/00-product-vision.md](./design/00-product-vision.md) |
| **AI 助手** | [tasks/current-sprint.md](./tasks/current-sprint.md) → 任务卡片 → 关联 architecture 文档 |
| **产品 / 架构师** | [design/](./design/) 全套 |
| **前端开发** | [frontend/](./frontend/) 全套 + [architecture/04-api-surface.md §2.4](./architecture/04-api-surface.md) |
| **后端开发** | [backend/](./backend/) 全套 + [architecture/04-api-surface.md §2.1-2.3](./architecture/04-api-surface.md) |
| **Copilot 开发** | [architecture/07-copilot-architecture.md](./architecture/07-copilot-architecture.md) |
| **发版前** | [architecture/03-current-state.md §3](./architecture/03-current-state.md) + [design/05-acceptance.md](./design/05-acceptance.md) |

---

## 📊 当前基线（2026-07-08）

| 项 | 状态 |
|---|---|
| `pnpm -C packages/server exec vitest run` | ✅ 16 files / 240 / 240 passed |
| `pnpm -C packages/client-ui exec vitest run` | ✅ 2 files / 19 / 19 passed |
| `pnpm -C packages/client-ui exec tsc -b --noEmit` | ✅ 0 错 |
| `pnpm -C packages/core exec tsc -b --noEmit` | ✅ 0 错 |
| `pnpm -C packages/contracts exec tsc -b --noEmit` | ✅ 0 错 |
| `pnpm -C packages/cli exec tsc -b --noEmit` | ✅ 0 错 |
| `pnpm -C packages/server exec tsc -b --noEmit` | ❌ 2 个 TS6310 错误（待修） |
| `pnpm -C packages/server build` | ❌ 失败（待修） |

> 详细：[architecture/03-current-state.md §3](./architecture/03-current-state.md)
> 修复任务：[tasks/TASK-2026-07-08-001-fix-server-tsc.md](./tasks/TASK-2026-07-08-001-fix-server-tsc.md)

---

## 🚨 硬约束

> 任何修改前必读：[design/04-constraints.md](./design/04-constraints.md) + [architecture/05-key-mechanisms.md](./architecture/05-key-mechanisms.md) + [rules/safe-rule.md](./rules/safe-rule.md)

- 🚫 **不绕过 Core 写文件**
- 🚫 **不静默覆盖 drift**
- 🚫 **不静默执行写操作**
- 🚫 **不写死 API key / 内网地址**
- 🚫 **不引入未在白名单的依赖**
- 🚫 **不引入新的 HTTP 框架 / 日志库**
- 🚫 **不引入未审批的 ActionType**

---

## 🔗 外部参考

- [Vercel Labs `skills`](https://github.com/vercel-labs/skills)（V2.x 借鉴来源）
- [AGENTS.md](../../AGENTS.md)（项目根，含硬约束 + 当前 baseline）

---

## 📜 历史

- **2026-07-08**：完成文档体系收敛（R0-R7）。所有旧 plan/design 归档到 `archive/2026-Q1-Q2/`。
- 详细 changelog：`archive/changelog/`
