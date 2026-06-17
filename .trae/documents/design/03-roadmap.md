# 03 · 路线图

> 本文档规划产品下一阶段演进方向。
> **被产品愿景约束**（[00-product-vision.md](./00-product-vision.md)），不凭空规划。
> 路线图项 → 任务卡片 → 验收 → 见 [../tasks/](../tasks/)。

---

## 1. 战略目标

> 把 `@beehive-insight/skills` 从"单机本地管理器"升级为"**私有可控的 Skill 平台**"，
> 对标 Vercel Labs `skills` 的开放生态能力，同时**保留"私有 / 可控 / 显式确认"的核心安全默认**。

### 1.1 借鉴来源

| 来源 | 借鉴点 |
|---|---|
| [Vercel Labs `skills`](https://github.com/vercel-labs/skills) | SKILL.md 格式 / 多源（Git/registry）/ 多 agent 分发 / well-known |
| 内部留白 | Skill-as-Agent / 元工具 / 流中断重连 / 协议版本化 |
| 业务诉求 | 多 workspace 联邦 / Skill 签名 / 供应链审计 |

### 1.2 我们的差异化（**不可妥协**）

- 🚫 **默认不启用公网源**（vs Vercel 默认开放）
- 🚫 **drift 不静默覆盖**（vs Vercel 自动 install）
- 🚫 **静默执行禁止**（vs Vercel 直接 add）
- ✅ AI 辅助决策（Vercel 无）

---

## 2. 阶段划分

| 阶段 | 时间窗 | 主题 | 状态 |
|---|---|---|---|
| **V1.x** | 2026-Q1-Q2 | 基础设施 + 核心流程 + Copilot L1-L2 | ✅ 已落地 |
| **V2.x** | 2026-Q3 | 生态扩展（Source / 格式 / Agent 分发 / Copilot L3-L4） | 🟡 部分启动 |
| **V3.x** | 2026-Q4+ | 平台化（Well-known / 签名 / 联邦） | ⏳ 远期 |

---

## 3. V2.x 路线（重点）

### 3.1 §A Source 扩展（**借鉴 Vercel Skills**）

> 让 skill 可以从公网获取，但**默认不启用**。

| 阶段 | 内容 | 价值 | 风险 | 任务卡片 |
|---|---|---|---|---|
| **A1** | 远端 tarball source（HTTP URL + sha256 锁定） | 最小步接入远端，可验证 | sha256 / 签名校验 | (待建) |
| **A2** | Git source（GitHub / GitLab / 任意 git，sub-path 切片） | 复用 Vercel 多源能力 | git 协议安全（pin SHA） | (待建) |
| **A3** | Local registry（`registry.json` 索引 → 多源聚合） | 内部 marketplace 雏形 | 配置复杂度 | (待建) |

**硬约束保留**：
- 默认不启用任何公网下载源
- A1/A2/A3 都需"显式配置 + 显式确认"
- 拒绝 `git://` 等不安全协议

**借鉴点**：
- Vercel 的 `npx skills add owner/repo` → 我们做成 `beehive install owner/repo`（需配置 registry）
- Vercel 的 `skills use`（临时使用不安装）→ 暂不借鉴，违反"显式安装"原则

### 3.2 §B Skill 格式演进（**借鉴 SKILL.md**）

> 兼容 Vercel 生态的 `SKILL.md`，保留 `beehive-skill.json` 主路径。

| 阶段 | 内容 | 价值 | 风险 | 任务卡片 |
|---|---|---|---|---|
| **B1** | `SKILL.md` 解析器（YAML frontmatter + Markdown body） | 兼容 Vercel 生态 | 与 `beehive-skill.json` 优先级 / 互转 | (待建) |
| **B2** | `beehive-skill.json` ↔ `SKILL.md` 互转工具 | 双向兼容 | 字段映射损失 | (待建) |
| **B3** | Skill 自描述资源（`scripts/` `references/` `assets/` 标准目录） | 与 Vercel / Claude Skills 对齐 | 资源引用规范 | (待建) |

**关键决策点**：
- B1/B2 纳入 V2.x
- 不影响 V1.x 的 `beehive-skill.json` 主路径
- 默认优先级：`beehive-skill.json` > `SKILL.md`（向后兼容）

### 3.3 §C Agent 分发深化（**借鉴 Vercel 68 种代理**）

> 让 skill 一次安装，多代理使用。

| 阶段 | 内容 | 价值 | 风险 | 任务卡片 |
|---|---|---|---|---|
| **C1** | Agent 配置清单化（`agents/*.yaml`） | 插件式新增 agent | 启动加载顺序 | (待建) |
| **C2** | Symlink / Copy 双模式（Vercel 已有，我们未做） | 兼容性 + 单一事实源 | 跨平台 symlink | (待建) |
| **C3** | Project 侧 `.trae/skills` 软链共享 | 节省空间、批量更新 | Windows 兼容 | (待建) |

### 3.4 §D Copilot 演进

> 来自 AGENTS.md §10 留白 + Vercel 借鉴。

| 阶段 | 内容 | 来源 | 任务卡片 |
|---|---|---|---|
| **D1** | **Skill-as-Agent**（业务明确"与具体 skill 对话"时启动） | AGENTS.md §10 留白 | (待建) |
| **D2** | **元工具 + 意图路由**（ToolRegistry > 10 时） | AGENTS.md §10 留白 | (待建) |
| **D3** | **流中断重连 + 服务端断点续传** | handoff-prompt §Phase 4 #2-b | (待建) |
| **D4** | **ActionType 协议版本化** | AGENTS.md §10 留白 | (待建) |
| **D5** | **Discovery 增强**（参考 Vercel 的 `find` + 关键字搜索） | 路线图素材 | (待建) |

**当前 ToolRegistry 数量**：6（`< 10` 阈值，未触发 D2）

### 3.5 §E 平台层（远期 / V3.x）

> 满足"平台化"愿景。

| 阶段 | 内容 | 价值 | 风险 |
|---|---|---|---|
| **E1** | Well-known 端点（`/.well-known/beehive-skills/index.json`） | 自描述（Vercel 借鉴） | 部署复杂度 |
| **E2** | Skill 签名 + 供应链审计 | 防伪 / 可追溯 | 密钥管理 |
| **E3** | 多 workspace 联邦（企业场景） | 多团队协作 | 同步冲突 |
| **E4** | Skill 评分 / 收藏 / 社区 | 生态 | 信任体系 |

---

## 4. 不在路线图（明确放弃）

| 不做 | 原因 |
|---|---|
| ❌ 自动同步 workspace ↔ project | 违反"显式触发" |
| ❌ 中心化 marketplace（公网） | 违反"私有可控" |
| ❌ 静默执行任何写操作 | 违反"显式确认" |
| ❌ 跨平台破坏性变更 | Windows 优先 |
| ❌ 引入新的 AI Provider（除已支持的 4 种） | 锁定 |

---

## 5. 路线图评审节奏

| 节奏 | 评审内容 |
|---|---|
| 每月 | 当前 sprint 进度 + 阻塞项 |
| 每季 | V2.x 路线图调整 |
| 每年 | V3.x 战略重检 |

---

## 6. 任务卡片入口

路线图项已落到 [../tasks/backlog.md](../tasks/backlog.md)；进入当前 sprint 的项移到 [../tasks/current-sprint.md](../tasks/current-sprint.md)；完成的归档到 [../tasks/done/](../tasks/done/)。
