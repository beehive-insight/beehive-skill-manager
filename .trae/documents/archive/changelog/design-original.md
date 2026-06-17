# `@beehive-insight/skills` 设计文档（统一版）

> 本文档描述“当前代码实现所对应的产品需求与架构边界”，作为后续开发与变更评审的唯一依据；任何与代码不一致的描述均以代码为准并需要在本文档中同步修订。

## 0. 当前代码结构（packages）

* `packages/core`：Core（唯一事实来源），包含配置合并/校验、drift 判定、安装/卸载/推送、doctor 等核心能力

* `packages/cli`：CLI 命令行入口（`beehive-skill`），复用 `packages/core`

* `packages/server`：本地 HTTP API（`/api/*`），供管理端 UI 调用，复用 `packages/core`

* `packages/client-ui`：本地 Web 管理端（Workspace/Projects 视角）

* `packages/contracts`：Server ↔ UI 的类型契约

## 1. 背景

在工作中会持续产出多个 skills。skills 可能是私有的、不能开源；但“安装/升级/卸载/诊断/配置”这套能力可以开源复用。

skills 以“文件系统真源（workspace）+ 可选 tar 包（artifact）”的方式进行管理与交付；skill 安装时不进入 `node_modules`，而是落地到特定 IDE/宿主约定的项目目录（例如 Trae：`.trae/skills/<skillId>/SKILL.md`）。

## 2. 产品目标

* 通过 CLI 在任意项目目录（含子目录）内选择 target，并安装/升级一个或多个 skills；可选从项目 `beehive-manifest` 读取 skills 列表，降低对项目的侵入性。

* skills 采用统一版本（lockedstep）：同一次发布包含所有变更的 skills，并统一 bump 版本。

* 项目侧不允许长期分叉：本地对已安装 skill 的修改必须显式处理（回推到 workspace 真源或丢弃），升级不能静默覆盖。

* 提供清晰的配置体系：用户可以明确知道 source（workspace/dir/artifact）、target、安装路径、冲突策略等最终生效值。

* 提供可选的本地图形化管理端：以“可见性 + 降低误操作”为主，所有写操作复用同一套 Core 逻辑，避免与 CLI 行为分叉。

## 3. 核心原则与约束

1. 技能包可私有，能力可开源

* CLI（`@beehive-insight/skills`）可以发布到公网 npm（便于分发与升级）。

* skills 可以保持私有：以本地文件系统为“真源”，通过 workspace 真源目录进行同步（由 `push` 支持）。

* 若未来需要跨机器分发：可增量引入“分发服务”，仅作为 artifact 的获取渠道；所有落地/校验/drift 逻辑仍复用 Core。

1. 统一版本（lockedstep）

* 所有 `@beehive-insight/skill-*` 在一次 release 中使用同一个版本号 `X.Y.Z`。

1. 项目不分叉（drift 不静默覆盖）

* 已安装 skill 若发生本地修改（drift），CLI/管理端 不允许静默升级覆盖。

* drift 的正确处理路径是：

  * `push` 回 workspace 真源（用于后续统一发包），或

  * 丢弃本地修改后继续升级。

1. 安全默认

* 敏感配置（token/内网地址等）不得在代码中提供默认值；缺失必须显式报错。

* 默认不启用任何公网下载源；仅允许显式配置的本地 source（workspace/dir）参与 install/upgrade。

1. “Core 为准”

* CLI 与管理端共享同一套 Core 逻辑（验证/下载/落地/对比/同步）。

* 管理端不引入独立的“创作源”写路径；MVP 阶段不在 UI 内编辑 skill 内容。

## 4. 范围（Scope）

### 4.1 In scope（MVP）

* CLI 命令：`init`、`create`、`publish`、`install`、`upgrade`、`uninstall`、`list/status/diff`、`push`、`config`、`doctor`。

* 目标适配：至少支持 `trae`（可扩展 `cursor` 等）。

* 配置体系：项目级/用户级配置文件 + 环境变量 + CLI 参数覆盖；可验证与可诊断。

* 元信息：以“声明文件 + 安装态文件”两类文件表达 skill 能力与本机安装状态（见下文）。

* drift 判定与确认流程：push / discard / abort。

* 提供可选的本地图形化管理端：以“只读可视化 + 触发 Core 操作”为主（不作为必须交付）。

### 4.2 Out of scope（MVP 不做）

* 公网 skills 发布（可支持但不作为默认）。

* 自动三方合并复杂冲突（可选增强）。

* 把管理端做成远程多租户 Web 管理平台。

## 5. 名词定义

* CLI/管理器：`@beehive-insight/skills`，提供配置、安装、升级、卸载与诊断。

* Skill：一个可落地到项目目录的“文档/资源包”，由文件系统真源目录维护；可被打包为 tar/tgz artifact，用于安装与分发。

* Target：安装目标（IDE/宿主适配器），决定落地路径与目录结构（如 Trae）。

* Project 安装目录：项目内落地路径，例如 `.trae/skills/<skillId>/`。

* Workspace 真源目录：本地固定目录（如 `E:\...\skills-workspace`），作为可发布真源。

* Project manifest：`beehive-manifest.(yaml|yml|json)`，项目侧声明需要安装/升级的 skills 列表；支持 `skills` 里的 `string` / `{id,version}` / `{spec}` 三种写法；CLI 支持从任意子目录向上查找并使用 manifest 所在目录作为 projectDir。

* Project state/lock：`beehive-manifest.state.(yaml|yml|json)`，安装器生成的“实际安装状态”文件（不建议手改）；用于记录安装态信息并减少对每个 skill 目录的依赖。

* managed files：从 skill artifact（tar/tgz）解压落地的受管文件集合（以 artifact 内文件列表为准）。

* tool files：安装/管理器生成的“安装态文件”（如 `beehive-skill.meta.json`、`SKILL.local.md`）。

* unmanaged files：skill 目录下除 managed files 与 tool files 以外的文件。

* drift：项目落地目录与已发布版本基线不一致（本地改动）。

## 6. 目录结构与文件约定（以 Trae 为例）

### 6.1 中心仓库（方案B：packages 开发态 + storage 发布态）

```text
<workspace>
|-- storage                      // 发布产物目录（可映射到远端）
|   |-- <skillId>
|       |-- <skillId>@<version>.tgz
|
|-- packages                     // 研发目录（开发态）
|   |-- <skillId>
|       |-- SKILL.md
|       |-- beehive-skill.json   // skill 声明文件（id/version/targets/description/files 等）
|       |-- ...
|
|-- beehive-skill-config.yaml    // 可选：中心仓库侧的配置文件（用于 CLI/客户端）
|-- db.sqlite                    // 可选：客户端/UI 的缓存索引（没有客户端可忽略）
|-- .gitignore                   // 通常会忽略 storage（避免把发布产物提交到仓库）
```

约定：

* 版本信息以目录结构与文件名推断为主；sqlite 用于 UI 缓存与减少频繁扫文件（非必须、非唯一事实源）。

* 若未指定远端发布地址：默认发布到 `<workspace>/storage/`。

### 6.2 项目（target=trae）

```text
<project>
|-- beehive-manifest.yaml|yml|json         // 期望态：项目声明要用哪些 skills
|-- beehive-manifest.state.yaml|yml|json   // 实际态：安装态快照（工具生成；不建议提交）
|
|-- .trae
    |-- skills
        |-- <skillId>
            |-- SKILL.md
            |-- beehive-skill.json         // skill 声明文件（随发布包分发）
            |-- beehive-skill.meta.json    // 安装态文件（本机生成）
            |-- SKILL.local.md             // 可选：drift 哨兵文件
```

要求：

* 工具必须把 managed / tool / unmanaged 文件区分开，卸载时不得默认删除 unmanaged files。

* `SKILL.local.md` 作为 drift 哨兵文件：存在即表示需要用户确认后才能升级/覆盖。

## 7. 元信息文件（MVP）

### 7.1 Skill 声明文件 `beehive-skill.json`

用途：

* 随 skill 内容一起分发（packages/storage/artifact），用于表达“skill 是什么、支持哪些 target”等声明信息；可额外携带少量工具维护的同步状态字段。

* 该文件不包含安装时态信息（例如安装时间、基线、artifact 路径等）。

字段（MVP）：

* `id`: string（skillId）

* `version`: string（发布版本 `X.Y.Z`）

* `targets`: string\[]（支持的 target 列表，例如 `["trae"]`）

* `description`: string（可选）

* `files`: string\[]（可选；规划中：发布文件白名单）

  * 语义：用于 `publish` 生成 artifact 时确定“被发布/被安装的受管文件（managed files）”集合。

  * 强制包含：无论 `files` 是否声明，artifact 中始终包含 `beehive-skill.json` 与 `SKILL.md`。

  * 约束：`files` 内每个 path 必须是相对路径，且规范化后仍落在该 skill 目录内（禁止绝对路径/盘符/`..` 越界）。

  * 缺省兼容：未声明 `files` 时，行为保持与当前实现一致（由代码决定）；后续将逐步收敛为“默认仅发布强制包含文件 + 显式声明文件”。

* `updatedAt`: string（可选；ISO 时间，工具维护字段）

  * 语义：表示 workspace 真源目录最近一次被 CLI/Client 通过 push/import 等更新操作维护的时间，用于展示“最近同步到 workspace”的时间。

  * 边界：不表示 Git commit/push 状态；CLI/Client 不依赖该字段判断核心仓库远端同步状态。

* `contentHash`: string（可选；工具维护字段）

  * 语义：表示当前 skill 受管文件内容快照，用于判断 Project 安装目录、Workspace 真源、Artifact 之间是否内容一致。

  * 计算范围必须与 `files` 白名单 + 强制包含文件确定的 managed files 边界一致。

  * 为避免自引用，计算 `contentHash` 时，`beehive-skill.json` 只使用“去除 `updatedAt`、`contentHash` 后的规范化声明内容”；`updatedAt` 与 `contentHash` 本身不参与 hash。

  * Project 安装态的对比基线仍写入 `beehive-skill.meta.json.baseline.contentHash`；Workspace / Artifact 的权威值写在各自目录内的 `beehive-skill.json.contentHash`。

### 7.2 安装态文件 `beehive-skill.meta.json`

用途：

* 记录本机安装状态（用于 drift 判定、卸载边界、push 同步边界等）。

字段（MVP）：

* `id`: string（skillId）

* `version`: string（已安装版本 `X.Y.Z`）

* `target`: string（如 `trae`）

* `installedAt`: string（ISO）

* `source`: `workspace | dir | unknown`

* `artifact`: object（可选；安装使用的 artifact 信息）

  * `path`: string（artifact 路径，例如 `<workspace.dir>/artifacts/<skillId>/<skillId>@<version>.tgz`）

  * `format`: `tgz | tar`

* `baseline`: object（可选；用于 drift 判定的基线信息）

  * `files`: Array<{ path: string; sha256: string; size: number }>

  * `contentHash`: string（可选）

受管文件与 drift 判定（MVP 方案）：

* managed files：从 npm 包 tarball 解压落地到 `<project>/.trae/skills/<skillId>/` 的文件集合。

* managed files：从 artifact（tar/tgz）解压落地到 `<project>/.trae/skills/<skillId>/` 的文件集合；规划中：artifact 的文件列表将由 `beehive-skill.json.files`（白名单）+ 强制包含文件共同决定。

* tool files：`beehive-skill.meta.json`、`SKILL.local.md`。卸载可删除；但不参与 drift 内容比对。

* unmanaged files：除 managed / tool 之外的文件，卸载默认不删除。

* drift 判定：

  * 优先：若 `baseline.files` 存在，对当前目录的 managed files 重新计算 sha256 并对比；任意差异即 drift。

  * 兜底：若缺少 `baseline`，以 `SKILL.local.md` 的存在作为“需要确认”的信号，并在 `status/diff` 中尽量提供文件级变化提示。

补充：

* workspace 开发态目录（`<workspace>/packages/<skillId>/`）只要求存在 `beehive-skill.json`；不要求 `package.json`。

## 8. 总体架构

> **Server 内部分层约定**：见 [server-architecture-design.md](./server-architecture-design.md)（特性模块 + Router-as-a-Class + 静态 `setup(app)` + Service 按状态分流）。本文不再重复。

```
┌─────────────────────────────────────────────────────────┐
│                    用户界面层                            │
│  ┌──────────────────┐      ┌─────────────────────────┐  │
│  │ 本地管理端 UI      │      │        CLI              │  │
│  │ (可选)            │      │  (Node.js)              │  │
│  └────────┬─────────┘      └─────────────┬───────────┘  │
│           │                               │              │
│           └───────────────┬───────────────┘              │
│                           ▼                              │
│                    ┌──────────────┐                     │
│                    │   Core 模块   │                     │
│                    │ 验证/下载/落地 │                     │
│                    │ drift/同步/索引│                     │
│                    └───────┬──────┘                     │
│                            │                            │
│          ┌─────────────────┴─────────────────┐          │
│          │                                   │          │
│          ▼                                   ▼          │
│  ┌───────────────┐                   ┌───────────────┐  │
│  │ Source 提供层   │                   │ Target 适配层  │  │
│  │ (workspace/dir/│                   │ (trae/cursor…) │  │
│  │  artifact/服务) │                   └───────────────┘  │
│  └───────────────┘                                      │
└─────────────────────────────────────────────────────────┘
```

说明：

* Core 为唯一事实来源：负责所有业务规则（drift、受管文件边界、配置合并、落地写入、同步）。

* 管理端仅作为 UI 壳：展示状态、触发 Core 操作，不引入独立规则。

> 发布部署架构（CLI serve 子命令、三合一打包、CI/CD 流水线）详见 [release-deployment-design.md](./release-deployment-design.md)。

## 9. 关键流程

### 9.0 `create <skillId>`

用途：在 workspace 的 packages 下创建一个新的 skill 开发目录（声明文件 + 最小文档骨架）。

* 默认输出目录：`<workspace.dir>/packages/<skillId>/`；也可用 `--dir <path>` 指定父目录

* 生成文件：

  * `beehive-skill.json`：写入 `{ id, version, targets }`（version 默认 `0.0.0`，targets 默认 `["trae"]`）；规划中：可选写入 `files`（默认 `[]`，额外资源需显式声明后才会被 publish 打包）

  * `SKILL.md`：写入最小标题

* 若目标目录已存在：必须显式 `--force` 才会覆盖写入

### 9.1 `init`

* 在项目根生成/更新 `beehive-skill-config.yaml`（不覆盖用户已有配置，采用合并）。

* 支持 `--user`：写入用户级配置 `~/.beehive-skill-config.yaml`。

* 引导选择默认 target（至少 `trae`）。

* 若 `workspace.dir` 目录不存在则创建；若不存在 workspace 模板项目（以 `package.json` 为判定）则生成最小 workspace 结构（行内写入，不依赖模板目录）。

### 9.2 `install <skill...>`

* 支持 `install [skill...]`：

  * 若未传入 skills：从项目 `beehive-manifest.(yaml|yml|json)`（向上查找）读取 `skills` 列表。

  * 若已传入 skills：直接使用 CLI 参数。

* 若目标目录不存在：从 source（workspace/dir/artifact）获取对应版本的 artifact，安全解包并落地安装，写入 `beehive-skill.meta.json` 与项目 `beehive-manifest.state.*`。

* 若目标目录存在：

  * 无 drift：默认 `noop` 或覆盖 managed files（由配置决定）。

  * 有 drift：进入确认流程（push / discard / abort）。

* 已实现：install/upgrade/uninstall 成功后，写入/更新项目 `beehive-manifest.state.(yaml|yml|json)`，记录每个 skill 的安装态信息（installedAt/source/artifact/baseline 等）。

### 9.3 `upgrade <skill...|--all>`

* 计算目标版本：

  * 当 CLI 显式传入 `--to X.Y.Z`：所有目标升级到该版本。

  * 当未传入 `--to` 且未传入 skills：从项目 `beehive-manifest` 读取每个 skill 的 `@version` 作为目标版本。

  * 当前实现不支持默认 latest（除非引入额外的版本解析来源，例如 sqlite 索引或远端服务）。

* 若无 drift：升级并更新元信息。

* 若有 drift：进入确认流程（push / discard / abort）。

* 已实现：upgrade 成功后同步更新 `beehive-manifest.state.(yaml|yml|json)`。

### 9.4 `uninstall <skill...>`

* 默认仅删除 managed files 与 tool files。

* 若发现目录存在 unmanaged files：提示并要求 `--force` 或手动处理。

### 9.5 `push <skill>`

目的：把项目内对 skill 的修改同步到 workspace 真源目录，用于后续统一发包。

* 需要用户确认（展示源路径与目标路径，若目标存在需提示覆盖风险）。

* push 不直接发布 npm 包；发布发生在 workspace 的统一发包流程。

* 目录定位：当前实现以执行命令时的 `cwd` 作为 projectDir（不使用 `beehive-manifest` 向上查找的 projectDir 推断）。

workspace 真源目录布局（MVP 约定）：

* `workspace.dir` 是 workspace 根目录。

* 每个 skill 在 workspace 内有一个固定目录：`<workspace.dir>\\packages\\<skillId>\\`

  * 例如 `skill-foo` → `<workspace.dir>\\packages\\skill-foo\\`

* push 的同步范围仅包含 managed files；不包含 tool files。

* push 成功后应更新 workspace 真源目录中的 `beehive-skill.json.updatedAt` 与 `beehive-skill.json.contentHash`：

  * `updatedAt` 用于 CLI/Client 展示最近一次同步到 workspace 的时间。

  * `contentHash` 用于判断 Project 与 Workspace 是否已同步；hash 一致表示当前项目安装内容已同步到 workspace 真源，hash 不一致表示存在未 push 的项目修改或 workspace 侧已有新内容。

  * 若项目目录缺少 `baseline.contentHash`，或 workspace 缺少声明文件 / `contentHash`，则同步状态为 unknown，不做强判断。

  * 不跟踪、不展示 Git commit/push 远端状态；核心仓库 Git 状态由用户自行管理。

### 9.6 `list | status | diff`

* `list`：列出已安装 skills、版本、target、是否 drift。

* `status`：展示单个或全部 skill 的详细状态（来源、artifact、安装时间、drift 状态等）。

* `diff`：尽可能展示与基线的差异摘要（MVP 可仅文件级）。

### 9.7 `config` / `doctor`

* `config list`：按 key 逐行输出 `{ key, value, source, raw }`（JSON Lines；敏感项脱敏）。

* `config validate`：对“最终生效配置”做必填关系校验（仅校验 source=workspace/dir/artifact 的必填字段关系）。

* `doctor`：输出 `install.source.default`，并检查 `workspace.dir` 可写、以及 `install.source.dir / install.source.artifact / install.source.artifactDir` 的存在性/可写性（按 source 分支）。

### 9.8 `publish <skill...>`

用途：从 workspace 的开发态目录生成版本化发布产物（tgz），写入 workspace 的 storage（版本不可变）。

* 输入：一个或多个 `<skillId>`（不支持路径/盘符/`..`）

* 开发态目录：`<workspace.dir>/packages/<skillId>/`

* 版本号来源：读取 `<pkgDir>/beehive-skill.json` 的 `version`

* 发布产物路径：`<workspace.dir>/storage/<skillId>/<skillId>@<version>.tgz`

* 已实现：发布内容白名单

  * artifact 内始终包含：`beehive-skill.json`、`SKILL.md`

  * 若 `beehive-skill.json.files` 存在：仅打包白名单命中的文件/目录（均必须位于该 skill 目录内）；路径规范化为 POSIX 分隔符后校验越界

  * 若未声明 `files`：打包整个目录（向后兼容）

* 版本不可变：

  * 若同路径已存在且内容一致：输出“已存在且内容一致”

  * 若同路径已存在但内容不一致：失败并报错“版本不可变”

* publish 前应基于 workspace 真源当前 managed files 重新计算或校验 `contentHash`，并先写回 workspace `beehive-skill.json`，再打包 artifact；这样 artifact 内携带的 `contentHash` 与 workspace 真源保持一致。

## 10. 可选：本地管理端（GUI）

定位：提升可见性与操作安全性，不引入新的“真源”。

前端相关的设计细节与执行计划不在本文展开，避免主设计文档臃肿：

* 前端设计细节（IA/路由/状态治理、交互安全）：见 [client-ui-design.md](../frontend/client-ui-design.md)
* 前端执行计划（仅描述怎么做，不复述设计）：见 [frontend-dev-plan.md](../plans/frontend-dev-plan.md)
* **Agent Copilot（智能体）设计**：见 [agent-copilot-design.md](./agent-copilot-design.md)（Workflow 路由与对话式操作入口的设计规范）

  - **实现状态（2026-06-18 起，持续增量）**：v1 首版已交付，**路由名为 `/copilot`**（原 `/workflow` 名称已收敛为 `/copilot`，详见 `agent-copilot-design.md` §0/§10）
  - **核心定位**：对话式工作流编排页；AI 负责意图路由与状态流转，生成携带实体引用的 Action Payload；不静默覆盖，写操作必须由用户点击触发。
  - **场景覆盖**：全局扫描诊断、单体维护（安装/升级/发布等）、辅助创建（意图收集到发布的生命周期引导）。
  - **已落地能力**：服务端 AI 网关（Vercel AI SDK）+ conversations store + `/copilot` UI；v1.x L1/L2/L4 已完成；ToolRegistry 当前可用 6 个只读工具：`listInstalledSkills` / `getGlobalMaintenanceSummary` / `read_skill_doc` / `get_skill_versions` / `list_workspace_skills` / `search_skills`（见 §14.7）。
  - **Phase 3A 当前状态（2026-06-30 验收复核同步）**：已部分落地但未通过验收。`request_clarification` UI、基于查询结果生成 `ActionCard` 并复用既有 `prepare → confirm → apply`、以及 `activeSource` / chat `context` 基础状态已在代码中存在；本轮又补上了 `/api/ai/chat/:conversationId` 的 `context` 透传、`buildContextHint` 工具语义修正、以及 clarification 的结构化 `clarification_reply` 回传。当前剩余问题是：`activeSource` 在切会话时会被清空、历史 `ActionCard` / clarification 卡片不会从会话消息重建、以及缺少最小运行态手测记录。
  - **下一阶段（Phase 3A / 读优先工作流收口）**：先修复上述剩余问题并补最小 `/copilot` 手测，再继续推进更重的写入型 workflow。
  - **后置阶段（Phase 3B / 写优先工作流）**：创建 workflow（`[收集] → [模板建议] → [安装] → [推送] → [发布]` 状态机）及相关写入型工具（如 `generateSkillTemplate` / `writeToWorkspace`）延后到 Phase 3A 稳定后再推进。
  - **Phase 4 剩余项**：流式中断/重试、ActionCard 二级确认细化，以及必要的协议版本化与埋点补齐。

核心页面（建议）：

* Skills：

* 展示“已安装到哪些项目/版本”“是否可更新”“是否已同步到 Workspace”。

* “是否已同步到 Workspace”的判断口径：

  * Project `beehive-skill.meta.json.baseline.contentHash` 与 Workspace `beehive-skill.json.contentHash` 一致：`synced`

  * hash 不一致且 Project 当前存在 drift：`project_modified`

  * hash 不一致且 Project 当前无 drift：`workspace_changed`

  * 任一侧缺少可比对 hash：`unknown`

* Projects：

  * 展示已登记项目与其已安装 skills 列表。

  * 支持一键升级可更新项、查看 drift、触发 push/discard。

* Copilot（Agent Copilot，2026-06-18 v1 交付，2026-06-22 设计骨架对齐）：

  - 详细设计请参阅 [agent-copilot-design.md](./agent-copilot-design.md)。
  - 核心定位：对话式工作流编排页；AI 负责意图路由与状态流转，生成携带实体引用的 Action Payload；不静默覆盖，写操作必须由用户点击触发。
  - 场景覆盖：全局扫描诊断、单体维护（安装/发布等）、辅助创建（意图收集到发布的生命周期引导）。
  - 路由名固定为 `/copilot`（原 `/workflow` 已收敛为 `/copilot`）。
  - 已落地：服务端 AI 网关 + conversations store + chat text stream（`text/plain`）+ dev/prod 配置分层；客户端 Ant Design X + Zustand + 6 种 actionType（含 `request_clarification`，Phase 3 启用）。
  - 2026-06-18 跟进：timeline 视觉（角色标识 / 时间戳 / 气泡宽度收敛到 720px / Tool 卡片结构化）、新建对话自动持久化、删除会话右侧同步刷新、按钮统一移到 Content Header、15s 片段级超时兜底、输入框提交后立即清空。
  - 2026-06-22 设计骨架（详见 [agent-copilot-design.md §13](./agent-copilot-design.md)）：
    - 三大设计目标：健壮性 / 可扩展性 / 可学习性（作为 §1.2 原则的**补充**而非替代）
    - 五层 Capability Stack：L1 事实层 + L2 能力层（**现在做**）、L4 检索层 + L5 架构层（中期触发）、L3 成长层（远期触发）、L6+（按需新增）
    - v1.x 增量范围：✅ L1（workspace snapshot 进 system message）+ ✅ L2（ToolRegistry 6 个只读工具完整落地）+ ✅ L4 完整（limit/分页/关键字优先级/总字符硬上限 + chat 主链路 keywords 注入）

* Targets/IDEs：

  * 展示本机可用 targets 与路径配置，提供测试连接与写入权限校验。

* Config：

  * 展示最终配置与来源（默认/用户/项目/env/cli）。

* Notifications：

  * 展示可更新与 drift 提醒（来自 Core 的计算结果）。

## 11. 版本与发布策略（lockedstep）

* 所有 `@beehive-insight/skill-*` 与（可选）元包在一次 release 中统一 bump 到 `X.Y.Z`。

* 版本不可变：禁止覆盖同版本重新发布。

* 私有 skills 默认以 workspace 真源目录维护，并产出带版本号的 artifact（例如 `<skillId>@X.Y.Z.tgz`）；如需跨机器分发，再引入可选分发服务。

> CI/CD 流水线、npm 发布流程、版本 Tag 规范详见 [release-deployment-design.md](./release-deployment-design.md)。

## 12. 非功能性需求

### 12.1 跨平台

* 支持 Windows/macOS/Linux（路径处理使用 `path` 模块）。

### 12.2 安全

* 安装/解压/写入需做路径穿越防护与目录边界校验。

* 缺失敏感配置必须显式报错，不提供默认值。

## 13. 验收标准（MVP）

* 能在项目内选择 target，并安装一个或多个 skills 到正确目录。

* 能检测目录已存在与 drift，并在 drift 时强制走确认流程。

* 能卸载且不误删 unmanaged files。

* 能 push 到 workspace（带确认），并能在 workspace 产出新版本 artifact 后通过 upgrade 获得新版本。

* `config list` 能清晰展示最终配置及来源；`doctor` 能定位常见问题。

## 14. 当前实现进度（截至 2026-06-22）

说明：

* 本节同步"仓库当前已落地"的实现状态，便于 review。

* registry 作为可选分发方案单独记录在 [registry-idea.md](../backend/registry-idea.md)；当前主路径实现不依赖 registry。

* Copilot（`/copilot` 路由 + 服务端 AI 网关）于 **2026-06-18 v1 交付**，2026-06-18 跟进优化（timeline 视觉 / 持久化 / 超时兜底），2026-06-22 设计骨架对齐（L1-L5 Capability Stack），详见 [agent-copilot-design.md](./agent-copilot-design.md) §0/§10/§13。

### 14.1 CLI 命令

* ✅ `beehive-skill init`

  * 已实现：写入/合并项目级 `beehive-skill-config.yaml`；交互补齐必填项；`--yes`（缺失必填项直接报错）；`--user` 写入用户级配置；生成/更新最小 workspace 结构（`--force` 覆盖）。

* ✅ `beehive-skill create <skillId>`

  * 已实现：在 `<workspace.dir>/packages/<skillId>/` 下生成 `beehive-skill.json`（`{ id, version: "0.0.0", targets: ["trae"] }`） + 最小 `SKILL.md`；支持 `--dir <path>` 指定父目录；目标目录已存在时必须显式 `--force` 才会覆盖（详见 §9.0）。

* ✅ `beehive-skill config list`

  * 已实现：按 key 逐行输出 `{ key, value, source, raw }`（JSON 行）。

* ✅ `beehive-skill config get <key>`

  * 已实现：输出单个 key 的 `{ key, value, source, raw }`（JSON 行）；key 不存在返回非 0 退出码。

* ✅ `beehive-skill config validate`

  * 已实现：校验必填项与基础约束，失败以非 0 退出码退出。

* ✅ `beehive-skill config paths`

  * 已实现：输出用户级/项目级配置文件路径与是否存在（JSON）。

* ✅ `beehive-skill doctor`

  * 已实现：输出 `install.source.default`；检查 workspace 可写；并在 source=dir/artifact 时校验对应路径存在/可写。

* ✅ `beehive-skill install`

  * 已实现：支持 source=workspace/dir/artifact；支持从项目 `beehive-manifest`（向上查找）读取 skills 列表（当 CLI 未传参时）。

* ✅ `beehive-skill upgrade`

  * 已实现：支持 source=workspace/dir/artifact；要求显式 `--to <version>`，或在未传参且无 `--to` 时从项目 `beehive-manifest` 读取目标版本。

* ✅ `beehive-skill publish`

  * 已实现：从 `<workspace>/packages/<skillId>` 生成 `<workspace>/storage/<skillId>/<skillId>@<version>.tgz`（version 读取自 `beehive-skill.json`），并强制版本不可变。`beehive-skill.json.files` 白名单确定打包内容（强制包含 `beehive-skill.json` + `SKILL.md`）。

* ✅ `beehive-skill push`

  * 已实现：二次确认；仅同步 managed files 到 workspace 真源目录 `<workspace.dir>/packages/<skillId>/`。`resolvePushFileList` 优先使用 `beehive-skill.json.files` 确定推送范围，无 `files` 字段时回退到 `baseline.files`（向后兼容）。

* ✅ `beehive-skill uninstall`

  * 已实现：默认只删除 managed + tool；检测到 unmanaged 默认拒绝并提示 `--force`；`--force` 也不会删除 unmanaged。

* ✅ `beehive-skill list/status/diff`

  * 已实现：基于 scan + drift 输出已安装信息与文件级差异摘要。`status` 可展示 Project / Workspace / Artifact 同步状态（基于 `contentHash`）。

### 14.2 配置体系

* ✅ 多层覆盖已实现：内置默认值（非敏感）→ 用户级 `~/.beehive-skill-config.yaml` → 项目级 `<project>/beehive-skill-config.yaml` → 环境变量 → CLI 参数。

* ✅ 安全默认已实现：

  * `workspace.dir` 不提供默认值，缺失会显式报错。

  * 默认不启用任何公网下载源（迁移到 workspace/dir/artifact 后将进一步收敛配置项）。

  * 敏感项不提供默认值，缺失必须显式报错。

* ✅ 说明：当前主路径实现已移除 `registry.*` 与 `.npmrc` 的兼容字段与诊断输出。

### 14.3 Workspace 模板

* ✅ 已实现：`init --force` 会在 `workspace.dir` 下生成最小 workspace 结构（行内写入），不依赖模板目录；已存在时仅在 `--force` 时覆盖。

### 14.4 尚未覆盖的核心能力（摘要）

* ✅ 核心能力已覆盖（MVP in-scope）：元信息、基线与 drift 判定、install/upgrade/push/uninstall、只读命令、配置溯源与 doctor 诊断。

* 🟡 已知限制/后续增强点：

  * 当前 install/upgrade 在部分分支会通过“删除整个 skillDir 后重装”的方式更新（可能清理掉 unmanaged 文件）；如需保留 unmanaged，可在后续迭代改为仅覆盖 managed/tool。

  * push 依赖 `baseline.files` 来确定 managed files；若缺少 baseline 会拒绝 push（更安全，但对历史目录不友好）。

  * ✅ `beehive-skill.json` 增加 `files` 字段：白名单确定 publish 打包内容与 managed files 边界（强制包含 `beehive-skill.json`、`SKILL.md`；路径规范化为 POSIX 后校验越界）；向后兼容未声明 files 的 skill

  * ✅ 已实现：push/import 等 workspace 更新操作成功后，维护 workspace `beehive-skill.json.updatedAt` 与 `contentHash`；status/UI 基于 hash 展示 Project / Workspace 内容同步状态，不跟踪 Git 远端状态；publish 会在打包前刷新 workspace `contentHash` 并写入 artifact。

  * 迁移方向：以 source=workspace/dir/artifact为主（以版本号命名 tgz），并可选引入 sqlite 作为索引/缓存（不作为事实源）。

### 14.5 管理端 UI（阶段 13 + 13.1 + 体验一致性 + Skills 列表增强）

* ✅ **阶段 13 — 管理端 UI（2026-05-26）**：React + Vite + antd + TailwindCSS + Less + react-router + ahooks + zustand + lucide-react；Projects / Workspace 视角；本地持久化 `<workspaceDir>/.beehive-skills-manager-db/`（unstorage fs driver）。
* ✅ **阶段 13.1 — Workspace 视角（2026-05-27）**：Overview（Card 显示 dir + files）/ Artifacts（列表 + 删除）/ Docs（Ant Design Tree 文件树 + skillId 根节点 + 默认 SKILL.md 选中 + `?file=xxx` 预览）。
* ✅ **体验一致性优化（2026-06-01，共 7 项）**：
  - Project 详情页 Header 与 Workspace/Projects 风格统一（Ant Design Layout Header + text-[30px] + tailwindStyle）
  - Config/Doctor 面板从 antd Card 切换为统一 panel（rounded-xl bg-app-panel border）
  - Workspace 子页面移除双层标题、Docs 预览区改为 flex-1 自适应
  - Project 详情页 Content overflow: hidden → overflow: auto，修复 3 个子路由滚动
  - 全局 scrollbar 定制（6px 细条 + Firefox scrollbar-width: thin）
  - 未配置友好引导页（NotConfigured）— 启动时全局检查 workspace.dir，缺失时替代零散 400/500 错误
* ✅ **Skills 列表增强（2026-06-16）**：名称模糊查询、drift sync 状态快速过滤、清空筛选；UI 样式对齐暗色主题。

### 14.6 Agent Copilot（2026-06-18 v1 + 跟进 + 2026-06-22 设计骨架）

* ✅ **2026-06-17 设计沉淀**：新增 [agent-copilot-design.md](./agent-copilot-design.md) + [agent-copilot-plan.md](../plans/agent-copilot-plan.md)；定义意图路由、状态机、Block-based UI、防偷懒契约。
* ✅ **2026-06-18 v1 主交付**：
  - 服务端 AI 网关（`packages/server/src/features/ai/*`，2026-06-23 重构后路径，详见 §14.6.1）：Vercel AI SDK（`ai` + `@ai-sdk/openai`）+ SSE `/api/ai/chat` + 4 个只读工具（`getAllProjects` / `getProjectSummary` / `runProjectDoctor` / `getWorkspaceSummary`）+ dev/prod 配置分层 + `/api/ai/conversations` unstorage 持久化
  - 客户端 `/copilot` 路由（`packages/client-ui/src/pages/copilot/*`）：Ant Design X（`XProvider` + `Conversations` + `Bubble.List` + `Sender`）+ Zustand `useCopilotStore` + Block-based UI + 6 种 actionType（`execute_push` / `execute_uninstall` / `execute_publish` / `execute_install` / `execute_upgrade` / `request_clarification`，Phase 3 启用）
  - 路由调整：`/workflow` → `/copilot`（"智能体"语义比"流程"更贴切）
* ✅ **2026-06-18 跟进**：
  - timeline 视觉改进（角色标识 / 时间戳 / 气泡宽度 860px→720px / Tool 卡片结构化）
  - 新建对话自动持久化 + 删除会话右侧同步刷新
  - 新建/设置按钮统一移到 Content Header
  - 服务端 15s 片段级超时兜底（`packages/server/src/features/ai/chat/service.ts`，路径已重构；当前为分段超时 first-chunk 120s + idle 60s）
  - 客户端输入框提交后立即清空（`packages/client-ui/src/pages/copilot/index.tsx`）
* ✅ **2026-06-22 设计骨架对齐（文档补强）**：在 [agent-copilot-design.md §1.3](./agent-copilot-design.md) 追加三大设计目标（健壮性 / 可扩展性 / 可学习性）；在 [§13](./agent-copilot-design.md) 追加五层 Capability Stack。
* ✅ **2026-06-23 Server 内部架构重构（Step 0~3）**：从 `src/{ai,routes,ops,store,projects.ts}` 4 套混乱组织哲学收敛为 `src/{app.ts, middleware, shared, features}` 三段式。详见 [server-architecture-design.md](./server-architecture-design.md) + `agent-handoff-prompt.md §5.11`。
* ✅ **2026-06-24 21 预存在集成测试全修 + 框架验证**：`packages/server` 全量 120/120（45 集成 + 75 单元） + tsc 0 错。LangChain → Vercel AI SDK v6 全面迁移；conversations 存储迁到 `<packages/server>/public/conversations/`（server 全局，不再走中心 store）。详见 `agent-handoff-prompt.md §5.12`。
* ✅ **2026-06-24 v1.x L1 雏形增量**（背景：在 §5.9 / §5.10 已落地的 Capability Stack L1 部分）：`packages/server/src/features/ai/snapshot.ts` `buildWorkspaceSnapshot` + `renderWorkspaceSnapshot`（L1 注入 system message）；`packages/server/src/features/ai/tools.ts` 新增 1 个只读工具 `listInstalledSkills`（注：§14.6.1 中提到的 `getAllProjects` / `getProjectSummary` / `runProjectDoctor` / `getWorkspaceSummary` 4 个工具在 v1 重构时未实际落地，仅 `listInstalledSkills` 当前可用；其余 4 个待 v1.x 后续迭代补全）。
* ✅ **2026-06-25 v1.x L2 P0 全局维护视图落地**：`packages/contracts/src/index.ts` 增 `GlobalMaintenanceSummary` 系列类型（按 §14.7.1 schema）；`packages/server/src/features/ai/maintenance-summary-service.ts`（新增 service：projects 维度走 `buildProjectSummary`、workspace 维度对照 storage 检测 needsPublish，所有 limit/cursor 默认值有 clamp、`reason` 截断到 `maxReasonChars`、不输出 absDir 等本机敏感路径）；`packages/server/src/features/ai/tools.ts` 注册 `getGlobalMaintenanceSummary` 工具（zod 校验 + ToolSet 推断）。全量 `packages/server` test 127/127、tsc 0 错。
* ✅ **2026-06-25 v1.x L2 其余零散工具落地**：`packages/contracts/src/index.ts` 增 `ReadSkillDocInput/Output/Error` 与 `GetSkillVersionsInput/Output/SkillVersionEntry`；`packages/server/src/features/ai/read-skill-doc-service.ts`（路径越界防护 + limit clamp + 不输出 absDir）；`packages/server/src/features/ai/get-skill-versions-service.ts`（扫 storage 倒序排列 + sha256/size/modifiedAt + maxVersions clamp）；`tools.ts` 注册 `read_skill_doc` + `get_skill_versions`（execute 自带 try/catch 把异常转成结构化 JSON 字符串，避免 SDK 冒泡到上层）。`packages/server` 全量 145/145、tsc 0 错。
* ✅ **2026-06-25 v1.x L2 余下零散工具落地（工具集完整）**：`packages/contracts/src/index.ts` 增 `ListWorkspaceSkillsInput/Output/ListWorkspaceSkillEntry` 与 `SearchSkillsInput/Output/SearchSkillsScope/SearchWorkspaceHit/SearchProjectSkillHit/SearchProjectsHit`；`packages/server/src/features/ai/list-workspace-skills-service.ts`（复用 `workspace-scan-service.listSkills()`，出口剥掉 `dir` 避免泄露 absDir）；`packages/server/src/features/ai/search-skills-service.ts`（workspace + projects 双 scope 模糊查询，case-insensitive substring，`query` 强校验 + 三层 limit clamp，不输出 absDir/projectDir）；`tools.ts` 注册 `list_workspace_skills` + `search_skills`（execute 自带 try/catch）。`packages/server` 全量 160/160、tsc 0 错。**ToolRegistry 现共 6 个工具**：`listInstalledSkills` / `getGlobalMaintenanceSummary` / `read_skill_doc` / `get_skill_versions` / `list_workspace_skills` / `search_skills`。
* ✅ **2026-06-25 v1.x L4 完整落地**：snapshot render 层 + chat 主链路 keywords 注入已全部接通。`packages/server/src/features/ai/chat/snapshot.ts` `renderWorkspaceSnapshot` 增 `RenderSnapshotOptions`（`maxSkills`/`maxArtifacts`/`maxTotalChars`/`keywords`）；新增 `prioritizeAndCap`（按关键字得分排序 + cap）、`clampByTotalChars`（超限时截断到 `maxTotalChars - tail marker`，保留头部信息 + truncation summary）。`packages/server/src/features/ai/chat/service.ts` 通过 `extractKeywordsFromMessage(request.message)` 提取 keywords（lowercase / dedupe / 长度 ≥2 ≤50 / 上限 8 个）并透传给 `renderWorkspaceSnapshot({ maxTotalChars: 6000, keywords })`；`maxTotalChars: 6000` 低于默认 8000，给对话历史留更多 context。`packages/server/src/features/ai/chat/snapshot.test.ts` + `chat/service.test.ts` 共扩展 7 + 7 个 case（artifact 截断 + Truncated summary / keywords 优先级 packages/artifacts / maxTotalChars 硬上限 / 空 keywords 保序 / 无截断时无 summary / 关键字容错 / keyword 提取各种边界）。`packages/server` 全量 188/188、tsc 0 错。
* ✅ **2026-06-25 → 2026-06-29 联合验收补充（已修复）**：`getGlobalMaintenanceSummary.summary.skillsTotal` 统计口径已对齐真实总数（`summary.skills.length`），不再仅统计 `needsPush + workspaceChanged` 的累加值；新增 2 个 case 验证 `1 drift + 1 synced → skillsTotal=2` 以及 `maxSkillsPerProject` cap 时 `sum == skillsTotal`。`packages/server` 全量 188/188、tsc 0 错。
* ✅ **2026-06-29 服务端 debug logger 落地**：新增 `packages/server/src/shared/log/debug-logger.ts`（zero new deps，node:fs + node:path + node:url），提供 `debugLog` / `timeAsync` / `timeSync` / `isDebugLogEnabled` 四个 API；落盘到 `<server 包根>/public/logs/debug-<date>.log`（基于 `import.meta.url` + 相对路径解析，**与 process.cwd 解耦**，从 monorepo 根或 `packages/server` 跑都落盘到同一目录）。敏感字段脱敏（SENSITIVE_KEYS 大小写不敏感 + SENSITIVE_VALUE_RE 命中 `sk-…` / `Bearer …` 整段替换为 `[REDACTED]`）；category sanitize 防路径穿越（仅保留 `[a-z0-9_-]`、长度 ≤ 32）；默认 dev 开启 / prod 关闭（`DEBUG_LOG=true` 强开）；写盘失败 best-effort 不抛错。13 个 test case 覆盖。`packages/server/.gitignore` 加 `**/public/logs` / `**/debug-*.log` 兜底规则。
* ✅ **2026-06-29 snapshot.build sha256 并发化**：`packages/server/src/features/ai/snapshot.ts` 引入 `mapWithConcurrencyLimit(pending, SHA256_CONCURRENCY=8, ...)`，把 N 次串行 sha256 降到约 N/8 路并发；`cap = min(limit, items.length)` 避免空转。真实运行日志：17 个 artifact → `snapshot.build durMs=23`，配合 debug logger 的 `snapshot.artifacts count=17 concurrency=8` 字段可验证。`packages/server` 全量 188/188、tsc 0 错。
* ✅ **2026-06-30 L4 P1 模型测试端点切换**：删 `POST /api/ai/config/test`（`ai-config-service.testAIConfig` + `ai-config-router.handleTest`）；新建 `POST /api/ai/model-validate`（`ai-model-validate-router.ts` + `ai-model-validate-service.ts`），**只读 server-side 当前生效 AIConfig**；已注册到 `app.ts`；contracts `AITestConfigRequest/Response` 改名 `AIModelValidateRequest/Response`；前端 `api.testAIConfig(form)` → `api.validateAIModel()`（无 body）；app.test.ts 删 2 条 /test 用例、新增 2 条 /model-validate 用例（dev 无 env 走 `ok:false`、dev 有 env 指向坏地址走 `ok:false + latencyMs + 不回显 apiKey`）。`packages/server` 全量 219/219、tsc 0 错；contracts / client-ui 编译通过。
* 🟡 **2026-06-30 上下文注入（Ask Copilot）入口暂停**：删 5 处入口按钮（Projects Table/Card、Workspace Overview Table/Card、Workspace Artifacts Table）；`pages/copilot/index.tsx` 不再消费 `?projectId&skillId`（值置空、`hasContext=false`、旧用法注释保留），`clearContext` 改为 no-op；`utils/copilot-url.ts` 加"⚠️ 2026-06-30 起暂未启用"标注。底层 `ai-chat-service.buildContextHint` + `ChatRequest.context` + `useChatService` context 字段 + 7 条 `buildContextHint` 单测全部保留；`packages/server` 全量 219/219、tsc 0 错；`client-ui` 编译通过。**实测发现**：UI 看似在传 `projectId/skillId`，但模型回答时未基于对应 project/skill 内容（推测：仅靠 `<context>` 提示远远不够，模型没主动调 `read_skill_doc` / `listInstalledSkills`）。下一轮如要重启，建议改走 copilotStore `activeSource` + 工具强制检索。

### 14.7 v1.x 增量范围（"现在做"子集，2026-06-22 决策）

> 来自 [agent-copilot-design.md §13.2](./agent-copilot-design.md) 的"现在做"层。**建议作为下一轮首选**。

* ✅ **L1 事实层**：workspace snapshot 进 system message（每次对话）
  - 验收：Copilot 回答"workspace 里有什么"类问题不再答非所问
* 🟡 **L2 能力层**：ToolRegistry 扩 3-5 个只读工具
  - ✅ **P0 全局维护视图（2026-06-25 落地）**：新增工具 `getGlobalMaintenanceSummary`（汇总型只读），输出协议见 §14.7.1
    - 输入：`projectIdContext`（仅作相关性提示）+ `limits` + `cursor`
    - 输出：`scope=global` + `counts` + `projects[]`（含 `needsPushSkills` / `workspaceChangedSkills`）+ `workspace.needsPublish` + `truncated` + `nextCursor`
    - scope 口径：默认全局（跨 Projects + Workspace）；`projectIdContext` 仅用于命中时把该 project 排到最前，不强制收窄
    - 性能/安全：所有 limit/cursor 默认上限有 clamp；`reason` 截断到 `maxReasonChars`（默认 120）；不输出 `absDir` 等本机敏感路径
    - 文件：`packages/contracts/src/index.ts`（类型）+ `packages/server/src/features/ai/maintenance-summary-service.ts`（service）+ `packages/server/src/features/ai/tools.ts`（tool 注册）
    - 测试：`packages/server` 全量 127/127 通过；新增 5 个 case（空 ws / needsPush 计数 / 截断 / cursor / projectIdContext 排序）
  - ✅ **L2 其余：read_skill_doc + get_skill_versions（2026-06-25 落地）**：
    - `read_skill_doc`：只读读取 `<workspace>/packages/<id>/` 下的任意文件（默认 SKILL.md）
      - 输入：`{ skillId, file?, limit? }`；`limit` clamp 到 [0, 200_000]
      - 输出：`{ skillId, path, content, truncated?, totalSize }` 或 `{ ok: false, error: { kind: "not_found"|"invalid_path"|"not_a_file" } }`
      - 安全：路径越界防护（拒绝 `..`、绝对路径、Windows 盘符、null byte）；`path` 字段用 POSIX-relative，**不输出 absDir**
    - `get_skill_versions`：列出 `<workspace>/storage/<id>/<id>@<version>.tgz` 下的所有版本
      - 输入：`{ skillId, maxVersions? }`；`maxVersions` clamp 到 [1, 500]（默认 50）
      - 输出：`{ skillId, versions: [{ version, sha256, size, modifiedAt }], total }`；按 version 倒序
    - 文件：`packages/contracts/src/index.ts`（类型）+ `packages/server/src/features/ai/read-skill-doc-service.ts` + `get-skill-versions-service.ts` + `tools.ts`（注册）
    - 测试：`packages/server` 全量 145/145 通过；新增 9 个 case（默认 SKILL.md / 嵌套文件 / `..` 越界 / 绝对路径 / 盘符 / not_found / limit 截断 / limit=0 / absDir 校验 + 空 storage / 倒序 / maxVersions / 非匹配文件忽略 / 输出字段约束）
  - ✅ **L2 余下：list_workspace_skills + search_skills（2026-06-25 落地）**：
    - `list_workspace_skills`：列出 workspace 真源（packages/）下所有 skill 的结构化元信息
      - 输入：`{ limit?, cursor? }`；`limit` clamp 到 [1, 500]（默认 100）
      - 输出：`{ skills: [{ id, version?, files?, contentHash?, updatedAt?, hasDoc, errors? }], total, truncated, nextCursor? }`
      - 与 `listInstalledSkills` 的区别：返回结构化对象（含 files/contentHash/updatedAt/hasDoc/errors），但**不输出 absDir**（service 出口剥掉 `dir`）
    - `search_skills`：在 workspace 真源 + projects 中按 skillId 模糊搜索（substring + case-insensitive）
      - 输入：`{ query: string, scope?: "all"|"workspace"|"projects", maxProjects?, maxWorkspaceSkills?, maxProjectSkills? }`；`query` 强校验（trim + 非空 + ≤200）
      - 输出：`{ query, scope, workspace: { matches, total }, projects: { matches }, truncated: { projects, workspace } }`
      - scope 默认 `all`；可单独限制到 `workspace` 或 `projects`
      - projects 命中带 `workspaceSyncStatus` + `drift`（drill-down 用）
      - **不输出 absDir / projectDir**；只暴露 `projectId`（hash）
    - 文件：`packages/contracts/src/index.ts`（类型）+ `packages/server/src/features/ai/list-workspace-skills-service.ts` + `search-skills-service.ts` + `tools.ts`（注册）
    - 测试：`packages/server` 全量 160/160 通过；新增 15 个 case（空 packages / 结构化字段 / absDir 校验 / limit+cursor / clamp + 空 query / 超长 query / case-insensitive / projects scope 命中带 sync 状态 / scope 隔离 / 输出无 absDir + 4 个 tools.test 注册断言）
  - ✅ **L2 工具集完整**：ToolRegistry 现共 6 个工具（`listInstalledSkills` / `getGlobalMaintenanceSummary` / `read_skill_doc` / `get_skill_versions` / `list_workspace_skills` / `search_skills`）
  - 验收：模型可主动探查 workspace 内容；新增工具不需改 Copilot 核心代码

#### 14.7.1 全局维护视图（P0）输出协议（建议固定）

> 目标：让“低配模型/新智能体”在不记上下文的情况下，也能稳定产出 **可行动的维护结论**，并避免把 workspace/project 事实塞爆上下文。

**建议新增汇总型只读工具（示例名）**：`getGlobalMaintenanceSummary`

**输入（Input）**

```json
{
  "projectIdContext": "optional",
  "limits": {
    "maxProjects": 30,
    "maxSkillsPerProject": 200,
    "maxNeedsPushPerProject": 50,
    "maxNeedsPublish": 100,
    "maxReasonChars": 120
  },
  "cursor": {
    "projects": "optional",
    "needsPublish": "optional"
  }
}
```

**输出（Output）**

```json
{
  "scope": {
    "type": "global",
    "projectIdContext": "optional"
  },
  "generatedAt": "2026-06-25T00:00:00.000Z",
  "counts": {
    "projectsTotal": 0,
    "projectsScanned": 0,
    "needsPushProjects": 0,
    "needsPushSkills": 0,
    "needsPublishSkills": 0
  },
  "projects": [
    {
      "projectId": "string",
      "label": "string",
      "summary": {
        "skillsTotal": 0,
        "needsPush": 0,
        "workspaceChanged": 0,
        "synced": 0,
        "unknown": 0
      },
      "needsPushSkills": [
        {
          "skillId": "string",
          "version": "optional",
          "workspaceSyncStatus": "project_modified",
          "drift": true,
          "reason": "short text"
        }
      ],
      "workspaceChangedSkills": [
        {
          "skillId": "string",
          "version": "optional",
          "workspaceSyncStatus": "workspace_changed",
          "drift": false,
          "reason": "short text"
        }
      ]
    }
  ],
  "workspace": {
    "needsPublish": [
      {
        "skillId": "string",
        "version": "string",
        "reason": "artifact missing"
      }
    ]
  },
  "truncated": {
    "projects": false,
    "needsPush": false,
    "needsPublish": false
  },
  "nextCursor": {
    "projects": "optional",
    "needsPublish": "optional"
  }
}
```

**分页/预算约束（L4 雏形落点）**
- 默认只返回统计 + Top N 明细；若 `truncated.* = true`，必须给出 `nextCursor` 以便继续翻页。
- `reason` 必须截断到 `maxReasonChars`；禁止在 reason 中回显长路径/大段文件内容。
- 输出中尽量使用 `projectId/label`，避免回显 `absDir` 等本机敏感路径（如确需输出路径，仅输出 basename 或脱敏形式）。
* ✅ **L4 完整（2026-06-25 → 2026-06-29 落地）**：snapshot 注入走 limit / 分页 / 关键字优先级 / 总字符硬上限 + chat 主链路 keywords 注入
  - `renderWorkspaceSnapshot` 增加 `RenderSnapshotOptions`：`maxSkills`(默认 20) / `maxArtifacts`(默认 50) / `maxTotalChars`(默认 8000) / `keywords`(至多 20 个、case-insensitive substring)
  - 优先级：命中关键字的条目排前 + 优先保留；得分 = 完全匹配 10 / 前缀匹配 5 / 子串匹配 2（累加）
  - Truncation Summary：被裁时末尾追加 `# Truncated: packages X/Y, artifacts A/B. # 如需全量或按关键字查询，请调用 list_workspace_skills / search_skills / getGlobalMaintenanceSummary.`，让 AI 知道被裁了
  - 总字符硬上限：超限时按优先级裁（保留头部信息 → 截断到 `maxTotalChars - tail marker`），尾部追加 `# (snapshot truncated for size; maxTotalChars=N)` 标记
  - **2026-06-29 修复**：chat/service.ts 调用方 `extractKeywordsFromMessage(request.message)` → `renderWorkspaceSnapshot({ maxTotalChars: 6000, keywords })`；chat 主链路把用户输入透传到 snapshot render，命中关键字的 skill 真正能进入 system prompt；`maxTotalChars: 6000` 低于默认 8000，给对话历史留更多 context
  - 文件：`packages/server/src/features/ai/chat/snapshot.ts`（render 改造 + sha256 并发 8 路）+ `chat/service.ts`（chat 主链路 keywords 注入 + debugLog/timing 埋点）+ `chat/snapshot.test.ts`（7 个 case）+ `chat/service.test.ts`（7 个 keyword 提取 case）
  - 测试：`packages/server` 全量 188/188 通过
  - 验收：系统消息大小可控，context 不会随项目数线性爆炸；chat 主链路真正能用关键字优先级排序

### 14.7.2 服务端调试日志（debug logger，2026-06-29 落地）

> 目的：AI chat / snapshot / tool 这条链路一旦卡住，纯靠 console 很难定位是 snapshot 构建慢、还是 streamText 第一个 chunk 来得慢、还是某个 tool execute 卡住。这个 logger 把内部事件落盘到结构化 JSON 行，便于 jq 检索 / 时间序列分析。

**API**（`packages/server/src/shared/log/debug-logger.ts`）：

- `debugLog(category, data)` — 单条结构化事件（异步）
- `debugLogSync(category, data)` — 单条结构化事件（同步，fire-and-forget）
- `timeAsync(label, fn, extra?)` — 包一层 async，记录耗时 + ok/err
- `timeSync(label, fn, extra?)` — 包一层 sync，记录耗时
- `isDebugLogEnabled()` / `refreshDebugLogEnabled()` — 开关查询

**落盘路径**：`<server 包根>/public/logs/debug-<date>.log`（基于 `import.meta.url` + 相对路径解析，**与 process.cwd 解耦**，从 monorepo 根或 `packages/server` 跑都落盘到同一目录）。`packages/server/.gitignore` 加 `**/public/logs` / `**/debug-*.log` 兜底规则。

**敏感字段脱敏**（双层保护）：

1. **SENSITIVE_KEYS** 大小写不敏感（`apiKey` / `token` / `password` / `secret` / `private_key` / `access_token` / `refresh_token` 等）— 命中整字段替换为 `[REDACTED]`
2. **SENSITIVE_VALUE_RE** 命中 `sk-…` / `sk_…` / `Bearer …` 整段替换为 `[REDACTED]`

**category sanitize**：仅保留 `[a-z0-9_-]`、长度 ≤ 32，避免路径穿越注入。

**开关策略**：

- `DEBUG_LOG=true` 强制开（即使 prod / test / CI）
- `DEBUG_LOG=false` 强制关
- `NODE_ENV=test` / `CI=true` 默认关（避免污染仓库 + 干扰测试）
- 其它非 prod 默认开；prod 默认关

**写盘容错**：失败 best-effort 不抛错，不阻塞主链路。

**主链路埋点**（确保出问题时能定位到具体环节）：

| 文件 | 埋点 |
|---|---|
| `chat/service.ts` | `chat.start` / `chat.config-load` / `chat.workspace-config-load` / `chat.history-load` / `chat.agent-create` / `chat.preflight-done` / `chat.first-chunk` / `chat.stream-timeout` / `chat.done` / `chat.error` |
| `snapshot.ts` | `snapshot.build` (timeAsync) / `snapshot.render` (timeSync) / `snapshot.artifacts` (debugLog) |
| `tools.ts` | 6 个工具全部 `timedExecute` 包装（`timeAsync("tool.<name>")` + `tool.invoke` / `tool.ok` / `tool.error` + 入参形状摘要） |
| `maintenance-summary-service.ts` | `svc.getGlobalMaintenanceSummary` timeAsync 包装 |
| `list-workspace-skills-service.ts` | `svc.listWorkspaceSkills` timeAsync 包装 |

**未埋点的 service**（建议下一轮按需补 `svc.*` 内部 timeAsync）：`read-skill-doc-service.ts` / `get-skill-versions-service.ts` / `search-skills-service.ts` — 当前仅在 tools.ts 工具层有 timing，不阻塞验收。

### 14.8 其他增强（按优先级）

* 🟡 性能优化：按需 code-splitting（build 有 chunk size 提示）
* 🟡 通用组件沉淀：CodeBlock（复制）、loading skeleton、统一 Confirm 弹窗
* 🟡 Skills 运维增强：批量 push、force uninstall、批量 upgrade
* 🟡 Phase 3A（读优先工作流）：`request_clarification` 前端 UI、查询结果到 `ActionCard` 的桥接、基于 `activeSource` 的上下文注入与工具强制检索
* 🟡 Copilot 体验增强：Action 二次确认细化（每个 conflict 单独选择 push/discard/abort）、流式中断/重试（见 §14.6）
* 🟡 Phase 3B（写优先工作流）：创建 workflow 状态机、模板生成与写 workspace 的受控工具
* 🟡 Workflow 路由：若需"非对话的工作流编排"独立页面再起 `/workflow`；**当前 `/copilot` 已基本覆盖其需求，保持唯一路由口径**

## 15. 未来规划 (Future Plans)

### 15.1 Scope 方案支持 (待评估)

**背景**：
在中心仓库（Workspace）中，当 Skill 数量较多时，需要分类存储（嵌套目录）以防止重名。但在项目侧使用时，通常希望保持较短的目录名。

**需求记录**：
- 支持 `@scope/skill-name` 格式的 Skill ID。
- 中心仓库存储路径映射：`packages/@scope/skill-name/`。
- 项目侧落地路径映射：自动剥离 scope，落地为 `.trae/skills/skill-name/`（需处理同项目内不同 scope 但同名 skill 的冲突提示）。
- CLI 兼容：放开 `assertSafeSkillId` 对斜杠的限制，仅允许标准的 `@scope/name` 格式。

**当前状态**：
- **暂不实现**。当前优先使用 **"短前缀命名法"**（例如 `gd-em-left-resources`）来平衡分类与长度需求。
- 待后续 Skill 规模进一步扩大后再考虑放开 Scope 支持。

