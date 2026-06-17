# 前端已落地状态（Current State）

> 前端的"以实现为准"——本文档是前端当前能力的唯一事实来源。
> 详细 baseline 见 §3；路线图见 [../design/03-roadmap.md](../design/03-roadmap.md)。

---

## 1. 已落地页面

| 页面 | 路径 | 状态 |
|---|---|---|
| **Copilot** | `pages/copilot/` | ✅ 已落地 |
| **Projects** | `pages/projects/` | ✅ 已落地 |
| **Workspace** | `pages/workspace/` | ✅ 已落地 |
| **AI 配置** | `pages/copilot/components/ai-config-modal/` | ✅ 已落地 |

> 实际页面以代码为准（`packages/client-ui/src/pages/`）

---

## 2. Copilot 关键能力

### 2.1 ActionCard 渲染

- 6 种 ActionType 封闭枚举
- 强制 confirm 二次确认
- 错误信息脱敏

### 2.2 AI 配置对话框

- provider / baseURL / apiKey / modelName 四要素
- "测试"按钮 → `POST /api/ai/model-validate`（只读）
- "保存"按钮 → `PUT /api/ai/config`（patch 语义）
- apiKey 输入框永不回填原值

### 2.3 流式响应

- `text/plain` 流
- 错误信息脱敏
- 错误时 ErrorBoundary 兜底

### 2.4 Zustand store

- `copilotStore.ts`
- 管理：会话 / 消息历史 / 流式状态 / ActionCard 状态

---

## 3. Baseline（2026-07-08 实测）

### 3.1 测试

| 命令 | 结果 |
|---|---|
| `pnpm -C packages/client-ui exec vitest run` | ✅ **2 files / 19 / 19 passed**（6.07s） |

### 3.2 类型检查与构建

| 命令 | 结果 | 备注 |
|---|---|---|
| `pnpm -C packages/client-ui exec tsc -b --noEmit` | ✅ **0 错** | |
| `pnpm -C packages/client-ui build` | ✅ 通过 | chunk size warning（已知，非阻塞） |

### 3.3 完整项目 baseline

| 命令 | 结果 |
|---|---|
| `pnpm -C packages/server exec vitest run` | ✅ 16 files / 240 / 240 passed |
| `pnpm -C packages/server exec tsc -b --noEmit` | ❌ 2 个 TS6310 错误（待 TASK-001 修复） |
| `pnpm -C packages/server build` | ❌ 失败（同上） |
| `pnpm -C packages/core exec tsc -b --noEmit` | ✅ 0 错 |
| `pnpm -C packages/contracts exec tsc -b --noEmit` | ✅ 0 错 |
| `pnpm -C packages/cli exec tsc -b --noEmit` | ✅ 0 错 |

> 详细：[../architecture/03-current-state.md §3](../architecture/03-current-state.md)

---

## 4. 共享组件（已落地）

| 组件 | 位置 | 用途 |
|---|---|---|
| `GlassCard` | `components/GlassCard.tsx` | 复杂布局容器 |
| `PageHeader` | `components/PageHeader.tsx` | 页面顶部 |
| `ViewToolbar` | `components/ViewToolbar.tsx` | 视图工具栏 |
| `EmptyState` | `components/EmptyState.tsx` | 空数据状态 |
| `ErrorBoundary` | `components/ErrorBoundary.tsx` | 错误兜底 |
| `AsyncContent` | `components/AsyncContent.tsx` | 异步三态 |

详细：[components.md](./components.md)

---

## 5. 已落地 Store

| Store | 位置 | 状态 |
|---|---|---|
| `copilotStore` | `stores/copilotStore.ts` | ✅ |

---

## 6. 已落地 Service

| Service | 位置 | 状态 |
|---|---|---|
| `api` | `services/api.ts` | ✅ |

---

## 7. 禁止事项（已落地但需要持续遵守）

| 禁止 | 原因 |
|---|---|
| ❌ import `packages/core` | core 是 Node-only |
| ❌ import `fs` / `path` | 前端 bundle 失败 |
| ❌ 写操作不经 `<AsyncContent />` 包裹 | 错误处理不统一 |
| ❌ 引入新 UI 库 | 锁库 |
| ❌ 跨页签共享数据用 `useState` 提升 | 应改 Zustand |

详细：[client-ui-design.md §4](./client-ui-design.md)
