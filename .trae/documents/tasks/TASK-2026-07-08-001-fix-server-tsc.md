# TASK-2026-07-08-001 · 修复 server 包 tsc / build 错误

> **状态**：🟡 进行中
> **优先级**：P0
> **创建**：2026-07-08
> **负责人**：（待指派）
> **Sprint**：[../../current-sprint.md](../../current-sprint.md)

---

## 1. 目标（一句话）

> 让 `pnpm -C packages/server exec tsc -b --noEmit` 和 `pnpm -C packages/server build` 全部 0 错，恢复发版前置条件。

## 2. 来源

- **基线**：[../../../architecture/03-current-state.md §3](../../../architecture/03-current-state.md)
- **硬约束**：[../../../design/04-constraints.md §8 测试基线](../../../design/04-constraints.md)
- **验收**：[../../../design/05-acceptance.md §4 回归验收](../../../design/05-acceptance.md)

## 3. 已知问题（2026-07-08 实测）

### 3.1 TS6310 错误（2 个）

```
packages/server/tsconfig.json(22,18): error TS6310:
  Referenced project 'E:/.../packages/core' may not disable emit.

packages/server/tsconfig.json(22,41): error TS6310:
  Referenced project 'E:/.../packages/contracts' may not disable emit.
```

**根因**：`core` 和 `contracts` 的 `tsconfig.json` 设了 `noEmit: true`（合理，因为它们是库），但 `server` 用 `references` 引用了它们，TS 8.x 不允许在项目引用中引用 `noEmit` 项目。

### 3.2 `thinking` 字段缺失（3 个）

```
src/features/ai/config/service.test.ts(227,30): error TS2345:
  Property 'thinking' is missing in type ... but required in type
  '{ provider: "openai" | "openrouter" | "ollama" | "deepseek"; modelName: string;
     thinking: "off" | "auto"; baseURL?: string | undefined; apiKey?: string | undefined; }'

src/features/ai/config/service.test.ts(233,9): error TS2741:
  Property 'thinking' is missing ...

src/features/ai/config/service.ts(137,9): error TS2741:
  Property 'thinking' is missing ...
```

**根因**：`AIConfig` schema 在 `contracts` 中要求 `thinking: "off" | "auto"`，但 `service.ts` / `service.test.ts` 的对象字面量未补这个字段。

## 4. 任务清单

- [ ] **3.1 修复**：
  - 方案 A（推荐）：改 `packages/server/tsconfig.json` 用 `paths` 替代 `references`，避免 `noEmit` 冲突
  - 方案 B：把 `core` / `contracts` 的 `noEmit` 去掉（但这违反库的最佳实践）
  - 选定方案后实施
  - 验证：`pnpm -C packages/server exec tsc -b --noEmit` 无 TS6310
- [ ] **3.2 修复**：
  - 在 `service.ts:137` 补 `thinking: "off"`（默认值）
  - 在 `service.test.ts:227, 233` 补 `thinking: "off"`
  - 验证：`pnpm -C packages/server exec tsc -b --noEmit` 无 TS2741 / TS2345
- [ ] **全量测试**：`pnpm -C packages/server exec vitest run` 仍 240/240
- [ ] **全量 build**：`pnpm -C packages/server build` 0 错
- [ ] **回归**：`pnpm -C packages/client-ui exec vitest run && exec tsc -b --noEmit && build` 不破
- [ ] **文档更新**：
  - [../../../architecture/03-current-state.md §3](../../../architecture/03-current-state.md) baseline 数字更新（从 ❌ 改 ✅）
  - 写本任务卡片的"实现笔记"段

## 5. 验收标准

### 5.1 必过

- [ ] `pnpm -C packages/server exec tsc -b --noEmit` 0 错
- [ ] `pnpm -C packages/server build` 0 错
- [ ] `pnpm -C packages/server exec vitest run` 仍 240/240
- [ ] `pnpm -C packages/client-ui exec vitest run` 仍 19/19
- [ ] `pnpm -C packages/client-ui exec tsc -b --noEmit` 仍 0 错
- [ ] `pnpm -C packages/client-ui build` 仍通过
- [ ] `pnpm -C packages/core exec tsc -b --noEmit` 仍 0 错
- [ ] `pnpm -C packages/contracts exec tsc -b --noEmit` 仍 0 错
- [ ] `pnpm -C packages/cli exec tsc -b --noEmit` 仍 0 错

### 5.2 端到端

- [ ] 启 `pnpm dev:server`，`GET /api/health` 200
- [ ] 启 `pnpm dev:ui`，打开主页能加载

### 5.3 文档

- [ ] baseline 数字更新
- [ ] 任务卡片 6 段"实现笔记"填写

## 6. 约束

- 🚫 不绕过 core 写文件
- 🚫 不静默覆盖 drift
- 🚫 不写死 API key
- 🚫 不引入未在白名单的依赖
- 🚫 不破坏现有测试用例（240/240 不能少）
- 🚫 不破坏 Windows 兼容性

## 7. 实现笔记

> （实施时填）

## 8. 风险与缓解

| 风险 | 缓解 |
|---|---|
| 改 `tsconfig.json` 引用方式可能引入新错误 | 改前先 `tsc --noEmit` 跑一次 baseline 对比 |
| 加 `thinking: "off"` 默认值可能影响 runtime 行为 | 查 `provider.ts` 确认默认值是否已被处理（避免双重处理） |
| 升级 `@ai-sdk/openai` / `ai` 解决 TS6310 是诱惑 | 🚫 禁止（会触发 `minimumReleaseAge` 检查失败） |

## 9. 变更日志

| 日期 | 变更 |
|---|---|
| 2026-07-08 | 任务创建（R0 baseline 发现） |
