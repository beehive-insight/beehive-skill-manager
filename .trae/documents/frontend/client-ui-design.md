# Client UI 设计说明（packages/client-ui）

> 本文档只存放"前端设计细节"。整体产品目标/原则/边界以 [design.md](../design/design.md) 为准；后端/CLI/Core 里程碑以 [backend-dev-plan.md](../plans/backend-dev-plan.md) 为准；前端执行计划以 [frontend-dev-plan.md](../plans/frontend-dev-plan.md) 为准。

## 1. 目标与边界

### 1.1 目标

- 提升可见性与降低误操作：把 CLI/Core 的能力以可视化方式呈现，并把写操作包装成更安全的交互（确认、冲突处理、结果汇总）。
- 复用唯一事实源：所有业务规则与写路径由 Core/Server 执行，UI 只负责展示与决策输入（避免与 CLI 行为分叉）。

### 1.2 MVP 不做

- 不在 UI 内编辑/写回 skill 内容（文档只读预览）。依据：[design.md](../design/design.md) 的"Core 为准 / 管理端不引入独立创作源"约束。
- 不实现"本机目录选择器"来回填绝对路径（浏览器安全限制）；若未来用 Electron 包装可再做。

## 2. 信息架构（IA）

- 一级导航：
  - Workspace：管理 workspace 真源（packages）与发布产物（storage），包含 publish/import/artifacts/docs 只读预览等能力。
  - Projects：管理已登记的本地项目目录列表，以及项目内 skills 的安装态/写操作闭环。
- 二级结构：
  - Projects → Project 详情 Tabs：Skills / Config / Doctor
  - Workspace → Overview / Artifacts（Docs 不作为常驻 Tab，入口从 Overview 的 View Doc 进入）

## 3. 路由与导航约定

- 路由实现：react-router（技术栈约束见 [backend-dev-plan.md](../plans/backend-dev-plan.md) 的阶段 13 描述）。
- 约定（当前实现）：
  - `/`：重定向到 `/workspace`
  - `/projects`：项目列表（支持 Card/List 两种视图）
  - `/projects/:projectId`：Project 详情（默认 Tab 为 `skills`，并提供 `skills/config/doctor`）
  - `/workspace`：Workspace 入口（默认子页为 `overview`）
  - `/workspace/overview`：workspace skills（源目录）管理
  - `/workspace/artifacts`：发布产物管理
  - `/workspace/docs?skillId=...`：SKILL.md 只读预览（skillId 来自 query）
- 侧边栏导航：
  - 一级：Workspace / Projects
  - 快捷入口：Skills / Doctor（基于 lastProjectId 或当前 projectId 快速跳转）
- Docs 返回策略（当前实现）：点击 Back 直接回到 `/workspace/overview`（不使用 history(-1)）。

## 4. 交互与安全策略

### 4.1 写操作统一确认

- 任何危险写操作必须二次确认：
  - Project remove / uninstall / push / apply
  - Workspace import（覆盖真源目录）/ artifact delete / publish

### 4.2 冲突（existing / drift）处理

- drift 不允许静默覆盖：必须经过 prepare → 冲突确认 → apply 的决策链路。依据：[design.md](../design/design.md) 的"项目不分叉（drift 不静默覆盖）"原则。
- 冲突确认弹窗需展示最小可操作信息：
  - 冲突类型（existing/drift）
  - driftSummary（added/modified/deleted）
  - 可选 actions（由后端返回 allowedActions 决定）

## 5. 状态治理（loading / empty / error）

### 5.1 统一错误呈现

- 页面请求错误使用统一组件 `ApiErrorAlert`，错误体解析走 `getErrorMessage`（UI 不散落 try/catch 文案）。

### 5.2 统一空状态呈现

- 空状态使用统一组件 `EmptyState`，在以下场景替代 Table 默认 empty / 页面散落 Empty：
  - Projects（Card/List）
  - Workspace Skills（Card/List）
  - Workspace Artifacts（Card/List）
  - Workspace Docs
  - Project Doctor

### 5.3 大文本/大 JSON 渲染保护

- 文档预览对超大 SKILL.md 做默认截断（避免浏览器卡死），并提供"Load full"显式加载全量。
- JSON 展示使用 `JsonViewer`，避免页面内 `pre` + 手写复制逻辑分叉。

## 6. UI 组件与样式约束

### 6.1 技术栈

- UI：antd
- 样式：TailwindCSS + Less（Tailwind 负责布局与间距，antd 负责组件形态）

### 6.2 组件规则（仓库约束）

- Modal：多数弹窗使用 `destroyOnHidden`；冲突处理弹窗 `ConflictResolutionModal` 当前未设置该属性
- Alert：使用 `title`（避免 `message`）

### 6.3 列表视图（Card / List）

- 支持 Card 与 List 两种模式（默认 Card）：
  - Card：信息更直观，适合"扫描式阅读"
  - List：适合"对齐字段、批量比对"
- Card 模式使用 antd `Card size="small"` 为信息承载容器；外层列表也使用 `Card variant="borderless"` 作为模块边界。

## 7. 目录与命名约定（前端）

依据：[backend-dev-plan.md](../plans/backend-dev-plan.md) 的"下一步建议（前端命名约定）"

- `pages/components` 目录名使用小写或 kebab-case
- 组件出口统一 `index.tsx`

## 8. 数据流与 API 约定（摘要）

详细 API 口径以 `packages/contracts` 与 server routes 为准；本文只记录 UI 侧约束：

- UI 不直接拼接业务规则，只调用 server 的 JSON API
- API client 统一封装在 `src/services/api.ts`（baseURL=/api、错误体健壮解析、统一 getErrorMessage）

---

## 9. 深色主题设计系统（UI 样式方案）

> 以下为 Step 1-4 UI 优化中引入的深色主题设计系统，所有新增/修改均位于 `packages/client-ui`。

### 9.1 全局主题 Token（`src/styles/theme.ts`）

Ant Design 6 `ConfigProvider` 主题配置，覆盖以下 token：

| Token | 值 | 用途 |
|-------|-----|------|
| `colorBgBase` | `#111318` | 页面/应用最底层背景色 |
| `colorBgContainer` | `rgba(255,255,255,0.08)` | 面板/容器背景（半透明玻璃效果） |
| `colorBgElevated` | `rgba(30,32,40,0.95)` | 弹窗/下拉等浮层背景 |
| `colorBorder` | `rgba(255,255,255,0.12)` | 主要边框 |
| `colorBorderSecondary` | `rgba(255,255,255,0.06)` | 次要/弱化边框 |
| `colorText` | `rgba(255,255,255,0.9)` | 主文字色 |
| `colorTextSecondary` | `rgba(255,255,255,0.65)` | 次要文字色 |
| `colorSuccess` | `#34d399` | 成功/clean 状态色 |
| `colorWarning` | `#fbbf24` | 警告/modified 状态色 |
| `colorError` | `#f87171` | 错误/conflict 状态色 |
| `colorPrimary` | `#6366f1` | 主色/品牌色（indigo） |
| `borderRadius` | `12` | 全局圆角 |
| `fontFamily` | `"Inter", system-ui, sans-serif` | 全局字体 |

**组件级覆盖：**

| 组件 | Token | 值 |
|------|-------|-----|
| Card | `paddingLG` | `20` |
| Table | `headerBg` | `rgba(255,255,255,0.04)` |
| Table | `rowHoverBg` | `rgba(255,255,255,0.06)` |
| Button | `controlHeight` | `36` |
| Button | `borderRadius` | `8` |

### 9.2 Tailwind CSS 4 自定义 Token（`src/index.css`）

通过 `@theme` 指令注册的设计 token：

```css
@theme {
  --color-app-bg: #111318;
  --color-app-panel: rgba(255, 255, 255, 0.08);
  --color-app-panel-hover: rgba(255, 255, 255, 0.12);
  --color-app-border: rgba(255, 255, 255, 0.12);
  --color-app-border-subtle: rgba(255, 255, 255, 0.06);
  --animate-fade-in: fade-in 0.2s ease-out;
  --animate-slide-up: slide-up 0.25s ease-out;
}
```

用法示例：`bg-app-panel`、`border-app-border-subtle`、`animate-fade-in`。

### 9.3 共享组件（`src/components/shared/`）

| 组件 | 入口 | 说明 |
|------|------|------|
| DriftTag | `DriftTag.tsx` | 语义状态标签：clean(CheckCircle2/绿色)、modified(AlertTriangle/黄色)、conflict(XCircle/红色)、unknown(Minus/灰色)。`rounded-full`、无边框 |
| OperationPreview | - | 执行预览面板：用于展示 prepare 结果、冲突摘要。采用 `bg-app-panel` 玻璃质感，集成 Resolve 快捷入口，与 Apply 按钮联动锁定 |
| PageHeader | `PageHeader.tsx` | 统一页面头部：ArrowLeft 返回按钮、标题、副标题、可选 Tabs、extra 插槽。返回默认 `navigate(-1)` |
| ViewToolbar | `ViewToolbar.tsx` | 视图工具栏：LayoutGrid/List 图标切换、刷新按钮、searchSlot 搜索插槽、extra 操作插槽 |
| EmptyState | `EmptyState.tsx` | 空状态展示：Lucide 图标、标题、描述、可选 CTA primary 按钮 |

### 9.4 Glass Card 样式模式

所有页面级卡片统一使用以下样式组合：

```
rounded-xl bg-app-panel backdrop-blur-xl border border-app-border-subtle
```

**悬停效果（卡片级）：**

```
hover:-translate-y-0.5 hover:shadow-[0_8px_32px_rgba(99,102,241,0.15)] transition-all duration-200
```

**Project 列表卡片（hover 效果不同）：**

```
rounded-xl bg-app-panel-subtle hover:bg-app-panel transition-all duration-200
```

### 9.5 页面级别优化摘要

#### Workspace Overview
- Glass cards 替换 Ant Design Card
- 右上角 DriftTag 健康徽章（errors→conflict, hasDoc→clean, else unknown）
- ViewToolbar 替代 Segmented + Refresh 按钮
- 版本号语义显色（有效→`text-emerald-400`，0.0.0/unknown→`text-amber-400`）
- 响应式网格：`md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4`

#### Workspace Docs（Skill 文件详情）
- PageHeader 替代 Card 标题栏
- 代码块：`bg-[#1e293b] rounded-xl border` 暗色面板 + 右上角 Copy 按钮
- 目录树面板化：`bg-app-panel rounded-xl border p-4`，选中节点 `bg-indigo-900/30 rounded-md`，缩进 `ml-4`
- 内容分隔线：`border-t border-app-border-subtle pt-4 mt-4`

#### Projects 列表
- Glass 卡片 + Local/Git 类型 Tag（路径正则匹配 `http://`/`https://`/`git@`）
- `Typography.Text copyable` 展示 ID
- Popconfirm 替代 Modal.confirm 删除确认
- EmptyState 引导（FolderOpen 图标 + "No projects yet" + CTA 按钮）
- 响应式网格：`grid-cols-[repeat(auto-fill,minmax(300px,1fr))]`

#### Project Skills（最复杂页面）
- 操作面板：自定义玻璃面板 + 渐变 Apply 按钮（`linear-gradient(to right, #6366f1, #9333ea)`）
- 表格列宽百分比：ID 20%、Version 12%、Target 15%、Drift 10%、Actions 25%、Dir 18%
- DriftTag 替换纯文本 drift 列，带 driftSummary Tooltip
- Popconfirm 卸载确认 + 浮动批量操作栏（`fixed right-6 top-20 z-50 backdrop-blur-lg`）
- 行数 > 50 时自动启用虚拟滚动（`virtual + scroll={{ y: 600 }}`）

### 9.6 按钮样式约定

| 用途 | 样式 |
|------|------|
| Primary 操作 | `type="primary"`（indigo 主色） |
| Outline/次要 | `className="border-app-border-subtle text-white/70 hover:text-white!"` |
| Danger outline | `className="text-red-400 border-red-500/30 hover:bg-red-500/10!"` |
| 渐变强调 | `style={{ background: "linear-gradient(to right, #6366f1, #9333ea)", border: "none" }}` |

### 9.7 交互确认约定

| 操作 | 确认方式 |
|------|----------|
| 行级删除/卸载 | `Popconfirm`（轻量，不阻断页面） |
| 批量操作/复杂操作 | `Modal.confirm`（需要更多上下文时） |
| 安装/升级冲突 | `ConflictResolutionModal`（专用弹窗） |
