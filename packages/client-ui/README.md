# beehive-client-ui

本包是 `@beehive-insight/skills` 的本地 Web 管理端（UI），通过 `/api/*` 调用本地 server（`packages/server`）完成 Projects/Skills 的管理与写操作闭环（install/upgrade/uninstall/push）。

## 技术栈

- React + Vite
- UI：Ant Design（antd）
- CSS：TailwindCSS + Less
- 路由：react-router
- Hooks：ahooks
- 全局状态：zustand
- 图标：lucide-react

## 本地开发

在仓库根目录：

- 启动 server：`pnpm -C packages/server dev`
- 启动 UI：`pnpm -C packages/client-ui dev`

UI 默认通过 Vite proxy 把 `/api/*` 转发到 `http://127.0.0.1:7711`。

## 已实现能力（截至当前）

- Projects：添加/移除项目（危险操作二次确认 + message/alert 错误反馈）
- Project 详情：Tabs（skills/config/doctor）
- Skills：
  - 表格展示安装态/版本/target/drift（drift 支持 hover 摘要）
  - 行级操作：Push / Uninstall（均有二次确认）
  - 批量操作：表格 rowSelection + Bulk Uninstall
- Operations：
  - 支持输入多个 skillId（逗号/空格分隔），批量 `prepare -> resolve -> apply`
  - 冲突会弹出 `ConflictResolutionModal`，逐项选择 action（abort/discard/backup/push），并展示 driftSummary
  - prepare/apply 会用 notification 汇总结果（ok/skipped/error）

## 目录与命名约定

- `src/pages/*`、`src/components/*`：目录名使用小写或 kebab-case
- 组件出口统一为 `index.tsx`（目录作为模块边界），避免多层 PascalCase 文件/目录

## 关键文件（便于继续开发）

- API client 与错误提取：`src/services/api.ts`
- Skills 页面（Table + Bulk Uninstall）：`src/pages/project/skills/index.tsx`
- Operations（批量 prepare/apply）：`src/pages/project/skills/install-upgrade-panel/index.tsx`
- 冲突确认弹窗：`src/pages/project/skills/conflict-resolution-modal/index.tsx`
