# 00 · 产品愿景

> 本文档定义产品"做什么 / 为什么 / 不做什么"。
> 一切实现细节（包结构 / API 表面 / 关键机制）见 [../architecture/](../architecture/)。
> 一切后续任务见 [../tasks/](../tasks/)。

---

## 1. 一句话定位

`@beehive-insight/skills` 是一个**私有可控的本地 Skill 管理器**：

> 让团队/个人能把 AI skill **集中创作**、**版本化管理**、**安全分发**到下游项目，**避免误覆盖本地修改**，并提供 AI 助手**辅助决策**的能力。

---

## 2. 目标用户

| 用户 | 场景 |
|---|---|
| **skill 作者** | 在 workspace 真源创作、迭代 skill，发布 artifact |
| **skill 使用者** | 在 project 端 install / upgrade skill，本地定制后 push 回 |
| **平台 owner** | 配置 workspace / agent / AI，统一管理 |
| **AI 助手** | 通过 Copilot 查询状态、辅助决策、执行操作（需用户确认） |

---

## 3. 核心价值

### 3.1 集中创作

> 所有 skill 在**一个 workspace** 中维护，避免散落在各个项目。

- 单一事实源（`packages/<id>/`）
- 不可变 artifact（`storage/<id>/<id>@v.tgz` 带 sha256 锁定）

### 3.2 安全分发

> 把 skill 分发到任意 project（`.trae/skills/<id>/`），**默认不启用公网源**。

- 支持 `workspace` / `dir` / `artifact` 源
- 公网 / git / registry 源**必须显式配置 + 显式确认**
- API key / 内网地址不得有默认值

### 3.3 drift 不静默覆盖

> 用户的本地修改是"作品"，**绝对不能**被 upgrade 默默冲掉。

- 升级前必须检测 drift
- 冲突时三选一：`push`（回灌真源）/ `discard`（丢弃）/ `abort`（取消）
- 全链路显式确认（CLI / UI / Copilot ActionCard）

### 3.4 AI 辅助决策

> 提供 Copilot 通道，让 AI 助手**只读**查询状态、**显式执行**操作。

- 6 种 ActionType 封闭枚举
- 工具不暴露敏感路径
- 所有写操作经 ActionCard 确认
- 严禁"非显式执行"

---

## 4. 不做什么（明确边界）

| 不做 | 原因 |
|---|---|
| ❌ 默认启用公网 registry / git 源 | 安全原则 |
| ❌ 静默覆盖本地修改 | drift 不静默覆盖 |
| ❌ 跳过 core 写文件 | Core 为准 |
| ❌ 静默执行写操作 | 显式确认 |
| ❌ 把 API key 写死在代码里 | 安全默认 |
| ❌ 引入新的 HTTP 框架 / 日志库 | 锁版本（[../architecture/01-monorepo-layout.md §4](../architecture/01-monorepo-layout.md)） |
| ❌ 引入未审批的 ActionType | 封闭枚举 |
| ❌ 跨平台破坏性变更 | Windows 优先（AGENTS.md §8） |

---

## 5. 与 Vercel Skills / 其他方案的关系

### 5.1 对比 Vercel Labs `skills`

| 维度 | Vercel Skills | 我们 |
|---|---|---|
| 定位 | 开放生态、CLI 安装 | 私有可控、本地管理 |
| Source | GitHub / GitLab / 任意 git / well-known | workspace / dir / artifact（**默认安全**） |
| Agent 分发 | 68+ 种 | 内部 targets 配置（trae / cursor / ...） |
| Skill 格式 | `SKILL.md` + YAML frontmatter | `beehive-skill.json`（**计划**扩展 SKILL.md 兼容） |
| 写操作 | 自动 install | **drift 显式处理** |
| AI Copilot | 无 | ✅ |

### 5.2 我们的差异化

1. **私有可控**：默认禁公网，所有外部源必须显式启用
2. **drift 不静默覆盖**：本地修改是作品，不是噪声
3. **AI 辅助决策**：内置 Copilot 通道，ActionCard 强制确认
4. **Core 为准**：CLI / Server / UI 共享业务逻辑

### 5.3 借鉴方向（路线图）

| 借鉴 | 来源 | 详见 |
|---|---|---|
| SKILL.md 兼容 | Vercel Skills | [03-roadmap.md §B](../design/03-roadmap.md) |
| Git source | Vercel Skills | [03-roadmap.md §A2](../design/03-roadmap.md) |
| 68+ agent 分发 | Vercel Skills | [03-roadmap.md §C](../design/03-roadmap.md) |
| Well-known 端点 | Vercel Skills | [03-roadmap.md §E](../design/03-roadmap.md) |

---

## 6. 成功定义

> 一个 skill 作者在 workspace 创作 → 发布 → 100 个 project install → 各自修改 → push 回 → workspace 收到修改，**全程无静默覆盖**。

- ✅ Drift 显式处理
- ✅ 全链路显式确认
- ✅ AI 助手辅助但不替用户决定
- ✅ 版本可追溯（artifact + sha256）
- ✅ 默认安全（无公网源）
