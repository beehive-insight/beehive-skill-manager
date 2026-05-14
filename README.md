# beehive-skill-manager

> 为什么会有这个项目？
>
> 1- 在某些场合下，我们不愿意把skill同步到公司的仓库或者敏感仓库，因为skill可能包含敏感信息。
>
> 2- 我们希望skill可以集中管理，然后在各个项目中去使用，而不是到处复制，最后就是各种地方都有不同版本的skill。

本仓库用于定义与实现 `@beehive-insight/skills`：一个面向项目级目录（如 Trae 的 `.trae/skills/`）落地安装的 Skill 管理器（CLI + 本地服务端 + 管理端 UI）。

文档：

- [文档总目录](./.trae/documents/README.md)
- [总需求与架构基线](./.trae/documents/design/design.md)
- [配置规范](./.trae/documents/backend/config-spec.md)
- [前端技术文档](./.trae/documents/frontend/client-ui-design.md)
- [前端开发计划](./.trae/documents/plans/frontend-dev-plan.md)
- [后端开发计划](./.trae/documents/plans/backend-dev-plan.md)

## 本地开发

### 1) 启动 Server（本地 API）

- `pnpm dev:server`
- 默认监听：`http://127.0.0.1:7711`
- 健康检查：`GET /api/health`

### 2) 启动管理端 UI

- `pnpm dev:ui`
- 默认访问：`http://127.0.0.1:5173/`
- UI 会通过 Vite proxy 把 `/api/*` 转发到 server
- package name：`beehive-client-ui`
- UI 技术栈：React + antd + TailwindCSS + Less；路由 react-router；hooks ahooks；状态 zustand；图标 lucide-react
