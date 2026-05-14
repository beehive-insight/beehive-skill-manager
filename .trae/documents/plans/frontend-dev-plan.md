# Client UI 开发执行计划（packages/client-ui）

> 本文档是管理端前端的唯一执行计划。整体设计原则/边界以 [design.md](../design/design.md) 为准；后端/CLI/Core 里程碑以 [backend-dev-plan.md](./backend-dev-plan.md) 为准；前端设计细节以 [client-ui-design.md](../frontend/client-ui-design.md) 为准。

## 1. Summary

- 目标：交付本地 Web 管理端（Projects + Workspace 两个一级视角），以"可见性 + 降低误操作"为核心价值。
- 架构：Client UI（Vite/React）→ Local Server（HTTP）→ Core（唯一事实源）→ 文件系统（workspace/project）。
- 核心约束：
  - 所有写操作必须复用 Core/Server，不在 UI 内复制业务规则。
  - drift 不允许静默覆盖：UI 写操作走 prepare → confirm → apply。

## 2. 依赖文档与范围切分

- 全局设计与约束：见 [design.md](../design/design.md)
- 阶段里程碑与当前进度：见 [backend-dev-plan.md](./backend-dev-plan.md)（阶段 13 / 13.1）
- 前端设计细节（IA/路由/状态治理/组件规则）：见 [client-ui-design.md](../frontend/client-ui-design.md)

## 3. 前端包与工程约定

- 代码包：`packages/client-ui`
- 技术栈：React + TailwindCSS + Less + antd；router=react-router；hooks=ahooks；state=zustand；icons=lucide-react
- 命名约定：`pages/components` 小写或 kebab-case；组件出口 `index.tsx`

## 4. UI 交付物（按功能验收）

> 本节只列"前端需要交付的能力"，不重复 backend/contracts 的详细 API 规格。

### 4.1 Projects 视角（Project 内 skills）

- Projects 列表
  - 添加/删除项目（UI 仅记忆项目列表，不是事实源）
  - Card/List 切换；空态/错误态统一
- Project 详情 Tabs
  - Skills：Table + rowSelection 批量；批量 uninstall；行级 push/uninstall
  - Operations：批量 prepare/apply（多 skillId）
  - 冲突确认：ConflictResolutionModal（展示 driftSummary；actions 受 allowedActions 门禁）
  - Config：展示 config entries（key/value/source）
  - Doctor：展示诊断输出（可复制）

### 4.2 Workspace 视角（真源与发布产物）

- Overview（workspace/packages 源目录）
  - skills 源目录列表（Card/List）
  - Publish（版本不可变校验失败时可操作报错）
  - Import 覆盖源目录（必须二次确认；导入前备份；失败自动回滚恢复）
  - Docs 入口：从某个 skill 的 View Doc 进入（docs 只读）
- Artifacts（workspace/storage 发布产物）
  - 版本化 tgz 列表（Card/List）
  - 删除某个版本 artifact（只影响 storage，不删除 packages）
- Docs（只读预览）
  - 支持大文件截断预览与显式 Load full
  - 返回行为：当前实现 Back 直接跳转到 overview

## 5. 状态治理与可复用组件（强制）

详细规则见 [client-ui-design.md](../frontend/client-ui-design.md) 的"状态治理（loading / empty / error）"。

- 错误：`ApiErrorAlert` + `getErrorMessage`
- 空态：统一 `EmptyState`（替代 Table 默认 empty / 页面散落 Empty）
- JSON：`JsonViewer`
- 文档/文本：`TextViewer`（必要时截断保护）

## 6. UI 组件规则（强制）

详细规则见 [client-ui-design.md](../frontend/client-ui-design.md) 的"组件规则（仓库约束）"。

- Modal：使用 `destroyOnHidden`
- Alert：使用 `title`

## 7. Progress（截至 2026-06-01）

进度以 [backend-dev-plan.md](./backend-dev-plan.md) 为准；本节只补充"前端已落地"的写实摘要：

- ✅ 基础骨架：App Layout + Ant Design Menu 导航（Workspace/Projects）+ Project Tabs
- ✅ Projects：Add 项目（Modal）+ Remove 二次确认；Card/List 双模式；空态/错误态统一
- ✅ Skills：rowSelection 批量卸载；写操作 prepare/apply；冲突确认弹窗（driftSummary）
- ✅ Workspace：
  - Overview：Card 显示 dir + files 列表（最多 5 个 +N more）；View Files 按钮不再受 hasDoc 限制
  - Artifacts：删除操作使用 `useLatest` 保持最新依赖；Card/List 双模式
  - Docs（重写）：左侧文件树（Ant Design Tree）展示所有受管文件；默认自动选中 SKILL.md；右侧预览区展示文件内容；Card body 设置 `overflow: auto`
- ✅ 状态治理：ErrorBoundary、全局 message/notification、统一 EmptyState/ApiErrorAlert/JsonViewer
- ✅ 组件规范与 ahooks 最佳实践（2026-05-27）：
  - 统一 named export（`export { ComponentName }`，禁止 `export default`）
  - 新增 `AsyncContent` 组件封装 loading/error/empty/content 状态
  - 多状态使用 `useSetState`；回调使用 `useMemoizedFn`；需要最新依赖的回调使用 `useLatest`
  - 重复计算值（如 `trim()`）抽为常量
- ✅ 主题与视觉改进（2026-05-26）：
  - 全局暖灰黑底色 `#111318` + 面板/边框/文字对比度提升
  - Ant Design 主题 token（colorBgContainer/colorBgElevated/borderRadius）形成清晰层级
  - 侧栏使用 Ant Design Menu 组件，active 状态白色高亮
  - 侧栏标题醒目化、workspace/project 页眉区域亮度统一
- ✅ 未配置友好引导页（2026-06-01）：
  - AppLayout 启动时全局检查 workspace.dir 配置，缺失时展示 NotConfigured 友好引导页
  - 替代零散 400/500 错误，提升首次体验
- ✅ Workspace Docs 文件树增强（2026-06-01）：
  - 文件树以 skillId 为根节点展示（如 `skill-foo` > `SKILL.md` / `scripts/run.ts`）
  - 目录层级更清晰，切换 skillId 时自动重置选中状态
- ✅ 体验一致性优化（2026-06-01，共 7 项）：
  - Project 详情页 Header 与 Workspace/Projects 风格统一：Ant Design Layout Header + text-[30px] + tailwindStyle
  - Config/Doctor 面板从 antd Card 切换为统一 panel 样式（rounded-xl bg-app-panel border）
  - Workspace 子页面（Overview/Artifacts）移除双层 text-[30px] 标题，内容区改用 flex-1 自适应
  - Docs 预览区移除硬编码 h-[calc(100%-65px)]，改为 flex-1 自适应布局
  - Project 详情页 Content overflow: hidden → overflow: auto，修复 3 个子路由滚动
  - 全局 scrollbar 定制（6px 细条 + 暗色半透明滑块 + Firefox scrollbar-width: thin）
  - 文件：`project/index.tsx`、`project/config/index.tsx`、`project/doctor/index.tsx`、`workspace/overview/index.tsx`、`workspace/artifacts/index.tsx`、`workspace/docs/index.tsx`、`index.css`

## 8. 下一步（MVP 完成后增量优化，按优先级排列）

- **体验一致性（✓ 第一批完成）**：Project 详情页 Header 对齐、Workspace 子页面标题清理、全局 scrollbar 定制等 7 项已落地
- 性能优化：按需 code-splitting（目前 build 有 chunk size 提示）
- 沉淀通用组件：CodeBlock（复制）、loading skeleton、统一 Confirm 弹窗
- Skills 运维增强：批量 push、force uninstall、批量 upgrade
