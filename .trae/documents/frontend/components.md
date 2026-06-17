# 前端组件规则

> 前端组件复用约定 + 共享组件清单。
> 详细 UI 规则在 `.trae/skills/frontend-ui-components-skill/frontend-rules.md`（自研 skill）。

---

## 1. 必须遵守

### 1.1 强制使用 antd

- ✅ 优先 antd 组件（Button / Table / Modal / Form / Card / ...）
- ❌ 不要重复造轮子（如自定义 Modal / 自定义 Button）
- ❌ 不要引入 MUI / Chakra / Material-UI 等其他 UI 库

### 1.2 TailwindCSS 配合

- ✅ 布局 / 间距 / 颜色用 Tailwind
- ✅ 简单状态样式（hover / focus / active）用 Tailwind
- ❌ 不要在 antd 组件上覆盖大量 CSS（除非必要）

### 1.3 状态治理（写操作必须）

写操作组件必须**包裹**以下三个之一：

| 组件 | 用途 |
|---|---|
| `<EmptyState />` | 空数据状态（无 project / 无 skill 等） |
| `<ErrorBoundary />` | 错误兜底（4xx / 5xx / 网络） |
| `<AsyncContent />` | 异步加载状态（loading / success / error 三态） |

**为什么**：
- 写操作失败时用户必须有明确反馈
- 错误不能"静默"展示（违反"显式确认"原则）

---

## 2. 共享组件

### 2.1 `GlassCard`

磨砂玻璃效果卡片，用于复杂布局的容器。

```tsx
<GlassCard title="项目详情" extra={<Button>编辑</Button>}>
  {/* 内容 */}
</GlassCard>
```

### 2.2 `PageHeader`

页面顶部标题 + 操作区。

```tsx
<PageHeader
  title="项目列表"
  extra={<Button type="primary">新建项目</Button>}
/>
```

### 2.3 `ViewToolbar`

视图工具栏（筛选 / 搜索 / 视图切换）。

```tsx
<ViewToolbar
  search={{ value, onChange }}
  filters={[{ key, label, options }]}
/>
```

### 2.4 `EmptyState`

空数据状态。

```tsx
<EmptyState
  title="还没有项目"
  description="创建一个项目来管理你的 skills"
  action={<Button type="primary">新建项目</Button>}
/>
```

### 2.5 `ErrorBoundary`

错误兜底（React ErrorBoundary）。

```tsx
<ErrorBoundary fallback={<ErrorFallback />}>
  <RiskyComponent />
</ErrorBoundary>
```

### 2.6 `AsyncContent`

异步数据三态。

```tsx
<AsyncContent
  loading={isLoading}
  error={error}
  data={data}
  renderEmpty={() => <EmptyState />}
>
  {(data) => <DataView data={data} />}
</AsyncContent>
```

---

## 3. 组件分类

### 3.1 展示型（纯 UI）

- 复用 antd
- 简单 props
- 不依赖 store

### 3.2 容器型（数据 + 逻辑）

- 调 API（通过 `services/api.ts`）
- 用 `useState` / `useEffect`
- 不直接用 antd 业务组件（用 antd 基础组件 + 共享布局）

### 3.3 页面型

- 在 `pages/<page>/index.tsx`
- 组合多个容器型 + 展示型
- 可用 Zustand store

---

## 4. 禁止事项

| 禁止 | 原因 |
|---|---|
| ❌ import 来自 `packages/core` 的代码 | core 是 Node-only，前端不能直接调 |
| ❌ import `fs` / `path` / `os` 等 node-only 模块 | 前端 bundle 会失败 |
| ❌ 写操作不经 `<AsyncContent />` 包裹 | 错误处理不统一 |
| ❌ 引入未在 `.trae/skills/frontend-ui-components-skill/frontend-rules.md` 中的新 UI 库 | 锁库 |
| ❌ 在 antd 组件上覆盖大量 CSS | 维护成本 |
| ❌ 跨页签共享数据用 `useState` 提升 | 应改用 Zustand store |

---

## 5. 测试

- 测试框架：vitest
- 测试文件：与组件同目录 `<name>.test.tsx`
- 覆盖率：核心容器组件（Copilot / Projects）必须覆盖
- 当前：2 files / 19 / 19 passed（详见 [current-state.md](./current-state.md)）

---

## 6. 相关文档

- 详细 UI 规则：[../../.trae/skills/frontend-ui-components-skill/frontend-rules.md](../../.trae/skills/frontend-ui-components-skill/frontend-rules.md)
- 整体技术方案：[client-ui-design.md](./client-ui-design.md)
- 当前状态：[current-state.md](./current-state.md)
