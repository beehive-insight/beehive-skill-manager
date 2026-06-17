# 当前 Sprint · 2026-07-08 ~ 2026-07-22

> 本周期为 **文档收敛 + 紧急修复** 双线 sprint。
> 详细任务卡片见各 TASK-XXX.md。

---

## 🎯 本周期目标

1. **紧急**：修复 server 包 tsc / build 错误（阻塞发版）
2. **基础**：完成文档体系收敛（R4-R7 收口）
3. **启动**：V2.x Source 扩展 A1（HTTP tarball）调研 / 选型

---

## P0（必须完成）

| ID | 标题 | 负责 | 状态 |
|---|---|---|---|
| [TASK-2026-07-08-001](./TASK-2026-07-08-001-fix-server-tsc.md) | 修复 server 包 tsc / build 错误 | — | 🟡 进行中 |
| TASK-2026-07-08-002 | 文档体系收敛（R4-R7） | AI 助手 | ✅ 已完成 → [done/2026-07/](./done/2026-07/) |

## P1（应该完成）

| ID | 标题 | 负责 | 状态 |
|---|---|---|---|
| [TASK-2026-07-08-003](./TASK-2026-07-08-003-http-source-spike.md) | V2 A1 HTTP tarball source 调研 | — | ⏳ 待启动 |

## P2（可以做）

| ID | 标题 | 负责 | 状态 |
|---|---|---|---|
| — | — | — | — |

---

## 阻塞项

- 无

---

## 已完成

- [TASK-2026-07-08-002 文档体系收敛](./done/2026-07/TASK-2026-07-08-002-doc-converge.md)（2026-07-08）
  - 30 份新文档（architecture/ design/ tasks/ frontend/ backend/ + README）
  - 10 个旧文件归档到 `archive/2026-Q1-Q2/`
  - `AGENTS.md` 改写为唯一对外入口
  - 删除 `project-context-skill`（职能被新文档体系覆盖）
  - 5 行口诀融入新文档（路径穿越防护 + 工作流约束）

---

## 当前基线快照（2026-07-08）

| 项 | 状态 |
|---|---|
| `pnpm -C packages/server exec vitest run` | ✅ 16 files / 240 / 240 passed |
| `pnpm -C packages/client-ui exec vitest run` | ✅ 2 files / 19 / 19 passed |
| `pnpm -C packages/client-ui exec tsc -b --noEmit` | ✅ 0 错 |
| `pnpm -C packages/client-ui build` | ✅ 通过（chunk warning） |
| `pnpm -C packages/server exec tsc -b --noEmit` | ❌ **2 个 TS6310 错误** |
| `pnpm -C packages/server build` | ❌ 失败 |

> 详细：[../architecture/03-current-state.md §3](../architecture/03-current-state.md)
