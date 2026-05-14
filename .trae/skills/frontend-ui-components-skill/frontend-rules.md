# 前端组件规范

## 1. 组件导出规范

### 使用 Named Export

- **所有组件必须使用 `export function ComponentName`**，禁止使用 `export default`
- 目录结构：`components/xxx/index.tsx`，在 index.tsx 中直接导出
- 引用方式：`import { ComponentName } from '@/components/xxx'`

```tsx
// ✅ 正确
export function ApiErrorAlert(props: Props) {
  // ...
}

// ❌ 错误
export default function ApiErrorAlert(props: Props) {
  // ...
}
```

### 原因

- IDE 自动导入时直接显示组件名，不会出现 ambiguous 提示
- TypeScript 的 `export type { ... }` 与 named export 完全对齐
- 重构时改名/删掉会明确报错，不会漏掉残留
- barrel file（`index.ts`）统一导出时更简洁

## 2. Ant Design 组件使用规范

### Modal

- 必须使用 `destroyOnHidden`（避免 `destroyOnClose`）

```tsx
// ✅ 正确
<Modal destroyOnHidden ...>

// ❌ 错误
<Modal destroyOnClose ...>
```

### Alert

- 必须使用 `title`（避免 `message`）

```tsx
// ✅ 正确
<Alert title="警告信息" ...>

// ❌ 错误
<Alert message="警告信息" ...>
```

### Table 选中行颜色

- 在暗色主题下，Table 选中行颜色不能为白色或过于刺眼。
- 必须统一在 `theme.ts` 中配置 `rowSelectedBg` 和 `rowSelectedHoverBg`。

```tsx
// ✅ 正确
Table: {
  rowSelectedBg: "rgba(99, 102, 241, 0.2)",
  rowSelectedHoverBg: "rgba(99, 102, 241, 0.3)",
}
```

### Input/Select Placeholder 颜色

- 在暗色主题下，Input 或 Select 的 placeholder 颜色必须清晰可见，不能与背景色混淆。
- 必须统一在 `theme.ts` 的 `token` 中配置 `colorTextPlaceholder`。

```tsx
// ✅ 正确
token: {
  colorTextPlaceholder: "rgba(255, 255, 255, 0.35)",
}
```

## 3. ahooks 最佳实践

### 状态管理

- 多个相关状态使用 `useSetState` 统一管理

```tsx
// ✅ 正确
const [state, setState] = useSetState<{
  selectedFile: string | null;
  expandedKeys: string[];
  limit: number;
}>({
  selectedFile: null,
  expandedKeys: [],
  limit: 200_000
});
```

- 函数使用 `useMemoizedFn` 保持最新依赖

```tsx
// ✅ 正确
const handleSelect = useMemoizedFn((keys: string[]) => {
  // ...
});
```

### 避免重复计算

- 重复调用的值（如 `trim()`）抽出来定义常量

```tsx
// ✅ 正确
const skillId = (sp.get("skillId") ?? "").trim();

// ❌ 错误
if (!skillId.trim()) { ... } // 多次调用
```

## 4. 通用组件封装

### 异步内容展示

使用 `AsyncContent` 组件统一管理 loading / error / empty / content 状态

```tsx
import { AsyncContent } from '@/components/async-content';

<AsyncContent
  loading={req.loading}
  error={req.error}
  empty={!data}
  emptyTitle="No data"
>
  <div>{data}</div>
</AsyncContent>
```

## 5. 目录与命名规范

- `pages/` 和 `components/` 内的文件使用小写或 `xxx-xxx` 命名
- 组件以目录 + `index.tsx` 作为出口
- 避免多层大写文件/目录
