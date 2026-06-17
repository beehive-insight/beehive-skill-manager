# Client UI 设计

> 前端整体技术方案。详细组件规则见 [components.md](./components.md)，前端已落地状态见 [current-state.md](./current-state.md)。

---

## 1. 技术栈

| 项 | 选型 | 备注 |
|---|---|---|
| **框架** | React 18+ | 主流 |
| **UI 库** | antd | 强制使用 `.trae/skills/frontend-ui-components-skill/frontend-rules.md` |
| **样式** | TailwindCSS | 配合 antd |
| **路由** | react-router | |
| **状态管理** | Zustand（复杂） / useState（简单） | 详见 §3 |
| **构建** | Vite 8.0.14 | **锁版本** |
| **类型** | TypeScript strict | |
| **API 调用** | fetch 封装 | `services/api.ts` |

---

## 2. 目录结构

```
packages/client-ui/src/
├── pages/
│   ├── copilot/                      # Copilot 页面
│   │   ├── index.tsx
│   │   ├── components/
│   │   │   ├── ai-config-modal/      # AI 配置对话框
│   │   │   ├── action-card/          # ActionCard 渲染
│   │   │   └── ...
│   │   └── utils/
│   │       └── action-types.ts       # ActionType 封闭枚举
│   ├── projects/                     # 项目管理
│   ├── workspace/                    # workspace 视图
│   └── ...
├── components/                       # 复用组件
│   ├── GlassCard.tsx
│   ├── PageHeader.tsx
│   ├── ViewToolbar.tsx
│   ├── EmptyState.tsx
│   ├── ErrorBoundary.tsx
│   └── AsyncContent.tsx
├── stores/
│   ├── copilotStore.ts               # 复杂状态用 Zustand
│   └── ...
├── services/
│   └── api.ts                        # API 调用封装
├── hooks/                            # 复用 hooks
├── utils/                            # 工具
└── styles/                           # 全局样式
```

---

## 3. 状态管理

### 3.1 简单状态

`useState` / `useReducer`，用于：
- 表单输入
- 单一组件 toggle
- 短期缓存

### 3.2 复杂状态 → Zustand

用于：
- **Copilot 会话状态**（`copilotStore.ts`）
- **跨页签共享数据**（如 project 列表）
- **服务端推送状态**（如流式响应）

**约定**：
- Store 文件位于 `src/stores/`
- 命名：`<domain>Store.ts`
- 写操作必须经过 `<EmptyState />` / `<ErrorBoundary />` / `<AsyncContent />` 状态治理

---

## 4. 数据获取

### 4.1 API 封装

`src/services/api.ts` 统一封装：

```typescript
// 示例
export const listProjects = (): Promise<ProjectSummary[]> =>
  fetch("/api/projects").then(r => r.json());

export const installPrepare = (projectId: string, body: InstallPrepareRequest) =>
  fetch(`/api/projects/${projectId}/install/prepare`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  }).then(r => r.json());
```

### 4.2 错误处理

- 4xx：业务错误（`{ error: { code, message } }`）→ 展示给用户
- 5xx：服务端错误 → ErrorBoundary
- 网络错误：重试机制（如适用）

---

## 5. 流式响应处理

> 仅 `/api/ai/chat/:conversationId` 是流式

**协议**：
- Content-Type: `text/plain; charset=utf-8`
- 读取方式：`response.body.getReader()` + `TextDecoder`

**超时保护**（服务端实现，详见 [../architecture/07-copilot-architecture.md §6](../architecture/07-copilot-architecture.md)）：
- 首包超时 120s
- 已开流后 chunk 间隔 60s
- 错误信息脱敏后再展示

---

## 6. UI 组件规则

详细规则见 [components.md](./components.md)，要点：

- 强制使用 antd + TailwindCSS
- 复杂布局用 `GlassCard` 包装
- 写操作必经 `<EmptyState />` / `<ErrorBoundary />` / `<AsyncContent />`
- 复用 `PageHeader` / `ViewToolbar` 等共享组件
- 遵守 `.trae/skills/frontend-ui-components-skill/frontend-rules.md`

---

## 7. TypeScript 约定

- 严格模式开启（`strict: true`）
- 优先 `unknown` + 类型守卫，少用 `any`
- 共享类型从 `packages/contracts` 引用

---

## 8. 开发命令

```bash
# 启动（默认 http://127.0.0.1:5173/）
pnpm dev:ui

# 类型检查
pnpm -C packages/client-ui exec tsc -b --noEmit

# 构建
pnpm -C packages/client-ui build

# 单测
pnpm -C packages/client-ui exec vitest run
```

UI 通过 Vite proxy 把 `/api/*` 转发到 server（默认 `127.0.0.1:7711`），无需关心 CORS。

---

## 9. 详细分项

- 组件规则：[components.md](./components.md)
- 当前状态：[current-state.md](./current-state.md)
- 详细设计（兼容旧版）：[`../frontend/client-ui-design.md`](../../frontend/client-ui-design.md)（待 R5 归档）
