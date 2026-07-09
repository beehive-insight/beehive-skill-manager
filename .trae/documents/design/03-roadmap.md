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
| [Vercel Labs `skills`](https://github.com/vercel-labs/skills) | SKILL.md 格式 / 多源（Git/registry）/ `.agents/skills` canonical 架构 / well-known / 安全缺口补齐（终端转义清理、sanitizeName） |
| [pnpm](https://github.com/pnpm/pnpm) / [`symlink-dir`](https://github.com/pnpm/symlink-dir) | 版本化 store 单一事实来源思路 / 跨平台 symlink（Windows junction） |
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
| **B4** | Internal skill 隐藏（`beehive-skill.json` 增加 `internal: true`） | workspace 里的开发中 / 测试 skill 不出现在 list / search / Copilot 工具结果 | 字段向后兼容 | (待建) |

**关键决策点**：
- B1/B2 纳入 V2.x
- 不影响 V1.x 的 `beehive-skill.json` 主路径
- 默认优先级：`beehive-skill.json` > `SKILL.md`（向后兼容）

**B4 关键设计点**：
- `beehive-skill.json`（decl）新增可选字段 `internal?: boolean`
- `scanInstalledSkills` 默认过滤 `internal: true` 的 skill
- `searchSkills` Copilot tool 同样过滤
- 显式 `--include-internal` 或 doctor 命令可查看
- 借鉴来源：vercel-skills `skills.ts` 的 `metadata.internal` + `INSTALL_INTERNAL_SKILLS` 环境变量

### 3.3 §C Multi-Target 分发（**借鉴 Vercel `.agents/skills` + pnpm store 模式**）

> 让 skill 一次安装，多 target（trae / cursor / windsurf / ...）共享同一份文件。
> 解决"同时用多个 agent，手动复制多份"的痛点。

**核心架构：Canonical + Symlink**

```
.agents/skills/<id>/              ← Canonical（单一事实来源，真实文件）
.trae/skills/<id>/                ← Symlink → .agents/skills/<id>/
.cursor/skills/<id>/              ← Symlink → .agents/skills/<id>/
```

- `.agents/skills/` 是社区公认约定（Vercel skills / amp / antigravity 等均采用）
- 各 target 目录通过 symlink 指向 canonical，改一处全生效
- Windows 上用 junction（通过 `symlink-dir` 包处理，无需 Developer Mode）
- 不用 hardlink：skill 文件可变（drift 场景），hardlink 会破坏 drift 检测

**与 pnpm 的对比**：pnpm 的 hardlink 依赖"包不可变"前提；我们的 skill 可变，故用 symlink 而非 hardlink。但 pnpm 的"版本化 store 作为单一事实来源"思路值得借鉴。

| 阶段 | 内容 | 价值 | 风险 | 任务卡片 |
|---|---|---|---|---|
| **C1** | Agent 配置清单化（`agents/*.yaml`） | 插件式新增 agent | 启动加载顺序 | (待建) |
| **C2** | Canonical 层（`.agents/skills/`）+ symlink 分发 | 单一事实来源、多 target 共享 | meta.json 扩展、drift 检测适配 | (待建) |
| **C3** | 引用计数式删除 + multi-target sync | 删除安全、更新一处全生效 | 引用计数逻辑复杂度 | (待建) |
| **C4** | `--target trae,cursor` 多目标安装 | 一次命令装到多个 target | CLI 参数解析 | (待建) |
| **C5** | Agent 环境检测（CLI 被 agent 程序化调用时自动非交互） | 避免 prompt 卡住 | 环境变量检测准确性 | (待建) |

**C2 关键设计点**：
- canonical 目录：`.agents/skills/<id>/`（真实文件 + `beehive-skill.meta.json`）
- target 目录：`.trae/skills/<id>/` 等（symlink → canonical）
- meta.json 扩展：`target` 从 `string` 改为 `string[]`（记录所有已安装 target）
- drift 检测：在 canonical 上检测一次即可（symlink 透传）
- 跨平台：用 `symlink-dir` 包处理 Windows junction / Unix symlink

**C3 关键设计点**：
- 删除某 target：先删 symlink，检查其他 target 是否还在引用 canonical
- 最后一个 target 删除时，才删 canonical 真实文件
- 更新：只更新 canonical，所有 symlink target 自动生效

**C5 关键设计点**：
- 检测 CLI 是否在 AI agent 环境内运行（环境变量 / 进程特征）
- agent 环境下自动启用 `--yes` 模式，跳过交互式 prompt
- 非 agent 环境保持现有交互行为
- 借鉴来源：vercel-skills `detect-agent.ts` 的 `isRunningInAgent()` + 结果缓存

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

### 3.6 §G Doctor 增强（**借鉴 vercel-skills 上游删除检测**）

> 增强 `doctor` 诊断能力，检测"上游已删除"的 skill。

**背景**：当前 `workspace/sync.ts` 在 workspace 侧 skill 不存在时返回 `unknown`，用户无法区分"workspace 未配置"和"skill 已被上游删除"。

| 阶段 | 内容 | 价值 | 风险 | 任务卡片 |
|---|---|---|---|---|
| **G1** | 上游删除检测（project 端 skill 的 workspace decl 已不存在） | 清理孤儿 skill、保持 project 与 workspace 一致 | 误报（workspace 暂时不可达 vs 真删除） | (待建) |

**G1 关键设计点**：
- `resolveWorkspaceSyncInfo` 增加 `workspace_deleted` 状态（区别于 `unknown`）
- workspace 目录存在但该 skill 的 decl 不存在 → `workspace_deleted`
- workspace 目录不存在 → `unknown`（保持现有行为）
- `doctor` 命令扫描所有已安装 skill，对 `workspace_deleted` 的 skill 提示"上游已删除，是否卸载"
- 非交互模式下只报告不操作
- 借鉴来源：vercel-skills `update.ts:checkAndPromptForDeletions`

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
