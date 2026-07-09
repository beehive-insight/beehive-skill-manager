# 04 · 硬约束

> 产品级的硬约束。所有实现、任务、PR 必须遵守。
> 实现级硬约束见 [../architecture/05-key-mechanisms.md](../architecture/05-key-mechanisms.md)
> 安全规则见 [../rules/safe-rule.md](../rules/safe-rule.md)

---

## 1. Core 为准

> 所有写操作（install / upgrade / uninstall / push / publish）**必须**经过 `packages/core`。
> CLI / Server / UI **禁止**独立实现写路径。

### 1.1 违反示例

- ❌ 在 `server` route handler 中直接 `fs.writeFile` 写 `.trae/skills/<id>/`
- ❌ 在 `client-ui` 端 import `core` 调 install
- ❌ 在 `cli` 中重写一份 install 逻辑

### 1.2 正确做法

- ✅ CLI → core 函数 import
- ✅ Server → service.ts → core 函数 import
- ✅ UI → server HTTP → service → core

---

## 2. Drift 不静默覆盖

> 任何 install / upgrade 操作遇到 `project_modified`，**必须**显式选择 push / discard / abort / backup。

### 2.1 不允许的"优化"

- ❌ 默认 `discard` 减少步骤
- ❌ 静默 push（用户不知情）
- ❌ `--force` 跳过 drift 检查

### 2.2 允许的"优化"

- ✅ 在 UI 上提供清晰的"一键三选"对话框
- ✅ ActionCard 必填二次确认

---

## 3. 安全默认

### 3.1 敏感配置无默认值

- ❌ 代码中写 `apiKey: "sk-..."`
- ❌ 代码中写 `baseURL: "https://internal.example.com"`
- ❌ 代码中写 `password: "admin"`

### 3.2 默认不启用公网源

| 源 | 默认 |
|---|---|
| `workspace` | ✅ |
| `dir` | ✅ |
| `artifact` | ✅（隐式） |
| `git` | ❌ 显式启用 |
| `http` | ❌ 显式启用 |
| `registry` | ❌ 显式启用 |

### 3.3 apiKey 处理

- 永远不回显原值
- 存储脱敏（`***<last4>`）
- patch 语义：`undefined`=保留 / `null`=清空 / `""`=清空 / `"sk-..."`=覆盖

### 3.4 路径脱敏

- Copilot tools 不输出 `absDir`
- 只暴露 basename / 相对路径

---

## 4. 显式确认（绝不静默执行）

> 所有写操作必须由用户显式确认。

### 4.1 触发场景

| 场景 | 确认方式 |
|---|---|
| CLI install/upgrade | 命令本身触发（无 drift 时） |
| CLI push | 命令本身触发 |
| Server API | 调用方负责确认 |
| Copilot ActionCard | UI 强制 confirm |

### 4.2 允许的"非交互"

- ✅ CLI 一次性命令（用户已显式触发）
- ✅ CI/CD 场景（用户配 `--yes` + 显式配置）
- ❌ Copilot 跳过 ActionCard

---

## 5. ActionType 封闭枚举

> 6 种 `ActionType`（`execute_install` / `execute_upgrade` / `execute_push` / `execute_publish` / `execute_uninstall` / `request_clarification`）是封闭的。
> 新增必须严格审批。

### 5.1 审批流程

1. 在 [../tasks/](../tasks/) 写"申请新增 ActionType XXX"任务
2. 描述业务场景 + 安全评审（是否有"非显式执行"风险）
3. 涉及：类型定义扩展 + Server 解析 + UI ActionCard + 安全评审

---

## 6. 统一版本（lockedstep）

> 所有 `@beehive-insight/skill-*` 包在一次 release 中使用同一个版本号。

### 6.1 实施

- 顶层 `package.json` 中 `version` 字段是唯一来源
- 各子包 `version` 通过 workspace 引用，不单独 bump

---

## 7. 依赖锁定

### 7.1 锁定版本

来自 `pnpm-workspace.yaml`：

- `vite@8.0.14`
- `@ai-sdk/gateway@3.0.133`
- `@ai-sdk/openai@3.0.72`
- `@ai-sdk/provider-utils@4.0.30`
- `ai@6.0.207`

### 7.2 禁止

- ❌ 随意升级/降级
- ❌ 新增未在白名单的依赖
- ❌ 引入新的 HTTP 框架 / 日志库

### 7.3 允许

- ✅ `esbuild` 可运行构建脚本
- ✅ 修复性更新（必须走 PR 评审）

---

## 7.4 安全缺口补齐（来自 vercel-skills 对比）

> 以下是与 vercel-skills 对比后发现的**安全缺口**，必须补齐。

| 缺口 | 现状 | 要求 | 借鉴来源 |
|---|---|---|---|
| **终端转义清理** | 完全没有——skill 内容里的 ANSI 码可攻击终端（CWE-150） | 新增 `sanitize.ts`，剥离 CSI/OSC/DCS/C1 六类转义序列 | vercel-skills `sanitize.ts` |
| **skillId 归一化** | 只做 unscope，不防 `..`/`/`/空格 | 新增 `sanitizeName`，过滤非法字符 + 限长 255 | vercel-skills `installer.ts:sanitizeName` |
| **路径安全统一入口** | 散落 4+ 处重复定义 | 统一 `isPathSafe`/`pathsOverlap`/`isSubpathSafe` | vercel-skills `installer.ts` |
| **frontmatter JS RCE** | 用 JSON.parse 天然无此风险（保持） | 如引入 SKILL.md frontmatter 解析，**必须拒绝** `---js` 格式 | vercel-skills `frontmatter.ts` |

**优先级**：终端转义清理 > skillId 归一化 > 路径安全统一。

---

## 7.5 Multi-Target Canonical 架构约束

> 当实现 multi-target 分发（路线图 §C2）时，必须遵守以下约束。

### 约束 1：`.agents/skills/` 为 canonical

- canonical 目录是**唯一真实文件存储**，各 target 目录是 symlink
- 真实文件 + `beehive-skill.meta.json` 只存在于 canonical
- 禁止在 target 目录（如 `.trae/skills/`）中存放独立 copy

### 约束 2：不用 hardlink

- skill 文件**可变**（用户会本地修改，drift 是核心场景）
- hardlink 共享 inode，改一边全变——破坏 drift 检测
- **必须用 symlink**（目录级），通过 `symlink-dir` 处理 Windows junction

### 约束 3：drift 在 canonical 检测

- 所有 target 通过 symlink 指向 canonical，drift 只需检测一次
- 禁止对每个 target 分别检测 drift（语义上它们是同一份文件）

### 约束 4：删除需引用计数

- 删除某 target 时：先删 symlink，检查其他 target 是否还在引用 canonical
- **最后一个** target 删除时，才删 canonical 真实文件
- 禁止直接删 canonical 而不管其他 target

### 约束 5：向后兼容

- 现有单 target 安装（无 canonical 层）必须继续工作
- canonical 层是**增量增强**，不是重构
- `meta.target` 从 `string` 扩展为 `string | string[]`，旧值向后兼容

---

## 8. 测试基线

任何合并前必须满足：
- ✅ `pnpm -C packages/client-ui exec vitest run` 0 错
- ✅ `pnpm -C packages/client-ui exec tsc -b --noEmit` 0 错
- ✅ `pnpm -C packages/core exec tsc -b --noEmit` 0 错
- ✅ `pnpm -C packages/contracts exec tsc -b --noEmit` 0 错
- ✅ `pnpm -C packages/cli exec tsc -b --noEmit` 0 错
- ⚠️ `pnpm -C packages/server exec tsc -b --noEmit`（**当前有 2 个 TS6310 错误待修**）
- ⚠️ `pnpm -C packages/server build`（同上）

详细：[../architecture/03-current-state.md §3](../architecture/03-current-state.md)

---

## 9. 工作流约束（来自 `project-context-skill` 历史经验）

### 9.1 新增 npm 依赖

> **必须先暂停、等用户安装，再继续任务。**

- ✅ AI 助手可改 `package.json` 的 `dependencies` / `devDependencies`
- ❌ **不**直接跑 `pnpm install`（可能引入不可控副作用）
- ✅ 改完后**告知用户暂停**，等用户手动 `pnpm install` 完成
- ✅ 恢复后**继续推进**——不算任务中断

> 原因：避免 AI 助手在用户不知情时下载、解析、构建大依赖；保护 [§7 依赖锁定](#7-依赖锁定)。

### 9.2 修改设计/计划文档

> **不静默修改 design/plan 文档。**

- ❌ 不在工作过程中改 `design/` / `architecture/` / `tasks/`
- ❌ 不擅自更新 baseline 数字
- ❌ 不擅自归档或删除文档
- ✅ 改前**必须先问用户**（"要更新到哪一节 / 是否标记完成 / 是否调整范围"）
- ✅ 文档更新统一在 acceptance / 拍板阶段完成

> 原因：避免 AI 助手"自说自话"维护文档；保持设计意图与代码同步。
