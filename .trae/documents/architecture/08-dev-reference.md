# 08 · 开发参考手册

> 本文是 **AGENTS.md 的外移参考内容**：开发命令、关键概念、CLI/API 清单、常见任务模式、代码风格。
> AGENTS.md 只保留每次会话必读的规则，这些内容按需查阅即可。
>
> 入口：[AGENTS.md](../../../AGENTS.md) · 上一篇：[07-copilot-architecture.md](./07-copilot-architecture.md)

---

## 1. 本地开发命令

### 1.1 启动开发环境

```bash
# 终端 1：启动 Server（默认 http://127.0.0.1:7711）
pnpm dev:server

# 终端 2：启动 UI（默认 http://127.0.0.1:5173/）
pnpm dev:ui
```

UI 通过 Vite proxy 把 `/api/*` 转发到 server，无需关心 CORS。

### 1.2 各包独立命令

```bash
# packages/core
pnpm -C packages/core <script>

# packages/cli
pnpm -C packages/cli <script>

# packages/server
pnpm -C packages/server <script>
pnpm -C packages/server exec tsc -b --noEmit  # 类型检查
pnpm -C packages/server build                  # 构建
pnpm -C packages/server test                   # vitest

# packages/client-ui
pnpm -C packages/client-ui <script>
pnpm -C packages/client-ui exec tsc -b --noEmit
pnpm -C packages/client-ui build
```

### 1.3 测试与构建

- **测试框架**：vitest（各包均已配置）
- **类型检查**：`tsc -b --noEmit`（必须 0 错）
- **构建**：`pnpm -C packages/<pkg> build`
- **新增依赖**：必须先在 `pnpm-workspace.yaml` 检查白名单，避免触发 `minimumReleaseAge`

---

## 2. 关键概念与数据流

### 2.1 核心实体

- **Workspace**：每台机器 1 个的中心仓库 / 真源（`workspace.dir`）
  - `packages/<id>/`（dev：开发中的 skill）
  - `storage/<id>/<id>@v.tgz`（artifact：已发布的包）
- **Project**：下游消费者（任意数量）
  - `.trae/skills/<id>/`（installed：已安装的 skill）
  - `beehive-manifest.(yaml|yml|json)`（声明文件）
- **Skill**：可落地到项目目录的"文档/资源包"
- **Drift**：项目侧对已安装 skill 的本地修改（与已发布版本不一致）

### 2.2 数据流方向

```
workspace → project（install / upgrade）
project   → workspace（push）
```

> Workspace 不是 project 的父级，project 也不是 workspace 的子模块。两者**平级**。

---

## 3. CLI 命令清单

| 命令 | 作用 |
|---|---|
| `init` | 初始化 workspace |
| `create` | 在 workspace 真源中创建新 skill |
| `publish` | 把 skill 打包为 artifact |
| `install` | 从 source 装到 project |
| `upgrade` | 升级已安装 skill（drift 需先处理） |
| `uninstall` | 卸载 skill |
| `list/status/diff` | 查询状态 |
| `push` | 把 project 端的本地修改推回 workspace |
| `config` | 查看 / 修改配置 |
| `doctor` | 诊断环境与状态 |

---

## 4. Server API 端点（核心）

| 端点 | 作用 |
|---|---|
| `GET /api/health` | 健康检查 |
| `GET/POST /api/projects` | 项目管理 |
| `POST /api/projects/:id/install/prepare` | 准备安装（检查冲突） |
| `POST /api/projects/:id/install/apply` | 实际执行安装 |
| `POST /api/projects/:id/upgrade/prepare` | 准备升级 |
| `POST /api/projects/:id/upgrade/apply` | 实际执行升级 |
| `POST /api/projects/:id/push` | 推回 workspace |
| `POST /api/projects/:id/publish` | 发布 |
| `POST /api/projects/:id/uninstall` | 卸载 |
| `GET /api/workspace/...` | workspace 视角 |
| `GET/PUT /api/ai/config` | AI 配置（Copilot） |
| `POST /api/ai/chat/:conversationId` | Copilot 聊天 |
| `GET /api/ai/conversations` | 会话列表 |

> 完整 API 规范见 `packages/server/API.md`（如有）和 contracts 包。

---

## 5. 常见任务模式（How to）

### 5.1 新增一个 CLI 命令

1. 在 `packages/cli/src/commands/` 创建 `<cmd>.ts`
2. 在 `packages/cli/src/program.ts` 注册命令
3. **业务逻辑放 `packages/core/src/`，CLI 只做参数解析和调用**
4. 在 `packages/cli/src/commands/<cmd>.test.ts` 写单测
5. 更新 `packages/cli/README.md`（如有）

### 5.2 新增一个 Server API 端点

1. **先在 `packages/contracts` 定义 zod schema + 类型**
2. 在 `packages/server/src/features/<domain>/` 创建 `service.ts`（调用 core）+ `router.ts`（Express 路由）
3. 在 `packages/server/src/app.ts` 注册 router
4. **route handler 不直接操作文件系统**，必须走 service
5. 写单测（`router.test.ts` + `service.test.ts`）
6. 如果有 UI 端需要，新增 `packages/client-ui/src/services/api.ts` 方法

### 5.3 新增一个前端页面

1. 在 `packages/client-ui/src/pages/<page>/` 创建目录
2. 拆分：`index.tsx`（主页面）+ `components/`（子组件）+ `hooks/` + `utils/`
3. 状态管理：**复杂状态用 Zustand store**（参考 `copilotStore.ts`），简单状态用 `useState`
4. 写操作必须经过 `<EmptyState />` / `<ErrorBoundary />` / `<AsyncContent />` 状态治理
5. 复用 `GlassCard` / `PageHeader` / `ViewToolbar` 等共享组件
6. 遵循 `frontend-ui-components-skill/frontend-rules.md`

### 5.4 修改 Copilot 相关代码

1. **必须**先读 [07-copilot-architecture.md](./07-copilot-architecture.md)
2. 系统 prompt 修改需走 `buildTopologySegment` / `buildContextHint` 等纯函数封装
3. 新增 Tool：在 `packages/server/src/features/ai/chat/tools.ts` 注册，写 `tool()` + zod schema
4. 新增 ActionType：需更新 `packages/client-ui/src/pages/copilot/utils/action-types.ts` + 严格审批
5. 涉及 actions 的 store 变化要写 `copilotStore.test.ts` 单测
6. **流式协议**：`POST /api/ai/chat/:conversationId` 当前是 plain-text 流（v1.x 落地），`Content-Type: text/plain; charset=utf-8`
7. **超时**：已切到两段超时（`firstChunk 120s` / `idleChunk 60s`），不要回退到单一 15s

### 5.5 处理 drift

- 任何升级操作前，必须先检查 drift
- drift 处理路径：`push`（回 workspace） / `discard`（丢弃本地） / `abort`（取消）
- **绝对禁止**在升级时静默覆盖 drift
- 相关代码：`packages/core/src/skills/drift.ts`

### 5.6 调试日志

- 使用 `packages/server/src/shared/log/debug-logger.ts` 的 `debugLog` / `timeAsync` / `timeSync`
- **不要**引入 pino / winston 等新依赖（硬约束）
- 落盘位置：`<server 包根>/public/logs/debug-<date>.log`
- 敏感字段自动脱敏（`apiKey` / `Bearer ...` / `sk-...`）

---

## 6. 代码风格与约定

### 6.1 TypeScript

- 严格模式开启（`strict: true`）
- 优先使用 `unknown` + 类型守卫，少用 `any`
- 共享类型放 `packages/contracts`
- 避免循环依赖

### 6.2 测试

- 测试文件与源文件同目录：`<name>.test.ts(x)`
- 临时文件用 `packages/<pkg>/src/test-utils/temp.ts` 的 `createTempDir` / `cleanupTempDir`
- 测试前必须 0 错（`pnpm -C packages/<pkg> exec tsc -b --noEmit`）
- **核心功能必须有单测**（drift / install / upgrade / push / doctor / 各 AI service / 各 store）

### 6.3 提交信息

- 不主动 commit（除非用户明确要求）
- 提交前不强行 push
- 提交信息按现有风格：`feat: ...` / `fix: ...` / `docs: ...` / `refactor: ...`
