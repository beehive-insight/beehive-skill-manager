# AGENTS.md

> 本文件为 `beehive-skill-manager` 项目的**开发辅助指南**，供 AI 编程助手和人类开发者共同使用。
> 旨在帮助接手者快速理解项目架构、约定、硬约束、常见任务模式，从而高效、安全地参与开发。

---

## 0. 项目一句话定位

`@beehive-insight/skills` 是一个 **本地 Skill 管理器**：

- 核心（`packages/core`）是唯一事实来源，所有写操作都在此实现
- CLI（`packages/cli`）+ Server（`packages/server`）+ Client UI（`packages/client-ui`）均**复用** Core
- 目标：让 skill 可集中管理（私有可控）、可分发给项目（`.trae/skills/<id>/`），且**drift 不静默覆盖**

> ⚠️ 任何"绕过 Core 自己写文件 / 自己解析 manifest / 自己实现 drift 判定"的 PR 都会被打回。

> 📚 **完整文档体系**：[`.trae/documents/`](./.trae/documents/)
> 5 分钟看懂项目：[`.trae/documents/architecture/00-overview.md`](./.trae/documents/architecture/00-overview.md)
> 当前要做什么：[`.trae/documents/tasks/current-sprint.md`](./.trae/documents/tasks/current-sprint.md)
> 产品愿景：[`.trae/documents/design/00-product-vision.md`](./.trae/documents/design/00-product-vision.md)

> 🤖 **AI 助手必读**：接手第一步加载 [`ai-work-discipline`](./.trae/skills/ai-work-discipline/SKILL.md) skill。
> 规则是：任务对齐五问 → 一次到位 → 不发散 → 不越权 → 跑题立刻停。

---

## 0.1 当前 Baseline（2026-07-08 实测）

| 项                                                | 状态                                                                                                         |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `pnpm -C packages/server exec vitest run`         | ✅ **16 files / 240 / 240 passed**                                                                           |
| `pnpm -C packages/client-ui exec vitest run`      | ✅ **2 files / 19 / 19 passed**                                                                              |
| `pnpm -C packages/client-ui exec tsc -b --noEmit` | ✅ 0 错                                                                                                      |
| `pnpm -C packages/client-ui build`                | ✅ 通过（chunk warning）                                                                                     |
| `pnpm -C packages/core exec tsc -b --noEmit`      | ✅ 0 错                                                                                                      |
| `pnpm -C packages/contracts exec tsc -b --noEmit` | ✅ 0 错                                                                                                      |
| `pnpm -C packages/cli exec tsc -b --noEmit`       | ✅ 0 错                                                                                                      |
| `pnpm -C packages/server exec tsc -b --noEmit`    | ❌ **2 个 TS6310 错误**（待 [TASK-001](./.trae/documents/tasks/TASK-2026-07-08-001-fix-server-tsc.md) 修复） |
| `pnpm -C packages/server build`                   | ❌ 失败（同上）                                                                                              |

> 详细：[`.trae/documents/architecture/03-current-state.md`](./.trae/documents/architecture/03-current-state.md)

---

## 1. 仓库结构（必背）

```
beehive-skill-manager/
├── packages/
│   ├── core/            # 唯一事实来源：drift、install/upgrade/uninstall、push、doctor
│   ├── cli/             # beehive-skill 命令入口（src/commands/）
│   ├── server/          # 本地 HTTP API（/api/*），给 client-ui 用
│   ├── client-ui/       # React + antd + TailwindCSS 的管理端
│   └── contracts/       # Server ↔ UI 的类型契约（共享 types）
├── .trae/
│   ├── documents/       # 设计 / 计划 / 文档
│   ├── rules/           # 强制规则（safe-rule.md 等）
│   └── skills/          # 自研 skills（frontend-ui-components-skill / ai-work-discipline）
├── pnpm-workspace.yaml  # pnpm monorepo 配置
└── package.json         # 顶层脚本：dev:ui / dev:server
```

### 1.1 包职责边界

| 包          | 职责                               | 禁止                                                         |
| ----------- | ---------------------------------- | ------------------------------------------------------------ |
| `core`      | 业务逻辑、drift 判定、文件操作     | 依赖 React、antd、HTTP 框架                                  |
| `cli`       | 命令解析、参数校验、调用 core      | 引入新的 HTTP 框架、引入 React                               |
| `server`    | Express 路由、参数校验、调用 core  | 在 route handler 中直接操作文件系统（必须走 service → core） |
| `client-ui` | UI 渲染、用户交互、调用 server API | 引入 node-only 的 fs / path 模块                             |
| `contracts` | 共享 types、zod schema             | 包含业务逻辑                                                 |

---

## 2. 硬约束（绝对不可违反）

### 2.1 来自 `.trae/rules/safe-rule.md`

- 🚫 禁止读取 / 展示任何 API key、token、password、secret、private key
- 🚫 禁止读取 `.env`、`.env.*`、`credentials.json` 等敏感文件
- 🚫 禁止在代码、提交信息、错误信息中输出完整密钥串（必要时使用脱敏占位符）
- 🚫 禁止将敏感信息回显到聊天记录

### 2.2 来自设计文档（`.trae/documents/design/design.md`）

- **Core 为准**：CLI 与管理端共享同一套 Core 逻辑，**禁止**在 UI / CLI 中独立实现"创作源"写路径
- **drift 不静默覆盖**：本地对已安装 skill 的修改必须显式处理（`push` / discard / abort）
- **安全默认**：
  - 敏感配置（token/内网地址）**不得在代码中提供默认值**
  - 默认**不启用**任何公网下载源
  - 仅允许显式配置的本地 source（workspace / dir）参与 install/upgrade
- **统一版本（lockedstep）**：所有 `@beehive-insight/skill-*` 在一次 release 中使用同一个版本号

### 2.3 来自 Copilot 设计（`.trae/documents/design/agent-copilot-design.md`）

如修改 Copilot 相关代码，必须遵守：

- **绝不静默执行**：所有写操作必须由用户显式确认
- **ActionType 是封闭枚举**：6 种（`execute_install` / `execute_upgrade` / `execute_push` / `execute_publish` / `execute_uninstall` / `request_clarification`），新增需要严格审批
- **Tool 的 execute 函数**：必须直接调用 service 层，**禁止**通过 HTTP fetch 自调用本机 API
- **AI 网关强制使用 Vercel AI SDK** + `@ai-sdk/openai`，禁止手写 fetch

### 2.4 来自 `.trae/skills/frontend-ui-components-skill/frontend-rules.md`

前端代码需遵守 UI 组件规则（Ant Design 等），如在 `packages/client-ui` 中改动需 review 该规则。

### 2.5 依赖管理约束（来自 `pnpm-workspace.yaml`）

- 锁定特定版本的依赖（已通过 `minimumReleaseAgeExclude` 锁定）：
  - `vite@8.0.14`
  - `@ai-sdk/gateway@3.0.133`
  - `@ai-sdk/openai@3.0.72`
  - `@ai-sdk/provider-utils@4.0.30`
  - `ai@6.0.207`
- **禁止随意升级/降级**这些版本（会触发 `minimumReleaseAge` 检查失败）
- `git-checks: false`（pnpm 不会强制检查 git 状态）
- `esbuild` 允许构建脚本运行

---

## 3. 开发命令、概念清单、API 表

> **已外移**到 [`.trae/documents/architecture/08-dev-reference.md`](./.trae/documents/architecture/08-dev-reference.md)。
>
> 包含：本地开发命令 / 关键概念（Workspace/Project/Skill/Drift）/ 数据流 / CLI 命令清单 / Server API 端点 / 代码风格与约定。
>
> 按需查阅，不占每次会话上下文。

---

## 5. 常见任务模式（How to）

> **已外移**到 [`.trae/documents/architecture/08-dev-reference.md §5`](./.trae/documents/architecture/08-dev-reference.md)。
>
> 包含：新增 CLI 命令 / 新增 Server API / 新增前端页面 / 修改 Copilot / 处理 drift / 调试日志。
>
> 按需查阅，不占每次会话上下文。

### 5.7 AI 助手工作纪律

> 🤖 **接手第一步**：加载 [`ai-work-discipline`](./.trae/skills/ai-work-discipline/SKILL.md) skill。
>
> 核心规则：任务对齐五问 → 一次到位 → 不发散 → 不越权 → 跑题立刻停。
> 详细规则（禁止行为 / 自驱范围 / 必须停下问 / 汇报格式）见 skill 文档。

---

## 6. 代码风格与约定

> **已外移**到 [`.trae/documents/architecture/08-dev-reference.md §6`](./.trae/documents/architecture/08-dev-reference.md)。
>
> 包含：TypeScript 约定 / 测试规范 / 提交信息风格。

---

## 7. 文档体系（按需查阅）

| 文档                                                                                                         | 何时读                             |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| [`.trae/documents/design/design.md`](./.trae/documents/design/design.md)                                     | 必读，**项目圣经**，先建立全局认知 |
| [`.trae/documents/design/agent-copilot-design.md`](./.trae/documents/design/agent-copilot-design.md)         | 修改 Copilot 前必读                |
| [`.trae/documents/plans/agent-copilot-plan.md`](./.trae/documents/plans/agent-copilot-plan.md)               | Copilot 开发计划与实施日志         |
| [`.trae/documents/plans/agent-handoff-prompt.md`](./.trae/documents/plans/agent-handoff-prompt.md)           | 接手者交接指南                     |
| [`.trae/documents/plans/backend-dev-plan.md`](./.trae/documents/plans/backend-dev-plan.md)                   | CLI / Core / Server 阶段计划       |
| [`.trae/documents/plans/frontend-dev-plan.md`](./.trae/documents/plans/frontend-dev-plan.md)                 | Client UI 阶段计划                 |
| [`.trae/documents/frontend/client-ui-design.md`](./.trae/documents/frontend/client-ui-design.md)             | 前端技术方案                       |
| [`.trae/documents/backend/config-spec.md`](./.trae/documents/backend/config-spec.md)                         | 配置层级、优先级、schema           |
| [`.trae/rules/safe-rule.md`](./.trae/rules/safe-rule.md)                                                     | 必读，**安全规则**                 |
| [`.trae/skills/frontend-ui-components-skill/SKILL.md`](./.trae/skills/frontend-ui-components-skill/SKILL.md) | 前端 UI 组件规则                   |

---

## 8. Windows 优先注意事项

- 路径分隔符：使用 `path.posix` 处理跨平台、避免 `path.resolve` 在 Windows 上的反斜杠
- 临时目录：使用 `os.tmpdir()` + `fs.mkdtemp`
- shell 命令：避免 bash-only 语法，PowerShell 兼容
- 行尾：CRLF / LF 混用需保持现有文件风格（不要全局改行尾）

---

## 9. 紧急兜底：遇到不确定怎么办

1. **先看测试**：`<pkg>/src/**/*.test.ts` 是最好的"使用文档"
2. **看 contracts**：`packages/contracts/src/index.ts` 告诉你 Server ↔ UI 的类型契约
3. **看 design.md**：产品决策的"为什么"都在这里
4. **看 plan.md**：当前已落地什么、下一步是什么
5. **不要瞎猜**：drift / 配置合并 / 版本判定 等核心逻辑容易踩坑，**不确定时优先复用 core 已有函数**
6. **不破坏现有安全链路**：drift 静默覆盖、新增未审批的 ActionType、新增 npm dep 都需要走审批
7. **🤖 AI 助手**：不确定时**先**对照 [`ai-work-discipline`](./.trae/skills/ai-work-discipline/SKILL.md) skill 的五问与决策树，**再**决定问 / 做 / 停。

---

## 10. 后续扩展位

> **所有"未来要做"的内容已收敛到路线图文档，不再在本文件重复**。
> 详见 [`.trae/documents/design/03-roadmap.md`](./.trae/documents/design/03-roadmap.md) 和 [`.trae/documents/tasks/backlog.md`](./.trae/documents/tasks/backlog.md)。

**快速参考**：

- **L5 架构层**：ToolRegistry 工具数 > 10 时，引入元工具 + 意图路由标准化协议
- **L3 成长层**：Skill-as-Agent（业务明确提"与具体 skill 对话"时启动）
- **Phase 4 体验优化**：流中断重连、ActionCard 二级确认细化、ActionType 协议版本化
- **新的 source 类型**（registry / 远端）：参考 [`.trae/documents/design/03-roadmap.md §3.1`](./.trae/documents/design/03-roadmap.md)
