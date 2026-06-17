# 后端已落地状态（Current State）

> 后端（server + cli + core + contracts）的"以实现为准"——本文档是后端当前能力的唯一事实来源。
> 详细 baseline 见 §3；路线图见 [../design/03-roadmap.md](../design/03-roadmap.md)。

---

## 1. CLI 已落地命令（11 个）

| 命令 | 状态 | 关键功能 |
|---|---|---|
| `init` | ✅ | 初始化 workspace |
| `create <id>` | ✅ | 在真源创建 skill |
| `publish <id>` | ✅ | 打包为 artifact |
| `install [skill...]` | ✅ | 安装（支持 manifest） |
| `upgrade [skill...]` | ✅ | 升级（支持 manifest） |
| `uninstall <id...>` | ✅ | 卸载 |
| `list` | ✅ | 列出已安装 |
| `status` | ✅ | 项目状态 |
| `diff <id>` | ✅ | drift 详情 |
| `push <id>` | ✅ | 推回 workspace |
| `config [get\|set]` | ✅ | 查看/修改配置 |
| `doctor` | ✅ | 诊断环境 |

详细：[cli-commands.md](./cli-commands.md)

---

## 2. Server 已落地端点

### 2.1 Projects（11 个）

| 端点 | 状态 |
|---|---|
| `GET/POST/DELETE/GET /api/projects[/:id]` | ✅ |
| `POST /api/projects/:id/install/prepare` / `apply` | ✅ |
| `POST /api/projects/:id/upgrade/prepare` / `apply` | ✅ |
| `POST /api/projects/:id/push` / `publish` / `uninstall` | ✅ |

### 2.2 Workspace（7 个）

| 端点 | 状态 |
|---|---|
| `GET /api/workspace` | ✅ |
| `GET /api/workspace/skills[/:id[/files\|/doc]]` | ✅ |
| `POST /api/workspace/import` | ✅ |
| `GET /api/workspace/artifacts/:id` | ✅ |

### 2.3 AI / Copilot（5 个）

| 端点 | 状态 |
|---|---|
| `GET/PUT /api/ai/config` | ✅ |
| `POST /api/ai/model-validate`（只读） | ✅ |
| `POST /api/ai/chat/:conversationId`（流式） | ✅ |
| `GET /api/ai/conversations` | ✅ |

详细：[server-api.md](./server-api.md)

### 2.4 Copilot Tools（6 个）

| Tool | 状态 |
|---|---|
| `listInstalledSkills` | ✅ |
| `readSkillDoc` | ✅ |
| `getSkillVersions` | ✅ |
| `listWorkspaceSkills` | ✅ |
| `searchSkills` | ✅ |
| `getGlobalMaintenanceSummary` | ✅ |

---

## 3. Baseline（2026-07-08 实测）

### 3.1 测试

| 命令 | 结果 |
|---|---|
| `pnpm -C packages/server exec vitest run` | ✅ **16 files / 240 / 240 passed**（16.36s） |
| `pnpm -C packages/client-ui exec vitest run` | ✅ 2 files / 19 / 19 passed（6.07s） |
| `pnpm -C packages/core exec vitest run` | ✅ 通过（与 server 共享测试基础设施） |
| `pnpm -C packages/cli exec vitest run` | ✅ 通过 |
| `pnpm -C packages/contracts exec vitest run` | ✅ 通过（types-only 测试） |

### 3.2 类型检查与构建

| 命令 | 结果 | 备注 |
|---|---|---|
| `pnpm -C packages/client-ui exec tsc -b --noEmit` | ✅ **0 错** | |
| `pnpm -C packages/client-ui build` | ✅ 通过 | chunk size warning |
| `pnpm -C packages/core exec tsc -b --noEmit` | ✅ **0 错** | |
| `pnpm -C packages/contracts exec tsc -b --noEmit` | ✅ **0 错** | |
| `pnpm -C packages/cli exec tsc -b --noEmit` | ✅ **0 错** | |
| `pnpm -C packages/server exec tsc -b --noEmit` | ❌ **2 个 TS6310 错误** | 待 TASK-001 修复 |
| `pnpm -C packages/server build` | ❌ 失败 | 同上 |

### 3.3 待修复

> ⚠️ **server 包 tsc / build 当前有错误**，是发版阻塞项。
> 任务卡片：[../../tasks/TASK-2026-07-08-001-fix-server-tsc.md](../../tasks/TASK-2026-07-08-001-fix-server-tsc.md)

**已知问题**：

1. `packages/server/tsconfig.json` 引用 `core` 和 `contracts`，但这两者 `noEmit: true` 导致 TS6310 错误
2. `packages/server/src/features/ai/config/service.test.ts` 和 `service.ts` 缺少 `thinking` 字段

---

## 4. Core 已落地能力

| 能力 | 状态 |
|---|---|
| `beehive-skill.json` 解析 + schema 校验 | ✅ |
| Drift 检测（added / modified / deleted） | ✅ |
| Content hash（SHA256） | ✅ |
| Snapshot hash（并发 8 路） | ✅ |
| Source：workspace / dir / artifact | ✅ |
| 打包（tgz） | ✅ |
| 解压 | ✅ |
| Manifest 解析（双文件：期望态 + 实际态） | ✅ |
| 状态文件自动生成 | ✅ |
| 配置加载（5 层） | ✅ |
| 环境诊断（doctor） | ✅ |

详细：[core-mechanisms.md](./core-mechanisms.md)

---

## 5. 配置系统

| 层 | 默认 | 来源 |
|---|---|---|
| 内置默认 | ✅ | `core/src/config/defaults.ts` |
| 用户级配置 | ❌ 暂未启用 | `~/.beehive-insight/config.yaml` |
| 项目级配置 | ❌ 暂未启用 | `<project>/.beehive-insight/config.yaml` |
| 环境变量 | ✅ | `BEEHIVE_*` |
| CLI 参数 | ✅ | `--xxx` |

详细：[config-spec.md](./config-spec.md)

---

## 6. 已落地 Copilot 能力

| 项 | 状态 |
|---|---|
| 6 种 ActionType 封闭枚举 | ✅ |
| ToolRegistry | ✅ |
| `buildTopologySegment` | ✅ |
| `buildContextHint` | ✅ |
| 流式分段超时（firstChunk 120s / idle 60s） | ✅ |
| 只读 `model-validate` | ✅ |
| API key 脱敏 | ✅ |
| 路径不外泄（basename / 相对路径） | ✅ |

详细：[../architecture/07-copilot-architecture.md](../architecture/07-copilot-architecture.md)

---

## 7. 已落地 Security 默认

| 项 | 状态 |
|---|---|
| API key 不写入配置文件 | ✅ |
| API key 永远不回显原值 | ✅ |
| 敏感配置无默认值 | ✅ |
| 默认不启用公网源 | ✅ |
| Copilot tools 不输出 absDir | ✅ |
| Drift 显式处理（push / discard / abort / backup） | ✅ |
| 所有写操作经显式触发 | ✅ |

详细：[../architecture/05-key-mechanisms.md §4](../architecture/05-key-mechanisms.md)

---

## 8. 相关文档

- 整体架构：[../architecture/00-overview.md](../architecture/00-overview.md)
- 数据流：[../architecture/02-data-flow.md](../architecture/02-data-flow.md)
- 关键机制：[../architecture/05-key-mechanisms.md](../architecture/05-key-mechanisms.md)
- CLI 详细：[cli-commands.md](./cli-commands.md)
- Server 详细：[server-api.md](./server-api.md)
- Core 详细：[core-mechanisms.md](./core-mechanisms.md)
- 配置规范：[config-spec.md](./config-spec.md)
- 路线图：[../design/03-roadmap.md](../design/03-roadmap.md)
