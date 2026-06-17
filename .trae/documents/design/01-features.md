# 01 · 功能清单

> 产品视角的功能清单（**已实现** + **路线图**），不涉及实现细节。
> 实现细节 → [../architecture/04-api-surface.md](../architecture/04-api-surface.md)
> 路线图详情 → [03-roadmap.md](./03-roadmap.md)

---

## 1. 已实现功能（V1.x）

### 1.1 Workspace 管理

| 功能 | CLI | Server | UI |
|---|---|---|---|
| 初始化 workspace | `beehive init` | — | — |
| 配置 workspace | `beehive config` | — | — |

### 1.2 Skill 创作

| 功能 | CLI | Server | UI |
|---|---|---|---|
| 在 workspace 真源创建 skill | `beehive create <id>` | — | — |
| 发布 skill 为 artifact | `beehive publish <id>` | `POST /api/workspace/import` | — |
| 查看 workspace 真源 skill 列表 | — | `GET /api/workspace/skills` | ✅ |
| 查看单个 skill 详情 | — | `GET /api/workspace/skills/:id` | ✅ |

### 1.3 Skill 分发

| 功能 | CLI | Server | UI |
|---|---|---|---|
| 安装 skill（无参数读 manifest） | `beehive install [skills...]` | `POST /api/projects/:id/install/*` | ✅ |
| 升级 skill | `beehive upgrade [skills...]` | `POST /api/projects/:id/upgrade/*` | ✅ |
| 卸载 skill | `beehive uninstall <ids...>` | `POST /api/projects/:id/uninstall` | ✅ |
| 推回修改到 workspace | `beehive push <id>` | `POST /api/projects/:id/push` | ✅ |

### 1.4 Drift 治理

| 功能 | CLI | Server | UI |
|---|---|---|---|
| 查看项目状态（含 drift） | `beehive status` | `GET /api/projects/:id` | ✅ |
| 查看 drift 详情 | `beehive diff <id>` | `GET /api/projects/:id` | ✅ |
| Drift 显式处理（push / discard / abort / backup） | ✅ | ✅ | ✅（ActionCard） |

### 1.5 诊断

| 功能 | CLI | Server |
|---|---|---|
| 环境与状态诊断 | `beehive doctor` | — |

### 1.6 Copilot（AI 辅助）

| 功能 | 入口 |
|---|---|
| AI 配置（env / client 模式） | `GET/PUT /api/ai/config` |
| AI 模型只读验证 | `POST /api/ai/model-validate` |
| Copilot 聊天（流式） | `POST /api/ai/chat/:conversationId` |
| 会话列表 | `GET /api/ai/conversations` |
| ActionCard 6 种执行 | execute_install / upgrade / push / publish / uninstall / request_clarification |

### 1.7 Copilot Tools（只读工具集）

| Tool | 用途 |
|---|---|
| `listInstalledSkills` | 列出 project 已安装 skill |
| `readSkillDoc` | 读取 skill 文档 |
| `getSkillVersions` | 列出版本 |
| `listWorkspaceSkills` | 列出 workspace 真源 skill |
| `searchSkills` | 跨 workspace + projects 搜索 |
| `getGlobalMaintenanceSummary` | 全局维护视图汇总 |

---

## 2. 路线图功能（详见 [03-roadmap.md](./03-roadmap.md)）

| 阶段 | 功能 | 来源 |
|---|---|---|
| V2 A1 | 远端 tarball source（HTTP URL + sha256 锁定） | 借鉴 Vercel |
| V2 A2 | Git source（GitHub / GitLab / 任意 git） | 借鉴 Vercel |
| V2 A3 | Local registry（registry.json 索引） | 借鉴 Vercel |
| V2 B1 | SKILL.md 解析器（YAML frontmatter） | 借鉴 Vercel |
| V2 B2 | `beehive-skill.json` ↔ `SKILL.md` 互转 | 借鉴 Vercel |
| V2 C1 | Agent 配置清单化（`agents/*.yaml`） | 借鉴 Vercel |
| V2 C2 | Symlink / Copy 双模式 | 借鉴 Vercel |
| V2 D1 | Skill-as-Agent | 留白 |
| V2 D2 | 元工具 + 意图路由（Tool > 10 启动） | 留白 |
| V2 D3 | 流中断重连 + 服务端断点续传 | 留白 |
| V2 D4 | ActionType 协议版本化 | 留白 |
| V3 E1 | Well-known 端点 | 远期 |
| V3 E2 | Skill 签名 + 供应链审计 | 远期 |
| V3 E3 | 多 workspace 联邦（企业场景） | 远期 |

---

## 3. 显式不做（产品级硬约束）

| 不做 | 原因 | 详见 |
|---|---|---|
| ❌ 默认启用公网源 | 安全原则 | [04-constraints.md](./04-constraints.md) |
| ❌ 静默覆盖本地修改 | drift 不静默 | [04-constraints.md](./04-constraints.md) |
| ❌ 静默执行写操作 | 显式确认 | [04-constraints.md](./04-constraints.md) |
| ❌ 把 API key 写死在代码里 | 安全默认 | [04-constraints.md](./04-constraints.md) |
| ❌ 跳过 core 写文件 | Core 为准 | [04-constraints.md](./04-constraints.md) |
| ❌ 引入未审批的 ActionType | 封闭枚举 | [04-constraints.md](./04-constraints.md) |
