# 任务卡片模板

> 复制本文件 → 命名 `TASK-YYYY-MM-DD-NNN-<slug>.md` → 填充各段。
> 命名规范见 [../README.md](../README.md)。

---

# TASK-YYYY-MM-DD-NNN · <一句话标题>

> **状态**：🟡 进行中 / ✅ 已完成 / ❌ 取消 / ⏸️ 阻塞
> **优先级**：P0 / P1 / P2
> **创建**：YYYY-MM-DD
> **完成**：（状态变化时填）
> **负责人**：（接手者）
> **Sprint**：[../../current-sprint.md](../../current-sprint.md) 或 [../../backlog.md](../../backlog.md)

---

## 1. 目标（一句话）

> 用一句话说明"做完后世界会变成什么样"。

## 2. 来源

- **产品需求**：[../../../design/00-product-vision.md](../../../design/00-product-vision.md) §X
- **路线图**：[../../../design/03-roadmap.md](../../../design/03-roadmap.md) §X
- **架构基线**：[../../../architecture/XX-*.md](../../../architecture/)（如适用）
- **借鉴**：（如借鉴 Vercel Skills / 其他项目，写明链接）

## 3. 任务清单

- [ ] 子任务 1
- [ ] 子任务 2
- [ ] 子任务 3
- [ ] 单测覆盖
- [ ] 文档更新（[../../../architecture/](../../../architecture/) [../../../design/](../../../design/) [../../../frontend/](../../../frontend/) [../../../backend/](../../../backend/)）
- [ ] 任务卡片完成 + 归档

## 4. 验收标准

> 参考 [../../../design/05-acceptance.md](../../../design/05-acceptance.md)

### 4.1 功能

- [ ] 场景 X 可用
- [ ] 场景 Y 可用

### 4.2 安全

- [ ] 不破坏 drift 不静默覆盖
- [ ] 不引入静默执行
- [ ] API key / 路径不外泄（如适用）

### 4.3 测试

- [ ] `pnpm -C packages/server exec vitest run` 通过
- [ ] `pnpm -C packages/client-ui exec vitest run` 通过
- [ ] `pnpm -C packages/core exec vitest run` 通过
- [ ] `pnpm -C packages/cli exec vitest run` 通过
- [ ] `pnpm -C packages/contracts exec vitest run` 通过
- [ ] `pnpm -C packages/server exec tsc -b --noEmit` 0 错
- [ ] `pnpm -C packages/client-ui exec tsc -b --noEmit` 0 错
- [ ] `pnpm -C packages/core exec tsc -b --noEmit` 0 错
- [ ] `pnpm -C packages/contracts exec tsc -b --noEmit` 0 错
- [ ] `pnpm -C packages/cli exec tsc -b --noEmit` 0 错
- [ ] `pnpm -C packages/server build` 0 错
- [ ] `pnpm -C packages/client-ui build` 0 错

### 4.4 端到端

- [ ] 场景 1：<具体描述>
- [ ] 场景 2：<具体描述>

### 4.5 文档

- [ ] [../../../architecture/03-current-state.md](../../../architecture/03-current-state.md) §3 baseline 数字更新
- [ ] 相关 architecture/ 文档更新
- [ ] CHANGELOG / release notes 写明

## 5. 约束

- 🚫 不绕过 core 写文件
- 🚫 不静默覆盖 drift
- 🚫 不静默执行写操作
- 🚫 不写死 API key / 内网地址
- 🚫 不引入未在白名单的依赖
- 🚫 不引入新的 HTTP 框架 / 日志库
- 🚫 不引入未审批的 ActionType
- 🚫 不破坏 Windows 兼容性

## 6. 实现笔记

> （实现过程中填，重要的"为什么"放这里）

## 7. 风险与缓解

| 风险 | 缓解 |
|---|---|
| 风险 1 | 缓解 1 |
| 风险 2 | 缓解 2 |

## 8. 变更日志

| 日期 | 变更 |
|---|---|
| YYYY-MM-DD | 创建 |
| YYYY-MM-DD | 状态变更 / 重要更新 |
