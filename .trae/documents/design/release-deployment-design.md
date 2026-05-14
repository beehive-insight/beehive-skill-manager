# 发布部署设计

> 本文是对 [design.md](./design.md) 第 3.5 节（Core 为准/CLI serve）、第 8 节（总体架构）、第 11 节（版本与发布策略）的细化设计。

## 1. 发布策略总览

### 1.1 核心原则：不新增独立分发包

`@beehive-insight/skills`（CLI 包）作为**唯一的 npm 发布载体**，Server + UI 以构建产物的形式内置到 CLI 包内。

```
                    ┌─────────────────────────────────┐
                    │   @beehive-insight/skills (CLI)   │
                    │   npm 唯一发布包                   │
                    │                                  │
                    │   内置资源:                        │
                    │   dist/         ← CLI 编译产物      │
                    │   dist-server/  ← Server 编译产物   │
                    │   dist-ui/      ← React 静态文件   │
                    └──────────┬──────────────────────┘
                               │
              ┌────────────────┼────────────────┐
              ▼                ▼                ▼
      npm install -g    GitHub Releases     Electron App
      @beehive-insight   (zip 包下载)       (后续 Phase)
      /skills                               .exe / .dmg
```

### 1.2 三种使用方式

| 方式 | 命令/操作 | 受众 |
|---|---|---|
| CLI 模式 | `beehive-skill install/upgrade/push/...` | 开发者、CI 流水线 |
| 管理端模式 | `beehive-skill serve` → 启动 Server + 托管 UI | 所有人 |
| Electron 模式 | 后续双击图标启动（包装 serve 能力） | 非技术用户 |

### 1.3 版本与发布规范

- **版本策略：** lockedstep（所有 `@beehive-insight/skill-*` 同版本 `X.Y.Z`）
- **Git Tag：** `v<version>`（如 `v0.1.0`），对应 GitHub Release
- **CHANGELOG：** 后续引入 changesets 自动生成
- **npm 发布范围：** 仅 `@beehive-insight/skills`（CLI 包）公开，其余包 `private: true`
- **npm 可见性：** `@beehive-insight/skills` 需设置 `"publishConfig": { "access": "public" }`

---

## 2. 打包机制：UI + Server 如何内置到 CLI

### 2.1 问题背景

用户 `npm install -g @beehive-insight/skills` 后，安装目录为：

```
node_modules/@beehive-insight/skills/
├── package.json          # CLI 的 package.json
├── dist/                 # CLI 编译产物
├── bin/
│   └── beehive-skill.js  # 入口
└── node_modules/         # 外部依赖
```

如果 `beehive-skill serve` 需要启动 Server 和托管 UI，但 Server 和 UI 不在这个包里，用户会找不到代码。

**解决方案**：在发布到 npm **之前**（prepack 阶段），把 Server 和 UI 的构建产物**拷贝到 CLI 包内**。

### 2.2 构建流程全景

```
开发阶段（monorepo 内）：
  packages/client-ui/          packages/server/          packages/cli/
  ┌──────────────────┐         ┌──────────────┐         ┌──────────────┐
  │ src/index.tsx     │         │ src/index.ts │         │ src/index.ts │
  │ pages/...         │         │ routes/...   │         │ commands/    │
  └────────┬─────────┘         └──────┬───────┘         │  - serve.ts  │
           │                          │                 └──────┬───────┘
           ▼                          ▼                         │
    pnpm build                  pnpm build                pnpm build
           │                          │                         │
           ▼                          ▼                         ▼
  client-ui/dist/             server/dist/               cli/dist/
  ├── index.html              ├── index.js               ├── index.js
  └── assets/*                └── routes/*               └── commands/*
           │                          │                         │
           └──────────┬───────────────┘                         │
                      │                                         │
                      ▼                                         │
           ========= prepack.js =========                        │
           构建 server + 构建 UI                                 │
           复制 client-ui/dist/ → cli/dist-ui/                  │
           复制 server/dist/    → cli/dist-server/              │
                      │                                         │
                      └──────────────────┬──────────────────────┘
                                         ▼
                              pnpm publish
                                         │
                                         ▼
                  npm 包里的内容（用户安装后）：
                  @beehive-insight/skills/
                  ├── dist/             ← CLI 编译产物
                  ├── dist-ui/          ← UI 静态文件
                  │   ├── index.html
                  │   └── assets/*
                  ├── dist-server/      ← Server 代码
                  │   ├── index.js
                  │   └── routes/*
                  ├── bin/beehive-skill.js
                  └── package.json
```

### 2.3 关键实现：prepack.js 扩展

当前已有 `packages/cli/scripts/prepack.js`，作用是在发布前删除 `workspace:*` 依赖（因为 tsdown 已将 core 打包进 cli 的 dist）。扩展后的 prepack 流程：

| 步骤 | 动作 | 说明 |
|---|---|---|
| 1 | `pnpm -C packages/server build` | 构建 Server（tsc） |
| 2 | `pnpm -C packages/client-ui build` | 构建 UI（vite build） |
| 3 | 复制 `client-ui/dist/` → `cli/dist-ui/` | UI 静态文件 |
| 4 | 复制 `server/dist/` → `cli/dist-server/` | Server 代码 |
| 5 | 删除 `workspace:*` 依赖（已有） | 替换为真实版本 |

### 2.4 package.json.files 更新

```json
{
  "name": "@beehive-insight/skills",
  "files": [
    "dist",
    "dist-ui",     // [新增] UI 静态文件
    "dist-server", // [新增] Server 代码
    "bin"
  ]
}
```

`files` 字段告诉 npm：发布时只包含这些目录。新增 `dist-ui` 和 `dist-server` 后，npm 会把它们一起发布。

### 2.5 运行时路径解析

当用户执行 `beehive-skill serve`，CLI 代码运行时通过 `import.meta.url` 找到自己的安装位置，然后回溯到包根目录，再进入 `dist-ui/` 和 `dist-server/`：

```
import.meta.url 指向:
  node_modules/@beehive-insight/skills/dist/commands/serve.js

path.dirname → node_modules/@beehive-insight/skills/dist/
path.resolve(.., '..', 'dist-ui')
  → node_modules/@beehive-insight/skills/dist-ui/
```

---

## 3. serve 子命令设计

### 3.1 用途

一个命令启动完整管理端（无需用户单独启动 Server 和 UI）。

### 3.2 命令行接口

```bash
beehive-skill serve              # 默认端口 3456
beehive-skill serve --port 8080  # 指定端口
beehive-skill serve --open       # 自动打开浏览器
beehive-skill serve --workspace-dir E:\skills-workspace  # 覆盖配置
```

### 3.3 内部流程

```
beehive-skill serve
  │
  ├─ 1. 读取配置（ConfigService）
  │     校验 workspace.dir 等必填项
  │
  ├─ 2. 动态加载 dist-server/index.js
  │     获取 createApp(config) → Express app
  │
  ├─ 3. 托管 dist-ui/ 静态文件
  │     app.use(express.static(uiDistPath))
  │
  ├─ 4. SPA fallback
  │     非 /api/* 路由 → 返回 index.html
  │
  ├─ 5. 启动 HTTP 服务器
  │     server.listen(port)
  │
  ├─ 6. 可选 --open → 自动打开浏览器
  │
  └─ 7. 监听 SIGINT/SIGTERM → 优雅关闭
```

### 3.4 代码骨架

```typescript
// packages/cli/src/commands/serve.ts
import { Command } from "commander";
import { ConfigService } from "@beehive-insight/skills-core";
import express from "express";
import { createServer } from "node:http";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export function registerServeCommand({
  program,
  configService,
}: {
  program: Command;
  configService: ConfigService;
}) {
  program
    .command("serve")
    .description("启动本地管理端 UI")
    .option("-p, --port <port>", "端口号", "3456")
    .option("--open", "自动打开浏览器")
    .option("--workspace-dir <path>", "覆盖 workspace.dir 配置")
    .action(async (options) => {
      const config = configService.getConfig();

      const cliRoot = resolve(
        dirname(fileURLToPath(import.meta.url)), "..", ".."
      );
      const uiDistPath = resolve(cliRoot, "dist-ui");
      const serverDistPath = resolve(cliRoot, "dist-server");

      const { createApp } = await import(
        resolve(serverDistPath, "index.js")
      );
      const app = createApp(config);

      app.use(express.static(uiDistPath));

      app.get("*", (req, res) => {
        if (!req.path.startsWith("/api")) {
          res.sendFile(resolve(uiDistPath, "index.html"));
        }
      });

      const server = createServer(app);
      const port = parseInt(options.port, 10);
      server.listen(port, () => {
        console.log(`管理端 UI 已启动: http://localhost:${port}`);
      });

      process.on("SIGINT", () => server.close(() => process.exit(0)));
    });
}
```

### 3.5 在 program.ts 注册

```typescript
// packages/cli/src/program.ts
import { registerServeCommand } from "./commands/serve.js";

export function createProgram(): Command {
  const program = new Command();
  registerServeCommand({ program, configService });
  return program;
}
```

### 3.6 改动文件清单

| 文件 | 操作 | 说明 |
|---|---|---|
| `packages/cli/src/commands/serve.ts` | 新增 | serve 子命令实现 |
| `packages/cli/src/program.ts` | 修改 | 注册 serve 命令 |
| `packages/cli/scripts/prepack.js` | 修改 | 增加构建+复制 Server/UI 的步骤 |
| `packages/cli/package.json` | 修改 | `files` 增加 `dist-ui`、`dist-server` |

---

## 4. 构建流水线（CI/CD）

### 4.1 CI - Pull Request (ci.yml)

每次 PR → main 时触发，保证合入质量：

```yaml
# .github/workflows/ci.yml
name: CI

on:
  pull_request:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node-version: [18, 20, 22]
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version: ${{ matrix.node-version }}
          cache: pnpm
      - run: pnpm install
      - run: pnpm -r build
      - run: pnpm -r test
```

### 4.2 自动发布 (release.yml)

推送 Git Tag `v*` 到 GitHub 时触发：

```yaml
# .github/workflows/release.yml
name: Release

on:
  push:
    tags:
      - 'v*'

jobs:
  publish:
    runs-on: ubuntu-latest
    permissions:
      contents: write
      id-token: write
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          registry-url: https://registry.npmjs.org
          cache: pnpm
      - run: pnpm install
      - run: pnpm -r build
      - run: pnpm -r test
      - run: pnpm -C packages/cli publish --provenance --access public
        env:
          NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}
      - run: gh release create ${{ github.ref_name }} --generate-notes
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

### 4.3 npm 发布前检查清单

| 项目 | 说明 |
|---|---|
| NPM_TOKEN | 在 npmjs.com 创建 Automation token，添加到 GitHub Secrets |
| `packages/cli/package.json` | 确认 `publishConfig.access: "public"` |
| `packages/cli/bin/beehive-skill.js` | 确认 shebang `#!/usr/bin/env node` |
| prepack.js | 确认能正确构建 server + ui 并复制到 cli 目录 |
| postpack.js | 确认能恢复原始 package.json |
| LICENSE | 确认仓库根目录有 LICENSE 文件 |

---

## 5. 远程部署的限制

### 5.1 架构限制

Server 的 Core 层直接读写**本机文件系统**（`workspace.dir`、项目目录），无法直接部署到远程服务器。

```
远程服务器上：
  Server → Core → ??? 没有本机文件系统可读

本机上有：
  项目目录、workspace 真源、storage 产物
```

### 5.2 可行方式

| 方式 | 说明 | 推荐度 |
|---|---|---|
| **A：本机部署** | 用户在自己机器上启动 `beehive-skill serve`，浏览器访问 `localhost:3456` | 推荐 |
| **B：内网部署** | Server 跑在内网服务器上，通过 SMB/NFS 挂载 workspace 目录。Server 读取挂载路径 | 改造成本高 |
| **C：远程多租户 Web 平台** | 把管理端做成远程 Web 平台 | MVP Out of scope |

方式 B 需要的额外工作：
- 网络挂载可靠性（延迟、断连处理）
- 多用户并发操作时的锁/冲突策略
- 认证机制

---

## 6. Electron 发布（后续计划）

### 6.1 动机

Electron 解决了一个核心问题：用户不需要开两个东西（终端 + 浏览器）。

| 维度 | 当前（CLI + 浏览器） | Electron |
|---|---|---|
| 启动 | 开终端 → `beehive-skill serve` → 开浏览器 | 双击图标 → 自带窗口 |
| 后台进程 | 用户要自己管理进程 | 系统托盘，开机自启 |
| 文件系统访问 | 通过 Core 直接读写 | 通过 Core 直接读写（一样） |
| 分发 | npm install / GitHub Release zip | .exe / .dmg / .AppImage |
| 用户体验 | 开发者友好，非开发者门槛高 | 对所有人都友好 |

### 6.2 架构设计

```
electron-app/
├── main.ts                    # Electron 主进程
│   ├── 启动 Express Server     # child_process 或直接 require
│   └── 创建 BrowserWindow      # 加载 http://localhost:3456
├── server-bundle/             # 编译后的 server 代码
│   └── ... (@beehive-insight/skills-server 的 dist)
├── ui-dist/                   # 编译后的 React 静态文件
│   └── ... (@beehive-insight/skills-ui 的 dist)
└── package.json
```

### 6.3 推荐路线

```
Phase 2（现在）  →  CLI 包 + serve 子命令 + 浏览器
Phase 3（后续）  →  Electron 包装 Server + UI，去掉浏览器依赖
```

### 6.4 更轻量的替代方案

Tauri 比 Electron 打包体积小约 30 倍（150MB → 5MB），但 Core 是 Node.js 写的，迁移到 Rust 后端工作量较大。**先 Electron 更务实**，Core 代码不用动。

---

## 7. 仓库管理建议

| 建议项 | 说明 |
|---|---|
| `.github/CODEOWNERS` | 定义代码审查者 |
| `.github/PULL_REQUEST_TEMPLATE.md` | PR 模板，包含自测 checklist |
| `.github/ISSUE_TEMPLATE/` | Issue 模板（bug/feature） |
| `CHANGELOG.md` | 版本变更记录（## X.Y.Z / YYYY-MM-DD 格式） |
| Branch Protection Rules | main 分支保护：要求 PR review + CI 通过 |

---

## 8. 实施路线图

### Phase 1（本周）

- [ ] 创建 `.github/workflows/ci.yml` → PR 自动测试
- [ ] 添加 NPM_TOKEN 到 GitHub Secrets
- [ ] 创建 `.github/workflows/release.yml` → 打 Tag 自动发布
- [ ] 确认 prepack.js 能正确处理 workspace 依赖
- [ ] 完善 CLI 包 LICENSE + README

### Phase 2（下周）

- [ ] 新增 `packages/cli/src/commands/serve.ts`（serve 子命令）
- [ ] 修改 `packages/cli/scripts/prepack.js`（构建并打包 server + ui）
- [ ] 修改 `packages/cli/package.json`（files 新增 dist-ui + dist-server）
- [ ] 本地验证：`pnpm -C packages/cli prepack && pnpm -C packages/cli publish --dry-run`
- [ ] 确定版本策略（lockedstep 统一版本）
- [ ] 首次发布 v0.1.0 到 npm

### Phase 3（后续完善）

- [ ] 引入 changesets 自动化版本/CHANGELOG
- [ ] 完善 Issue/PR 模板
- [ ] Electron 包装（electron-builder）
- [ ] 考虑内网部署方式 B 的支持

---

## 9. 变更记录

| 日期 | 变更原因 | 影响范围 | 涉及文件/模块 |
|---|---|---|---|
| 2026-06-01 | MVP 完成后首次讨论发布部署架构 | 全项目 | `packages/cli`、`packages/server`、`packages/client-ui` |
