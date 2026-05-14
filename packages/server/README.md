# @beehive-insight/skills-server

基于 Express 的本地 API 服务，为 Skills Manager UI 提供：

- Projects 管理（添加/删除项目、获取 summary/config/doctor）
- 对项目执行 install/upgrade/uninstall/push 等操作
- Workspace 管理（扫描 skills、读取文档、发布/删除 artifacts、import skill）

## 运行

默认监听：

- Host：`127.0.0.1`
- Port：`7711`

启动方式：

- 开发：`pnpm dev`（使用 bun 执行 `src/index.ts` 并 watch）
- 构建：`pnpm build`（tsc -b）
- 生产：`pnpm start`（node 执行 `dist/index.js`）

## API

接口文档：见 [API.md](./API.md)。

## 数据存储

项目列表持久化在 workspace 目录下（JSON 文件）：

- `<workspace.dir>/.beehive-skills-manager-db/projects/list.json`
- 兼容迁移：首次启动会把旧的 `projects.json` 迁移到 `projects/list.json`

说明：

- 删除项目仅会从该列表移除，不会删除项目目录本身

## 配置依赖（重要）

Server 会通过 `@beehive-insight/skills-core` 的 `ConfigService` 读取 beehive 配置：

- 对 **Workspace API**：以当前 server 进程的 `process.cwd()` 作为 cwd 读取配置
- 对 **Projects API**：
  - projects 列表/增删改依赖 workspace 级配置（同样以 `process.cwd()` 读取），因为 projects 列表 DB 挂在 `<workspace.dir>/.beehive-skills-manager-db/`
  - 项目 summary/config/doctor 与 install/upgrade/uninstall/push 等操作以 `project.projectDir` 作为 cwd 读取项目配置

Workspace API 要求配置中存在：

- `workspace.dir`

否则会返回 400（例如 `workspace.dir 缺失`）。

## 代码结构

- `src/index.ts`：启动入口（默认 `127.0.0.1:7711`）
- `src/app.ts`：Express app（中间件、路由挂载）
- `src/routes/*`：HTTP API 路由
- `src/ops/*`：Install/Upgrade/Uninstall/Push 等操作编排（调用 core）
- `src/store/*`：本地存储（projects 列表、路径、unstorage 封装等）
- `src/projects.ts`：项目扫描/summary/doctor 的聚合逻辑
