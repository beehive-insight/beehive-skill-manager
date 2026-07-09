# 05 · 关键机制（Key Mechanisms）

> 项目的"不变式"——这些机制不能轻易改动，是稳定性根基。

---

## 1. Drift 不静默覆盖

### 1.1 核心规则

> 任何 install / upgrade 操作遇到 `project_modified`，**必须**显式选择 push / discard / abort。

### 1.2 实现位置

| 层级 | 文件 | 关键导出 |
|---|---|---|
| 类型 | `packages/contracts/src/index.ts` | `DriftSummary` / `OperationConflict` / `AllowedConflictAction` |
| 算法 | `packages/core/src/skills/drift.ts` | drift 检测函数 |
| CLI | `packages/cli/src/commands/install.ts` / `upgrade.ts` | 提示 + collect 用户选择 |
| Server | `packages/server/src/features/projects/*-service.ts` | `prepare` 返回 `conflict`，`apply` 接收 `resolutions` |
| UI | `packages/client-ui/src/pages/projects/components/...` | ActionCard / ConfirmDialog |

### 1.3 数据流

```
install/upgrade 触发
   ↓
core: detect drift
   ↓
有 drift？ ─ 否 → 直接 install/upgrade
   ↓ 是
返回 OperationConflict{ kind: 'drift', allowedActions: [push, discard, abort] }
   ↓
UI / CLI 展示冲突 + collect 用户选择
   ↓
调用方传入 ConflictResolution{ skillId, action }
   ↓
core 执行对应操作
   ├─ push：把 project 端修改回灌 workspace
   ├─ discard：备份 project 端内容，按源覆盖
   ├─ abort：取消
   └─ backup：保留 project 端为 .bak，按源覆盖
```

---

## 2. Workspace ↔ Project 平级（不是父子）

### 2.1 核心规则

> Workspace 不是 project 的父级，project 也不是 workspace 的子模块。两者平级，独立存在。

### 2.2 为什么这样设计

- **多对一**：一个 workspace 可被任意多个 project 引用（"集中创作源"）
- **一对多**：一个 project 可从任意多个 workspace 拉取 skill
- **避免耦合**：不强制 project 在 workspace 内

### 2.3 数据流方向

```
workspace → project（install / upgrade）   # 真源 → 消费
project   → workspace（push）             # 消费 → 回灌真源
```

> 这两个方向**只有显式触发才会发生**，不会自动同步。

### 2.4 AI 容易犯错的地方

`buildTopologySegment()` 注入 system prompt 明确禁止"workspace 是 project 父级"等错误类比。

---

## 3. Core 为准（避免重复实现）

### 3.1 核心规则

> 所有写操作（install / upgrade / uninstall / push / publish）**必须**经过 `packages/core`。
> CLI / Server / UI **禁止**独立实现写路径。

### 3.2 实施

| 操作 | core 入口 | 调者 |
|---|---|---|
| install | `core/installer/install-files.ts` | CLI install / Server install.apply |
| upgrade | `core/installer/install-files.ts` (upgrade 模式) | CLI upgrade / Server upgrade.apply |
| uninstall | `core/installer/uninstall.ts` | CLI uninstall / Server uninstall |
| push | `core/workspace/push.ts` | CLI push / Server push |
| publish | `core/sources/pack.ts` + `core/workspace/storage.ts` | CLI publish / Server publish |
| drift 检测 | `core/skills/drift.ts` | CLI / Server / Copilot tools |

### 3.3 违反示例（禁止）

- ❌ 在 `server` route handler 中直接 `fs.writeFile` 写 `.trae/skills/<id>/`
- ❌ 在 `client-ui` 端 import `core` 调 install
- ❌ 在 `cli` 中重写一份 install 逻辑
- ✅ 一律经 core service 函数

---

## 4. 安全默认（不启用公网源）

### 4.1 核心规则

> - 默认**不启用**任何公网下载源
> - 敏感配置（token / 内网地址 / apiKey）**不得在代码中提供默认值**
> - 任何新 source 类型必须**显式配置 + 显式确认**

### 4.2 当前可用 source

| Source | 描述 | 默认启用 | 启用方式 |
|---|---|---|---|
| `workspace` | workspace 真源 | ✅ | 默认 |
| `dir` | 外部本地目录 | ✅ | manifest 中指定 |
| `artifact` | 已发布的 tgz | ✅ | install 时由版本号解析（隐式） |
| `git` | Git 远程 | ❌ | 路线图 A2 |
| `http` | HTTP tarball | ❌ | 路线图 A1 |
| `registry` | 注册中心 | ❌ | 路线图 A3 |

### 4.3 敏感信息处理

- **apiKey 脱敏**：AI config 回显用 `***<last4>` 形式
- **apiKey patch 语义**：`undefined`=保留 / `null`=清空 / `""`=清空 / `"sk-..."`=覆盖
- **路径脱敏**：Copilot tools 不输出 `absDir`，只暴露 basename / 相对路径
- **环境变量**：`process.env.BEEHIVE_*` 系列统一在 `config/env.ts` 处理

详细：[../rules/safe-rule.md](../rules/safe-rule.md)

---

## 5. 统一版本（lockedstep）

### 5.1 核心规则

> 所有 `@beehive-insight/skill-*` 包在一次 release 中使用同一个版本号。

### 5.2 实施

- 顶层 `package.json` 中 `version` 字段是唯一来源
- 各子包 `version` 通过 workspace 引用，不单独 bump
- 发版流程：顶层 bump → 各子包引用保持一致

---

## 6. 分段流式超时

### 6.1 核心规则

> Copilot chat 流式响应必须使用**两段超时**，避免单一 15s/30s 误杀首包或长思考。

### 6.2 配置

```typescript
// packages/server/src/features/ai/chat/stream-timeout.ts
STREAM_FIRST_CHUNK_TIMEOUT_MS = 120_000  // 覆盖模型思考 + 工具决策 + 工具执行
STREAM_IDLE_CHUNK_TIMEOUT_MS  = 60_000   // 已开流后 chunk 间隔
```

### 6.3 行为

- **首包前**：等待首个字节最长 120s
- **首包后**：每两个 chunk 间隔最长 60s
- **触发**：`StreamChunkTimeoutError` → 端到端返回明确错误（带 `phase` / `waitedMs` / `timeoutMs` / `chunksBeforeTimeout`）

### 6.4 禁止

- ❌ 退回到单一 15s 超时
- ❌ 前端基于时间猜"卡死"

---

## 7. Tool 执行直连 service（禁 HTTP 自调）

### 7.1 核心规则

> Copilot tool 的 `execute` 函数**直接调用 service 层**，**禁止**通过 HTTP fetch 自调用本机 API。

### 7.2 原因

- HTTP 自调：额外序列化 + 鉴权 + 网络抖动 + 难以追踪
- 直连 service：复用已有校验 + 简单调用栈 + 易测试

### 7.3 实施

```typescript
// packages/server/src/features/ai/chat/tools.ts
import { listInstalledSkillsService } from "../../projects/projects-service.js";

tool({
  name: "listInstalledSkills",
  execute: async (input, ctx) => {
    // ✅ 直接调 service
    return await listInstalledSkillsService({ projectId: input.projectId });
  }
});
```

---

## 8. ActionType 封闭枚举

### 8.1 核心规则

> 6 种 `ActionType` 是封闭枚举（`execute_install` / `execute_upgrade` / `execute_push` / `execute_publish` / `execute_uninstall` / `request_clarification`），新增必须严格审批。

### 8.2 实施位置

- 类型：[packages/client-ui/src/pages/copilot/utils/action-types.ts](../../packages/client-ui/src/pages/copilot/utils/action-types.ts)
- 服务端校验：[packages/server/src/features/ai/chat/...](../../packages/server/src/features/ai/chat/)

### 8.3 严格审批

新增 ActionType 涉及：
- 类型定义扩展
- Server 端解析 + 路由
- UI 端 ActionCard 渲染
- 安全评审（是否有"非显式执行"风险）

---

## 9. debug logger（统一日志）

### 9.1 实施位置

- 实现：`packages/server/src/shared/log/debug-logger.ts`
- API：`debugLog` / `timeAsync` / `timeSync`

### 9.2 行为

- 落盘位置：`<server 包根>/public/logs/debug-<date>.log`
- 敏感字段自动脱敏（`apiKey` / `Bearer ...` / `sk-...`）
- **禁止**引入 pino / winston 等新日志库

### 9.4 埋点约定

主要事件命名：

- `chat.start` / `chat.config-load` / `chat.workspace-config-load` / `chat.history-load` / `chat.agent-create` / `chat.preflight-done` / `chat.first-chunk` / `chat.stream-timeout` / `chat.done` / `chat.error`
- `snapshot.artifacts`（count / concurrency）
- `workspace.snapshot` / `project.snapshot`
- 各种 `tool.<name>.call` / `tool.<name>.result`

---

## 10. 路径穿越防护（来自 `project-context-skill` 历史经验）

### 10.1 核心规则

> 任何 tar / 解压 / 文件写入操作，**必须**对 entry 路径做越界检查。

### 10.2 实施位置

- `packages/core/src/installer/extract.ts`（tgz 解压）
- `packages/server/src/features/workspace/workspace-doc-service.ts`（文档读取）

### 10.3 检查项

- ❌ `..` 相对路径
- ❌ 绝对路径（`/foo` `C:\foo`）
- ❌ 盘符（Windows）
- ❌ 符号链接越界（resolve 后不在目标目录内）
- ✅ 使用 `path.posix` 处理跨平台
- ✅ resolve 后必须以目标目录为前缀

### 10.4 批量执行失败即停

- 任何批量操作（多 skill install / 多 file hash）**第一个失败立即停止**
- 已成功的部分写入 `state.json`，等待用户决定（不静默回滚）
- 详细：[`packages/core/src/installer/install-files.ts`](../../packages/core/src/installer/install-files.ts)

---

## 11. Multi-Target Canonical 分发（规划中）

> 本机制对应路线图 [§C2-C4](../design/03-roadmap.md#33-§c-multi-target-分发借鉴-vercel-agentsskills--pnpm-store-模式)。
> **当前尚未实现**，以下为目标设计。约束见 [../design/04-constraints.md §7.5](../design/04-constraints.md)。

### 11.1 核心规则

> `.agents/skills/<id>/` 是 canonical（单一事实来源），各 target 目录（`.trae/skills/<id>/` 等）通过 symlink 指向 canonical。

### 11.2 目标目录布局

```
<project>/
├── .agents/
│   └── skills/
│       └── <skill-id>/              # Canonical（真实文件 + meta.json）
│           ├── beehive-skill.json
│           ├── SKILL.md
│           ├── beehive-skill.meta.json
│           └── ...（skill 内容文件）
├── .trae/
│   └── skills/
│       └── <skill-id>               # Symlink → ../../.agents/skills/<skill-id>
├── .cursor/
│   └── skills/
│       └── <skill-id>               # Symlink → ../../.agents/skills/<skill-id>
```

### 11.3 与现有架构的关系

| 现有 | 增强后 | 变化 |
|---|---|---|
| `getSkillDir()` 直接返回 `.trae/skills/<id>/` | 返回 `.agents/skills/<id>/`（canonical） | layout.ts 改 |
| `meta.target: string` | `meta.target: string \| string[]` | types.ts 扩展 |
| install 写到 target 目录 | install 写到 canonical + 创建 target symlink | install-files.ts 增强 |
| drift 在 target 检测 | drift 在 canonical 检测（一次即可） | drift.ts 适配 |
| uninstall 直接删目录 | uninstall 删 symlink + 引用计数判断是否删 canonical | uninstall.ts 增强 |

> **关键**：这是增量增强，不是重构。单 target 安装（无 canonical 层）继续工作。

### 11.4 安装流程（目标）

```
1. 解析 source → 获取 tarball
2. 解压到 .agents/skills/<id>/（canonical）
3. 计算 baseline + 写 meta.json（meta.target = ["trae", "cursor"]）
4. 对每个 target：
   a. 创建 target 目录（如 .trae/skills/）
   b. symlink-dir: 创建 .trae/skills/<id> → .agents/skills/<id>
   c. Windows 上自动用 junction
5. 更新 beehive-manifest.state
```

### 11.5 删除流程（目标）

```
1. 对要删除的 target：
   a. 删除 symlink（.trae/skills/<id>）
   b. 从 meta.target 数组移除该 target
2. 检查 meta.target 是否为空：
   a. 不为空 → 更新 meta.json，保留 canonical
   b. 为空 → 删除 canonical 目录（.agents/skills/<id>/）
3. 更新 beehive-manifest.state
```

### 11.6 drift 检测（目标）

- drift 在 canonical 目录（`.agents/skills/<id>/`）上检测一次
- symlink 透传：改 `.trae/skills/<id>/SKILL.md` 等于改 canonical
- 无需对每个 target 分别检测

### 11.7 实现依赖

- [`symlink-dir`](https://github.com/pnpm/symlink-dir)：pnpm 底层依赖，跨平台目录 symlink（Windows 用 junction，无需 Developer Mode）

---

## 12. 安全增强（规划中）

> 以下是与 vercel-skills 对比后发现的**安全缺口**补齐方案。
> 约束见 [../design/04-constraints.md §7.4](../design/04-constraints.md)。

### 12.1 终端转义清理（CWE-150 防御）

> skill 内容里的 ANSI 转义码可在终端中清屏、改标题、伪造输出。

**现状**：完全未实现。

**目标**：新增 `packages/core/src/utils/sanitize.ts`，剥离六类终端转义序列：

| 类型 | 正则 | 说明 |
|---|---|---|
| CSI | `/\x1b\[[0-9;?]*[ -\/]*[@-~]/g` | `ESC[...final` |
| OSC | `/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g` | `ESC]...BEL/ST` |
| DCS/PM/APC | `/\x1b[OPX^_][^\x1b]*\x1b\\/g` | 设备控制串 |
| 两字节 escape | `/\x1b[@-\\]_]/g` | `ESC + char` |
| C1 控制码 | `/[\x80-\x9f]/g` | 0x80-0x9F |
| 原始控制字符 | `/[\x00-\x08\x0b\x0c\x0e-\x1f]/g` | 保留 `\t` `\n` |

**应用点**：skill name / description / 文件内容的终端输出路径。

### 12.2 skillId 归一化（sanitizeName）

> 防止 skill id 含 `..`/`/`/空格 等危险字符。

**现状**：`getSkillIdFromPackageName` 只做 unscope（`@scope/name` → `name`），不过滤非法字符。

**目标**：新增 `sanitizeName`，规则：
- 非 `[a-z0-9._-]` 字符替换为 `-`
- 去除首尾 `.` 和 `-`
- 限制 255 字符
- 拒绝 `..` 路径穿越

### 12.3 路径安全统一入口

**现状**：`assertSafeRelativePath` 在 `uninstall.ts` 和 `push.ts` 各定义一次（重复代码）。

**目标**：统一到 `packages/core/src/utils/path-safety.ts`，导出：
- `sanitizeName(name: string): string`
- `isPathSafe(base: string, target: string): boolean`
- `pathsOverlap(a: string, b: string): boolean`
- `isSubpathSafe(subpath: string): boolean`
