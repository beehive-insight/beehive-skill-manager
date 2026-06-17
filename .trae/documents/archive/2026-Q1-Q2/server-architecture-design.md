# Server 内部架构设计

> 本文档定义 `packages/server` 的内部分层约定，作为后续重构与新模块开发的**权威依据**。
> 任何与代码现状冲突的描述均以代码为准并在本文档同步修订。

## 0. 变更原因与目标

### 0.1 现状问题（截至 2026-06-23）

`packages/server/src/` 同时存在 **4 套互不一致的组织哲学**：

| 目录 | 组织哲学 | 典型问题 |
|---|---|---|
| `routes/` | "按 URL 前缀分组" | `projects.ts` 是 thin router 委托 `ops/`；`workspace.ts` 是 fat router 直接 import Core 写业务逻辑 |
| `ops/` | "按操作动词分组" | 只服务 `routes/projects.ts` 一个 URL 前缀，独立成目录缺乏归属 |
| `store/` | "按持久化抽象分组" | 跨 `routes/projects.ts` 和 `ai/` 共用，但位置在 routes 同级，归属不清 |
| `projects.ts`（顶层） | "孤儿 service" | 与 `routes/projects.ts` 同名，被两个不同层引用，命名冲突 |
| `ai/` | "按特性模块自洽" | route + service + schema + 工具注册齐全，是 5 套里**唯一清晰的** |

**后果**：改 `routes/workspace.ts` 时不知道该"内联逻辑"还是"抽 ops"；新增特性模块时容易复制 `routes/` 的混乱。

### 0.2 目标

1. `server/src/` 收敛为 **特性模块（feature module）+ shared/middleware** 三段式
2. Router 写法统一为 **Router-as-a-Class + 静态 `setup(app)`**（详见 §2）
3. Service 按 **是否有状态** 区分 class / functions（详见 §3）
4. `app.ts` 不再硬编码任何 URL 前缀（详见 §4）

### 0.3 非目标

- ❌ **不引入 NestJS / inversify 等 DI 框架**：项目保持轻量
- ❌ **不修改 `packages/core` / `packages/contracts` 接口**：Server 内部重构不向上游渗透
- ❌ **不修改任何对外 HTTP API**：URL 路径、请求体、响应体保持兼容

## 1. 目录结构

### 1.1 目标形态

```
server/src/
├── app.ts                              // 路由注册入口（仅调用 XxxRouter.setup(app)）
├── index.ts                            // 启动入口（不变）
├── middleware/                         // 全局横切（保留：cors / error）
├── shared/                             // 跨特性共享
│   ├── http.ts                         // isPlainObject / badRequest / respondWorkspaceDirMissing
│   ├── validation.ts                   // validateSkillId / validateVersion / escapeRegExp
│   ├── workspace.ts                    // loadWorkspaceDirFromCwd / loadWorkspaceConfig
│   └── store/                          // 持久化抽象（unstorage 封装）
│       ├── index.ts
│       ├── paths.ts
│       ├── projects.ts
│       └── storage.ts
└── features/                           // 特性模块（每个特性自洽）
    ├── projects/
    │   ├── projects-router.ts          // URL 前缀：/api/projects
    │   ├── projects-service.ts         // buildProjectSummary / runDoctor 等（来自 src/projects.ts）
    │   ├── install.ts                  // 来自 src/ops/install.ts（prepare / apply）
    │   ├── upgrade.ts                  // 来自 src/ops/upgrade.ts
    │   ├── uninstall.ts                // 来自 src/ops/uninstall.ts
    │   ├── push.ts                     // 来自 src/ops/push.ts
    │   └── common.ts                   // 来自 src/ops/common.ts（仅本特性内共享）
    ├── workspace/
    │   ├── workspace-router.ts         // URL 前缀：/api/workspace
    │   ├── workspace-scan-service.ts   // 拆自原 routes/workspace.ts：scanPackages / listSkills / docs
    │   ├── workspace-pack-service.ts   // 拆自原 routes/workspace.ts：pack tgz / publish / import
    │   └── workspace-content-service.ts// 拆自原 routes/workspace.ts：contentHash / decl 读写
    └── ai/                             // 已经在 modules/ 形态，按本文档进一步细化
        ├── chat/                       // chat 路由 + service 集合（plain-text 流 + 分段超时）
        │   ├── router.ts               // URL 前缀：/api/ai/chat
        │   ├── service.ts              // system prompt + 流循环 + 分段超时（stream-timeout）
        │   ├── snapshot.ts             // workspace snapshot 构建 / render / keywords 优先级
        │   ├── tools.ts                // 6 个 L2 工具的 ToolRegistry（listInstalledSkills 内置此处）
        │   ├── provider.ts             // provider 适配（createOpenAI + streamText）
        │   └── stream-timeout.ts       // 纯异步生成器 + StreamChunkTimeoutError
        ├── config/                     // AI 配置（保留 GET/PUT 接口）
        │   ├── router.ts               // URL 前缀：/api/ai/config
        │   └── service.ts              // AIConfigSchema + load/save/mask
        ├── conversations/              // 会话持久化
        │   ├── router.ts               // URL 前缀：/api/ai/conversations
        │   └── store.ts                // unstorage 持久化（拆自原 conversations-route.ts）
        ├── model-validate/             // 模型测试（只读 server-side）
        │   ├── router.ts               // URL 前缀：/api/ai/model-validate
        │   └── service.ts              // validateAIModel（不回显 apiKey）
        ├── tools/                      // 5 个 L2 service
        │   ├── maintenance-summary-service.ts
        │   ├── read-skill-doc-service.ts
        │   ├── get-skill-versions-service.ts
        │   ├── list-workspace-skills-service.ts
        │   └── search-skills-service.ts
        └── index.ts                    // barrel（暴露 AIChatRouter / AIConfigRouter / AIConversationsRouter / AIModelValidateRouter）
```

### 1.2 目录命名约束

| 命名 | 规则 | 示例 |
|---|---|---|
| 特性模块目录 | 单数特性名（小写、kebab-case） | `workspace` / `projects` / `ai` |
| Router 文件 | `<feature>-router.ts` | `workspace-router.ts` |
| Service 文件 | `<feature>-<concern>-service.ts` 或 `<feature>-service.ts` | `workspace-scan-service.ts` |
| 动词操作 | 保持动词文件名（不加 -service 后缀） | `install.ts` / `push.ts` |
| 共享 utility | 按关注点命名（不加 -service） | `validation.ts` / `http.ts` |

### 1.3 迁移映射表（旧 → 新）

| 旧路径 | 新路径 | 备注 |
|---|---|---|
| `src/routes/_utils.ts` | `src/shared/{http,validation,workspace}.ts` | 按关注点拆分 |
| `src/routes/projects.ts` | `src/features/projects/projects-router.ts` | thin router |
| `src/ops/install.ts` | `src/features/projects/install.ts` | prepare/apply |
| `src/ops/upgrade.ts` | `src/features/projects/upgrade.ts` | prepare/apply |
| `src/ops/uninstall.ts` | `src/features/projects/uninstall.ts` | apply |
| `src/ops/push.ts` | `src/features/projects/push.ts` | apply |
| `src/ops/common.ts` | `src/features/projects/common.ts` | 仅 projects 内部共享 |
| `src/projects.ts`（顶层） | `src/features/projects/projects-service.ts` | 重新定位为 projects service |
| `src/routes/workspace.ts` | `src/features/workspace/workspace-router.ts` + 多个 service 文件 | 拆出 service |
| `src/store/index.ts` | `src/shared/store/index.ts` | 跨特性共享 |
| `src/store/paths.ts` | `src/shared/store/paths.ts` | |
| `src/store/projects.ts` | `src/shared/store/projects.ts` | |
| `src/store/storage.ts` | `src/shared/store/storage.ts` | |
| `src/ai/index.ts` | `src/features/ai/index.ts`（barrel） | 仅改路径 |
| `src/ai/config.ts` | `src/features/ai/ai-config-service.ts` | 改名避让 router 同名 |
| `src/ai/config-route.ts` | `src/features/ai/ai-config-router.ts` | 改名统一后缀 |
| `src/ai/chat.ts` | `src/features/ai/ai-chat-router.ts` + `ai-chat-service.ts` | 拆 route + service |
| `src/ai/conversations-route.ts` | `src/features/ai/ai-conversations-router.ts` + `ai-conversations-store.ts` | 拆 route + store |
| `src/ai/provider.ts` | `src/features/ai/provider.ts` | 仅改路径 |
| `src/ai/snapshot.ts` | `src/features/ai/snapshot.ts` | |
| `src/ai/tools.ts` | `src/features/ai/tools.ts` | |

### 1.4 不动的部分

- `src/index.ts`：启动入口
- `src/middleware/{cors,error}.ts`：全局横切
- `src/app.test.ts`：既有单测（迁移 Router 时同步更新 import 路径）
- 所有 `packages/core` / `packages/contracts` / `packages/cli` / `packages/client-ui` 代码

## 2. Router 写法约定（Router-as-a-Class）

### 2.1 形态

每个特性有**唯一一个 Router 类**：

- 提供 **静态方法 `setup(app)`**：注册入口，内部完成 service 实例化 + 路由绑定 + `app.use`
- **URL 前缀直接写在 `setup()` 里**（不抽常量）：只此一处使用，提常量无收益
- 提供 **实例构造器**：接受 `(router, services)`，用于**测试时绕过 `setup()`**
- Handler **必须用 class field** 形式：避免 `this` 丢失，无需 `.bind(this)` 或箭头包回调
- 不继承任何 `BaseRouter`：遵循 composition over inheritance

### 2.2 模板代码

```ts
// features/workspace/workspace-router.ts
import express, { Router, type Request, type Response, type NextFunction } from "express";
import { WorkspaceScanService } from "./workspace-scan-service.js";
import { WorkspacePackService } from "./workspace-pack-service.js";

export class WorkspaceRouter {
  // ✅ Service 实例化集中在 setup() 入口
  private static createServices() {
    return {
      scan: new WorkspaceScanService(),
      pack: new WorkspacePackService()
    };
  }

  /**
   * 注册入口。app.ts 仅调用此方法，不感知 URL 前缀或 service 实例化。
   * URL 前缀直接写在这里——它是 Router 的内部细节，不是需要命名复用的常量。
   */
  static setup(app: express.Express): void {
    const router = Router();
    const services = this.createServices();
    const instance = new WorkspaceRouter(router, services);
    instance.registerRoutes();
    app.use("/api/workspace", router);
  }

  /**
   * 构造器接受 router 与 services（可注入 mock），
   * 测试时可绕过 setup() 直接 new。
   */
  constructor(
    private readonly router: Router,
    private readonly services: ReturnType<typeof WorkspaceRouter.createServices>
  ) {}

  private registerRoutes(): void {
    this.router.get("/summary", this.handleSummary);
    this.router.get("/skills", this.handleListSkills);
  }

  // ✅ Handler 是 class field（箭头函数形式），传引用时 this 自动绑定
  private handleSummary = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const result = await this.services.scan.summarize();
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  private handleListSkills = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const result = await this.services.scan.listSkills();
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };
}
```

### 2.3 关键规则

| 规则 | 理由 |
|---|---|
| **handler 必须是 class field**（不是方法） | class field 形式天然是箭头函数，传引用时 `this` 不丢失 |
| **handler 内显式 `try/catch + next(err)`** | Express 5 已原生支持 async throw，但显式 `next(err)` 便于中间件注入追踪 ID / 业务错误分类 |
| ~~**`BASE_URL` 必须 private static`**~~ | ❌ 已删除：URL 只在 `setup()` 用一次，提常量是过度设计；直接 inline 在 `app.use()` 里 |
| **Service 实例化集中在 `createServices()`** | 避免散落 `new XxxService()` 在多处；测试时可整体替换 |
| **构造器接受 `(router, services)`** | 单一职责：Router 只关心"路由 + handler 编排"，不关心 service 怎么 new |
| **`app.use("/api/xxx", router)` 在 `setup()` 内** | `app.ts` 不出现 URL 字符串，URL 前缀直接 inline 在 setup 内 |
| **不继承 `BaseRouter`** | 模板方法会反过来约束 Router 的形态；3 行相似代码 < 1 个过早抽象 |

### 2.4 反模式（禁止）

- ❌ `extends BaseRouter`：模板方法约束过强，扩展点被锁死
- ❌ `router.get("/x", this.handleX.bind(this))`：`bind` 是 noise，class field 已解决
- ❌ `router.get("/x", (req, res) => this.handleX(req, res))`：外层包装，class field 更简洁
- ❌ 在 Router 类里直接 `import { ... } from "@beehive-insight/skills-core"`：必须经 Service 间接依赖 Core
- ❌ `static handleX = async (...) => {...}`：handler 必须是实例字段，不应是静态方法
- ❌ 在 `app.ts` 写 `app.use("/api/xxx", router)`：URL 前缀必须封装在 Router 类内

### 2.5 PoC 经验（Step 1 — workspace 落地后沉淀，2026-06-23）

| 经验 | 决策 |
|---|---|
| **`createServices()` 即使当前只返回 module namespace 也保留** | 当前 `workspace` service 都是 module of functions，`createServices()` 只是 `{ scan, pack }`；保留它是为了 §2.3 "服务实例化集中在 setup() 入口"约定，未来某 service 升级为 class 时**不需要改 setup() 调用点**。代价是 3 行代码，收益是演进路径无破坏 |
| **HTTP 层私有 helper（如 `parseObjectBody`）留在 router 文件内**，不抽到 `shared/` | 抽 `shared/` 的准入标准是 §5.1 "被 2+ 个特性 import"。`parseObjectBody` 只 `WorkspaceRouter` 用，先内联；等 Step 2 写 `ProjectsRouter` 时如果也写一个，再判断是否抽 `shared/http.ts` |
| **class field handler 用多行 lambda，不用单行** | `= async (req, res, next): Promise<void> => {...}` 而非 `= async (req, res, next) => doSomething(req, res)`。理由：TS 类型推断在多行 lambda 里更准（能识别 throw / 提前 return），单行 lambda 容易把 `Promise<void>` 推断成 `Promise<unknown>` |
| **`services` 类型用 `typeof scan` / `typeof pack` 推导而非手写 interface** | `type WorkspaceServices = { scan: typeof scan; pack: typeof pack }` 让 IDE 实时反映 service 模块变化。手写 interface 在 service 改动时会"看上去对、实际错" |
| **PoC 完成 ≠ 立即删旧文件** | 见 §8.5 中间态原则——`routes/workspace.ts` 与 `features/workspace/*` 共存直到 Step 3 才删，便于 diff review 与回退 |

## 3. Service 写法约定

### 3.1 判定标准

> **"状态" = service 自己持有的、跨调用保留的数据**（缓存、锁、计数器、连接池等）。
> 无状态 = 每次调用进来都是"全新"的，函数自己不知道也不关心上次结果。

| 场景 | 写法 | 示例 |
|---|---|---|
| **纯函数 / 一次性操作** | **module of functions**（`export async function foo`） | `snapshot.ts`（`buildWorkspaceSnapshot` 每次重新扫盘）<br>`tools.ts`（每个 tool execute 都是独立函数）<br>`provider.ts`（每次新建 provider，不缓存） |
| **需要在多次调用间共享缓存/锁/计数** | **class + 构造函数注入依赖** | `AIConfigService`（应缓存配置避免每次 `/api/ai/chat` 都重读） |
| **纯函数但测试时需 mock** | module + 测试时 `jest.mock` 整体替换 | snapshot / provider（不必走 Router DI） |

**本项目绝大多数 service 是第一种**——它们就是函数集合，没必要为了"统一"硬塞成 class。只有真正需要在多次调用间共享内部状态时才升级成 class。

### 3.2 无状态 Service 模板（推荐大多数场景）

```ts
// features/ai/snapshot-service.ts

export type SnapshotOptions = { ... };
export type WorkspaceSnapshot = { ... };

export async function buildWorkspaceSnapshot(
  workspaceDir: string,
  options?: SnapshotOptions
): Promise<WorkspaceSnapshot> {
  // ...
}

export function renderWorkspaceSnapshot(snapshot: WorkspaceSnapshot): string {
  // ...
}
```

使用方（Router 或其他 Service）：
```ts
import * as snapshotService from "../ai/snapshot-service.js";

await snapshotService.buildWorkspaceSnapshot(workspaceDir);
```

### 3.3 有状态 Service 模板

```ts
// features/ai/ai-config-service.ts
import { AIConfigSchema, type AIConfig } from "./ai-config-schema.js";

export class AIConfigService {
  private cache: AIConfig | undefined;

  constructor(
    private readonly workspaceDir: string,
    private readonly mode: "env" | "client"
  ) {}

  async load(): Promise<AIConfig> {
    if (this.cache) return this.cache;
    const raw = this.mode === "env" ? this.loadFromEnv() : await this.loadFromFile();
    const validated = AIConfigSchema.parse(raw);
    this.cache = validated;
    return validated;
  }

  async save(config: AIConfig): Promise<AIConfig> {
    if (this.mode === "env") {
      throw new Error("开发环境不允许通过 API 写入配置");
    }
    // ...
    this.cache = validated;
    return validated;
  }

  private loadFromEnv(): AIConfig { ... }
  private async loadFromFile(): Promise<AIConfig> { ... }
}
```

### 3.4 注入方式

Router 通过构造器接收 service 集合，service 自己**不感知 Router 存在**：

```ts
constructor(
  private readonly router: Router,
  private readonly services: {
    config: AIConfigService;
  }
) {}
```

测试时可注入 mock：
```ts
const router = new AIConfigRouter(Router(), {
  config: { load: async () => mockConfig, save: async () => mockConfig } as any
});
```

## 4. app.ts 形态

### 4.1 目标代码

```ts
import express from "express";

import { devCors } from "./middleware/cors.js";
import { notFound, errorHandler } from "./middleware/error.js";
import { ProjectRouter } from "./features/projects/projects-router.js";
import { WorkspaceRouter } from "./features/workspace/workspace-router.js";
import { AIConfigRouter } from "./features/ai/config/router.js";
import { AIChatRouter } from "./features/ai/chat/router.js";
import { AIConversationsRouter } from "./features/ai/conversations/router.js";
import { AIModelValidateRouter } from "./features/ai/model-validate/router.js";

export function createApp(): express.Express {
  const app = express();
  app.use(devCors);
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => res.status(200).json({ ok: true }));

  // ✅ URL 前缀封装在 Router 类内部，app.ts 不出现任何 URL 字符串
  ProjectRouter.setup(app);
  WorkspaceRouter.setup(app);
  AIConfigRouter.setup(app);
  AIChatRouter.setup(app);
  AIConversationsRouter.setup(app);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
```

### 4.2 关键约束

- ❌ `app.use("/api/xxx", ...)`：禁止；URL 前缀由 Router 自管
- ✅ 只通过 `XxxRouter.setup(app)` 注册
- ✅ `app.get("/api/health", ...)` 是例外：全局探活路由不属于任何特性

## 5. 共享层（shared/）边界

### 5.1 准入标准

只有满足以下**任一**的代码才放进 `shared/`：

1. **被 2 个及以上特性模块 import**
2. **属于跨切关注点**（如 HTTP 工具、配置加载、持久化抽象）
3. **不属于任何特性的纯基础设施**（如 unstorage 封装）

### 5.2 推荐内容

```
shared/
├── http.ts          // isPlainObject / readSource / badRequest / respondWorkspaceDirMissing
├── validation.ts    // validateSkillId / validateVersion / escapeRegExp
├── workspace.ts     // loadWorkspaceDirFromCwd / loadWorkspaceConfig
└── store/           // unstorage 持久化抽象
    ├── index.ts
    ├── paths.ts
    ├── projects.ts
    └── storage.ts
```

### 5.3 反模式

- ❌ 把 `shared/` 当 "公共垃圾桶"：任何想不出归属的代码都丢进去
- ❌ 在 `shared/` 里写业务规则（如"install 时如何处理 drift"）：那是特性的责任

## 6. 验收标准

### 6.1 目录结构

- [ ] `server/src/` 仅包含 `app.ts` / `index.ts` / `middleware/` / `shared/` / `features/` 五个顶层项
- [ ] 旧 `routes/` / `ops/` / `store/` / 顶层 `projects.ts` 全部清空或迁移完毕

### 6.2 Router 写法

- [ ] 所有 Router 都是 class，提供 `static setup(app)`；URL 前缀**直接 inline 在 `setup()` 里**，不抽常量
- [ ] 所有 handler 都是 class field（不是方法）
- [ ] Router 类不直接 import `@beehive-insight/skills-core`
- [ ] `grep -r "app.use" packages/server/src/app.ts` 仅返回 `notFound` / `errorHandler` / `/api/health` 与 `XxxRouter.setup(app)`

### 6.3 Service 写法

- [ ] 无状态 service 是 module of functions
- [ ] 有状态 service 是 class + 构造函数注入
- [ ] 所有 service 都被 Router 通过构造器接收

### 6.4 兼容性

- [ ] 既有 HTTP API（URL 路径 / 请求体 / 响应体）完全不变
- [ ] `pnpm -C packages/server build` 通过
- [ ] `pnpm -C packages/server test`（vitest）全部通过
- [ ] `pnpm -C packages/client-ui build` 通过（UI 端零改动）

## 7. 风险点与回退方案

| 风险 | 回退 |
|---|---|
| 重构期间 `features/` 与旧 `routes/ ops/ store/` 并存，import 路径混乱 | 按 §1.3 迁移表"先建后删"：先建新文件 + 切 import，运行 `pnpm build` 验证后再删旧文件；不允许"先删后建" |
| URL 前缀 inline 写在 `setup()` 内，写错导致 URL 漂移 | Code review 检查项：`app.ts` 不允许出现 URL 字符串（除 `/api/health`）；所有 URL 都在对应 Router 的 `setup()` 内 |
| Class field 在低版本 TS 编译失败 | 本项目 TS 必须 ≥ 4.9（class field 语法稳定）；`package.json` 当前 `typescript` 版本需确认；如需降级可改箭头包回调（性能可接受） |
| handler 内 try/catch 与 Express 5 原生 throw 风格不一致 | 默认要求显式 `try/catch + next(err)`；允许 Express 5 原生 throw 但需在文档说明 |
| 测试代码未及时同步更新（import 路径变化） | Step 1 PoC 时同步迁移 `app.test.ts`；CI 编译失败即可拦截 |
| 误把"两个特性的相似代码"过早抽到 `shared/` | §5.1 准入标准明确"被 2 个及以上特性 import"才进 `shared/`；code review 拦截 |
| Service 构造函数注入导致 service 数量膨胀 | 注入只放 Router **真正依赖**的 service；`createServices()` 集中实例化，不在 Router 里 `new` |

## 8. 落地顺序

### 8.1 Step 0（本文档）— ✅ 完成

### 8.2 Step 1（PoC：workspace）— 下一阶段

最痛模块（fat router + 直接 import Core）作为模板：

1. 新建 `features/workspace/workspace-scan-service.ts` / `workspace-pack-service.ts` / `workspace-content-service.ts`
2. 新建 `features/workspace/workspace-router.ts`（按 §2.2 模板）
3. 切 `app.ts` 到 `WorkspaceRouter.setup(app)`
4. 删 `routes/workspace.ts`
5. `pnpm -C packages/server build` + 单测验证

**PoC 完成后暂停 review**：沉淀实际遇到的问题，调整本文档。

### 8.3 Step 2（批量迁移）

- `features/projects/`：projects-router + projects-service + install/upgrade/uninstall/push/common
- `features/ai/`：3 个 Router + 4 个 service（详见 §1.3）
- 迁移 `store/` 到 `shared/store/`
- 迁移 `_utils.ts` 到 `shared/{http,validation,workspace}.ts`

### 8.4 Step 3（清理）

- 删除 `src/routes/` / `src/ops/` / 顶层 `src/projects.ts`（仅保留已迁移文件）
- `src/store/` 内容已迁至 `shared/store/`，如为空则删除
- 同步更新 `agent-handoff-prompt.md §5.11` 记录本次重构

### 8.5 中间态原则（Step 1 PoC 后沉淀）

**新代码与旧代码共存**直到 Step 3 显式清理：

| 状态 | `features/workspace/*` | `routes/workspace.ts` | `app.ts` |
|---|---|---|---|
| **Step 1 PoC 后**（当前） | ✅ 新代码（active） | ✅ 旧代码（保留为 diff 对照） | 调用 `WorkspaceRouter.setup(app)` |
| **Step 2 进行中** | 新增 `features/projects/*` `features/ai/*` | `routes/projects.ts` `routes/_utils.ts` 保留 | 渐进切换到新 Router |
| **Step 3 完成** | 保留 | ❌ 删除 | 仅新 Router 调用 |

**关键规则**：

1. **Step 1/2 期间不删旧文件**——便于：
   - diff review（旧 vs 新对比）
   - 紧急回退（`app.ts` 切回旧 router 即可恢复）
   - code review 时不需要在脑子里维护"双份代码"

2. **Step 1/2 期间不修改 `app.ts` 重复挂载同一 URL 前缀**——若新旧两套 router 都注册到 `/api/workspace/*`，会双重响应导致测试/线上行为异常。当前唯一在 `app.ts` 里的挂载点是 `WorkspaceRouter.setup(app)`，`routes/workspace.ts` 是死代码但**不挂载**，无冲突

3. **Step 3 才统一删旧文件**——届时所有新 router 已运行稳定，删除一次性完成；同步检查 `agent-handoff-prompt.md §5.11` 记录

4. **跨 Step 工作的 PoC 发现需回写到本节或 §2.5**——避免"经验只存在于一次对话"的情况

## 9. 关联文档

- `design.md §8`（总体架构）：server 与外部边界
- `agent-handoff-prompt.md §5.11`（本次重构的实施记录，Step 0 起步、Step 1 完成、Step 2 进行中持续更新）
- `agent-copilot-design.md §13`（Capability Stack）：AI 模块设计独立维护
