# 01 · Monorepo 包结构与职责边界

> 本文是 `00-overview.md §2` 的展开。每个包对外的接口、依赖方向、禁止事项。

---

## 1. 依赖方向（强约束）

```
                   ┌──────────────┐
                   │  contracts   │  ← 仅 types / zod schema
                   └──────┬───────┘
                          │ types
        ┌─────────────────┼─────────────────┐
        │                 │                 │
        ▼                 ▼                 ▼
   ┌─────────┐      ┌──────────┐     ┌────────────┐
   │  core   │ ←── │   cli    │     │  client-ui │
   │         │ ←── │          │     │            │
   └────┬────┘     └──────────┘     └─────┬──────┘
        │ types                             │ http
        ▼                                   ▼
   ┌──────────┐                       ┌──────────┐
   │  server  │ ←─────────────────── │ client-ui │
   └──────────┘                       └──────────┘
        │
        └─→ core（同上）
```

**规则**：
- `core` 不依赖任何包
- `cli` 依赖 `core`（业务逻辑调用）
- `server` 依赖 `core`（service → core）
- `client-ui` 依赖 `contracts`（types），通过 HTTP 调用 `server`
- `contracts` 是叶子节点

---

## 2. 各包详解

### 2.1 `packages/core`

**职责**：业务逻辑、drift 判定、文件操作

**目录骨架**（基于 2026-07-08 实测）：

```
core/src/
├── index.ts                          # 公共导出
├── types.ts                          # 核心类型
├── skills/
│   ├── decl.ts                       # beehive-skill.json 解析
│   ├── spec.ts                       # schema 校验
│   ├── meta.ts                       # 元数据读写
│   ├── scan.ts                       # skill 目录扫描
│   ├── layout.ts                     # skill 目录布局
│   ├── drift.ts                      # drift 检测（关键不变式）
│   ├── hash.ts                       # 内容 hash
│   ├── version.ts                    # 版本管理
│   └── baseline.ts                   # 基准对比
├── sources/
│   ├── workspace.ts                  # workspace 源
│   ├── dir.ts                        # 本地目录源
│   ├── artifact.ts                   # tarball 源
│   ├── pack.ts                       # 打包
│   └── pack-files.ts                 # 打包文件
├── installer/
│   ├── extract.ts                    # artifact 解压
│   ├── install-files.ts              # 文件安装
│   └── uninstall.ts                  # 卸载
├── workspace/
│   ├── push.ts                       # project → workspace
│   ├── sync.ts                       # 状态同步
│   ├── storage.ts                    # artifact 存储
│   └── template.ts                   # skill 模板
├── manifest/
│   ├── project.ts                    # project manifest
│   └── state.ts                      # project state（drift 记录）
├── config/
│   ├── service.ts                    # 配置读写
│   ├── yaml.ts                       # YAML 解析
│   ├── constants.ts                  # 常量
│   ├── defaults.ts                   # 默认值
│   └── env.ts                        # 环境变量
├── services/
│   └── doctor.ts                     # 环境诊断
├── utils/                            # 工具
└── test-utils/
    └── temp.ts                       # 测试用临时目录
```

**禁止**：
- 依赖 React、antd、HTTP 框架
- 直接读 `process.env` 读取敏感配置（应走 `config/env.ts`）
- 引入新的网络依赖

---

### 2.2 `packages/cli`

**职责**：命令解析、参数校验、调用 core

**目录骨架**：

```
cli/src/
├── index.ts                          # 入口
├── program.ts                        # 命令注册
└── commands/
    ├── init.ts
    ├── create.ts
    ├── publish.ts
    ├── install.ts
    ├── upgrade.ts
    ├── uninstall.ts
    ├── list.ts
    ├── status.ts
    ├── diff.ts
    ├── push.ts
    ├── config.ts
    └── doctor.ts
```

**禁止**：
- 引入新的 HTTP 框架
- 引入 React
- 跳过 core 直接操作文件系统

---

### 2.3 `packages/server`

**职责**：Express 路由、参数校验、调用 core

**目录骨架**：

```
server/src/
├── app.ts                            # Express 应用
├── features/
│   ├── projects/                     # /api/projects/*
│   │   ├── router.ts
│   │   └── service.ts
│   ├── workspace/                    # /api/workspace/*
│   │   ├── router.ts
│   │   └── service.ts
│   └── ai/
│       ├── chat/                     # /api/ai/chat/*
│       │   ├── router.ts
│       │   ├── service.ts            # 包含 buildTopologySegment / buildContextHint
│       │   ├── tools.ts              # ToolRegistry
│       │   ├── snapshot.ts           # context 快照（含 sha256 并发）
│       │   ├── provider.ts           # AI SDK provider
│       │   └── stream-timeout.ts     # 分段超时（firstChunk 120s / idle 60s）
│       ├── config/                   # /api/ai/config
│       │   ├── router.ts
│       │   └── service.ts
│       ├── conversations/            # /api/ai/conversations
│       │   ├── router.ts
│       │   └── service.ts
│       └── model-validate/           # /api/ai/model-validate（只读）
│           ├── router.ts
│           └── service.ts
└── shared/
    └── log/
        └── debug-logger.ts           # debugLog / timeAsync / timeSync
```

**禁止**：
- 在 route handler 中直接操作文件系统（必须走 service → core）
- 引入 pino / winston 等新日志库（用 `shared/log/debug-logger.ts`）
- 工具的 execute 函数通过 HTTP fetch 自调用本机 API（必须直接调用 service 层）

---

### 2.4 `packages/client-ui`

**职责**：UI 渲染、用户交互、调用 server API

**目录骨架**（概要）：

```
client-ui/src/
├── pages/
│   ├── copilot/                      # Copilot 页面（含 ai-config-modal 等）
│   ├── projects/                     # 项目管理
│   ├── workspace/                    # workspace 视图
│   └── ...
├── components/                       # 复用组件（GlassCard / PageHeader / ViewToolbar）
├── stores/                           # Zustand stores
│   └── copilotStore.ts
├── services/
│   └── api.ts                        # API 调用封装
└── hooks/
```

**禁止**：
- 引入 node-only 的 fs / path 模块
- 直接调用 core（必须经 server）
- 复杂状态不用 useState（应用 Zustand store）

**复用约定**：见 `frontend/components.md`（[../frontend/components.md](../frontend/components.md)）

---

### 2.5 `packages/contracts`

**职责**：共享 types、zod schema

**特点**：
- 叶子节点，不依赖其它业务包
- Server / Client UI 都引用
- CLI / Core 不引用（core 维护自己的 types.ts）

**目录骨架**：

```
contracts/src/
└── index.ts                          # 所有公开 types（ProjectRef / SkillSummary / ...）
```

**禁止**：
- 包含业务逻辑
- 包含运行时依赖（纯 types）

---

## 3. 新增代码的路径指引

| 我要做... | 在哪做 | 禁止 |
|---|---|---|
| 新增 CLI 命令 | `cli/src/commands/<cmd>.ts` + 注册到 `program.ts` | 不要在 cli 写业务逻辑，放 core |
| 新增 Server API | `server/src/features/<domain>/{router,service}.ts` + contracts 加 schema | route handler 不要碰 fs |
| 新增 Core 业务能力 | `core/src/<domain>/` | 不要绕过 core 写文件 |
| 新增前端页面 | `client-ui/src/pages/<page>/` | 不要 import node-only |
| 新增共享类型 | `contracts/src/index.ts` | 不要放业务逻辑 |
| 新增 Copilot Tool | `server/src/features/ai/chat/tools.ts` | 必须在 `tools.ts` 注册，execute 直接调 service |

---

## 4. 依赖白名单（来自 `pnpm-workspace.yaml`）

**禁止随意升降级**（会触发 `minimumReleaseAge` 检查失败）：

- `vite@8.0.14`
- `@ai-sdk/gateway@3.0.133`
- `@ai-sdk/openai@3.0.72`
- `@ai-sdk/provider-utils@4.0.30`
- `ai@6.0.207`

**允许**：`esbuild` 可运行构建脚本；`git-checks: false`（pnpm 不强制 git 状态）

**新增依赖**：先在 `pnpm-workspace.yaml` 检查白名单 + `.trae/rules/safe-rule.md` 是否允许。
