# `@beehive/skills` 需求说明（PRD）

## 1. 背景

在工作中会持续产出多个 skills。skills 可能是私人的，不能开源；但“安装/升级/卸载/诊断/配置”这套能力可以开源复用。

skills 通过 `npm + verdaccio` 进行分发与版本管理；skill 安装时不进入 `node_modules`，而是落地到特定 IDE/宿主约定的项目目录（例如 Trae：`.trae/skills/<skillId>/SKILL.md`）。

## 2. 产品目标

- 通过全局安装的 CLI（`npm i -g @beehive/skills`）在任意项目内选择 IDE target 并安装一个或多个 skills。
- skills 采用统一版本（lockedstep）：同一次发布包含所有变更的 skills，并统一 bump 版本。
- 项目侧不允许长期分叉：本地对已安装 skill 的修改必须显式处理（回推到 workspace 真源或丢弃），升级不能静默覆盖。
- 提供清晰的配置体系（类似 `.npmrc` 的可见性）：用户可以明确知道 registry、target、安装路径、冲突策略等最终生效值。

## 3. 范围（Scope）

### In scope

- CLI 命令：`init`、`install`、`upgrade`、`uninstall`、`list/status/diff`、`push`、`config`、`doctor`。
- 目标适配：至少支持 `trae`（可扩展 `cursor` 等）。
- 配置体系：项目级/用户级配置文件 + 环境变量 + CLI 参数覆盖；可验证与可诊断。
- 元信息：每个落地 skill 目录内持久化机器可读元信息（如 `beehive-skill.json`）。

### Out of scope（MVP 不做）

- Web 管理后台。
- 自动三方合并复杂冲突（可选增强）。
- 公网 npm 发布（可支持但不作为默认）。

## 4. 核心约束与原则

1) **技能包私有，能力可开源**：CLI 可开源，但 skills 包默认部署在本地/私有 registry（verdaccio）。

补充（发布形态兼容性）：
- ✅ CLI（`@beehive/skills`）可以发布到公网 npm（便于分发与升级）。
- ✅ skills 可以保持私有：
  - 通过私有 registry（如 verdaccio）分发（推荐），或
  - 通过固定本地目录/workspace 真源目录进行同步（后续由 `install/push` 流程支持）。
- ✅ 通过 `registry.scopes` 强制 `@beehive/*` 仅从私有 registry 拉取，避免误拉公网同名包。

2) **统一版本（lockedstep）**：所有 `@beehive/skill-*` 在一次 release 中使用同一个版本号 `X.Y.Z`。

3) **项目不分叉**：

- 已安装 skill 若发生本地修改（drift），CLI 不允许静默升级覆盖。
- drift 的正确处理路径是：
  - `push` 回 workspace 真源（用于后续统一发包），或
  - 丢弃本地修改后继续升级。

4) **安全默认**：

- 敏感配置（token/内网地址等）不得在代码中提供默认值；缺失必须显式报错。
- 默认关闭公网 registry fallback，防止误拉依赖与污染。

## 5. 名词定义

- **CLI/管理器**：`@beehive/skills`，提供配置、安装、升级、卸载与诊断。
- **Skill 包**：独立 npm 包，例如 `@beehive/skill-foo`，由 registry 分发。
- **Target**：安装目标（IDE/宿主适配器），决定落地路径与目录结构（如 Trae）。
- **Project 安装目录**：项目内落地路径，例如 `.trae/skills/<skillId>/`。
- **Workspace 真源目录**：本地固定目录（如 `E:\...\skills-workspace`），作为可发布真源。
- **drift**：项目落地目录与已发布版本基线不一致（本地改动）。

## 6. 目录结构与文件约定（以 Trae 为例）

- `<project>/.trae/skills/<skillId>/SKILL.md`
- `<project>/.trae/skills/<skillId>/beehive-skill.json`（元信息）
- `<project>/.trae/skills/<skillId>/SKILL.local.md`（drift 哨兵与提示，存在则表示需要用户确认）

要求：
- CLI 必须把“受管文件”与“非受管文件”区分开，卸载时不得默认删除非受管文件。

## 7. 元信息文件 `beehive-skill.json`（MVP）

用途：
- 让 CLI 判断当前安装状态、版本、来源、是否 drift。

字段（MVP）：
- `id`: string（skillId）
- `packageName`: string（npm 包名，如 `@beehive/skill-foo`）
- `version`: string（已安装版本 `X.Y.Z`）
- `target`: string（如 `trae`）
- `installedAt`: string（ISO）
- `source`: `registry | workspace | unknown`
- `registry`: string（实际使用的 registry URL）
- `integrity`: string（可选；若能获取，记录 npm tarball integrity）
- `baseline`: object（可选；用于 drift 判定的基线信息）
  - `files`: Array<{ path: string; sha256: string; size: number }>（受管文件清单与校验值；path 为相对 skill 目录路径）
  - `contentHash`: string（可选；由 `files` 规范化计算出的整体 hash，用于快速判定）

受管文件与 drift 判定（MVP 方案）：
- **受管文件（package files）**：从 npm 包 tarball 解压落地到 `<project>/.trae/skills/<skillId>/` 的文件集合（以 tarball 文件列表为准）。
- **工具文件（tool files）**：`beehive-skill.json`、`SKILL.local.md`。卸载可删除；但 **不参与** drift 的内容比对（避免哨兵文件自身导致“永远 drift”）。
- **非受管文件（unmanaged files）**：skill 目录下除受管文件与工具文件以外的文件，卸载默认不删除。
- drift 判定：
  - 优先：若 `baseline.files` 存在，对当前目录的受管文件重新计算 sha256 并与 `baseline.files` 对比；任意差异即 drift。
  - 兜底：若缺少 `baseline`，以 `SKILL.local.md` 的存在作为“需要确认”的信号，并在 `status/diff` 中尽量提供文件级变化提示。

## 8. CLI 命令需求（MVP）

### 8.1 `beehive-skill init`

- 在项目根生成/更新 `beehive-skill-config.yaml`（不覆盖用户已有配置，采用合并或提示）。
- 引导选择默认 target（至少 `trae`）。
- 若 `workspace.dir` 目录不存在则创建；若不存在 workspace 模板项目（以 `package.json` 为判定）则生成模板项目，用于保存 skills 真源。

### 8.2 `beehive-skill install <skill...>`

输入：
- 若传入 `<skill...>`：按具名安装。
- 若未传入 `<skill...>`：展示可选择清单供用户交互选择后安装。

行为：
- 若目标目录不存在：从 registry 拉取对应包并落地安装，写入 `beehive-skill.json`。
- 若目标目录存在：
  - 无 drift：默认 `noop` 或覆盖受管文件（由配置决定）。
  - 有 drift：进入确认流程（见 8.5）。

### 8.3 `beehive-skill upgrade <skill...|--all>`

行为：
- 计算目标版本（默认最新；也支持 `--to X.Y.Z`）。
- 若无 drift：升级并更新元信息。
- 若有 drift：进入确认流程（见 8.5）。

### 8.4 `beehive-skill uninstall <skill...>`

行为：
- 默认仅删除受管文件与元信息。
- 若发现目录存在非受管文件：提示并要求 `--force` 或手动处理。

### 8.5 drift 确认流程（项目不分叉口径）

当检测到 drift：
- 默认停止并提示差异摘要（若可）。
- 提供可选动作（至少二选一 + 取消）：
  - `Push to workspace`：执行 `push`，将本地修改同步到 workspace 真源目录（二次确认）。
  - `Discard local changes`：备份并覆盖/或直接覆盖（依赖配置开关）。
  - `Abort`：取消。

`SKILL.local.md` 规则：
- drift 检测到时生成或更新，记录“检测到本地修改，需要确认后才能升级”的提示。
- drift 被处理（push 或 discard）后，应清理或更新该哨兵文件。

### 8.6 `beehive-skill push <skill>`

目的：把项目内对 skill 的修改同步到 workspace 真源目录，用于后续统一发包。

行为：
- 需要用户确认（展示源路径与目标路径，若目标存在需提示覆盖风险）。
- push 不直接发布 npm 包；发布发生在 workspace 的统一发包流程。
 
workspace 真源目录布局（MVP 约定）：
- `workspace.dir` 是 workspace 根目录。
- 每个 skill 在 workspace 内有一个固定目录：`<workspace.dir>\\packages\\<unscopedPackageName>\\`
  - 例如 `@beehive/skill-foo` → `<workspace.dir>\\packages\\skill-foo\\`
- `push` 的同步范围仅包含 **受管文件（package files）**；不包含工具文件（`beehive-skill.json`、`SKILL.local.md`）。
  - 目的：让 workspace 目录内容保持为可发包的 npm package 形态；由 workspace 的统一发包流程基于 lockedstep 发布到 registry。

### 8.7 `beehive-skill list | status | diff`

- `list`：列出已安装 skills、版本、target、是否 drift。
- `status`：展示单个或全部 skill 的详细状态（来源、registry、安装时间、drift 状态等）。
- `diff`：尽可能展示与基线的差异摘要（MVP 可仅文件级）。

### 8.8 `beehive-skill config ...`

见《配置规范》。

### 8.9 `beehive-skill doctor`

- 检查 registry 可达性、scope registry 配置、目标目录可写、workspace 路径存在与权限。
- 输出必须可操作：每个错误给出修复建议。

## 9. 版本与发布策略（lockedstep）

- 所有 `@beehive/skill-*` 与（可选）元包在一次 release 中统一 bump 到 `X.Y.Z`。
- 版本不可变：禁止覆盖同版本重新发布。
- 私有 skills 默认发布到本地/私有 registry（verdaccio）。

## 10. 验收标准（MVP）

- 能在项目内选择 target，并安装一个或多个 skills 到正确目录。
- 能检测目录已存在与 drift，并在 drift 时强制走确认流程。
- 能卸载且不误删非受管文件。
- 能 push 到 workspace（带确认），并能在后续发布后通过 upgrade 获得新版本。
- `config list` 能清晰展示最终配置及来源；`doctor` 能定位常见问题。

## 11. 当前实现进度（截至 2026-05-12）

说明：本节只同步“仓库当前已落地”的实现状态，便于对照 PRD 做 review。

### 11.1 CLI 命令

- ✅ `beehive-skill init`
  - 已实现：写入/合并项目级 `beehive-skill-config.yaml`；交互补齐必填项；`--yes`（缺失必填项直接报错）；生成/更新 workspace 模板（`--force` 覆盖）。
- 🟡 `beehive-skill config list`
  - 已实现：输出“合并后的最终配置”（YAML）。
  - 未实现：按 key 展示 `value + source(default/user/project/env/cli) + raw`（配置规范要求）。
- ✅ `beehive-skill config validate`
  - 已实现：校验必填项与基础约束，失败以非 0 退出码退出。
- 🟡 `beehive-skill doctor`
  - 已实现：先校验配置；检查 `workspace.dir` 可写（写入/删除临时文件）。
  - 未实现：读取并展示 `.npmrc` 的 registry/scope registry 信息与对照建议（配置规范要求）。
- ⏳ `install / upgrade / uninstall / list / status / diff / push`
  - 未实现：本阶段尚未落地安装与 drift 处理的主流程。

### 11.2 配置体系

- ✅ 多层覆盖已实现：内置默认值（非敏感）→ 用户级 `~/.beehive-skill-config.yaml` → 项目级 `<project>/beehive-skill-config.yaml` → 环境变量 → CLI 参数。
- ✅ 安全默认已实现：
  - `registry.allowPublicFallback` 默认 `false`。
  - `security.requireScopeRegistry` 默认 `true`，且当开启时强制要求 `registry.scopes["@beehive"]`。
  - `workspace.dir` 与 `registry.default` 不提供默认值，缺失会显式报错。
- ✅ 环境变量映射已实现（含 `BEEHIVESKILLS_REGISTRY_SCOPES__*` 批量 scope 映射）。

### 11.3 Workspace 模板

- ✅ 已实现：`init` 确保 `workspace.dir` 下存在可用模板（基于 `templates/workspace/`），首次创建时整体拷贝；已存在时仅在 `--force` 时覆盖。

### 11.4 尚未覆盖的 PRD 核心能力（摘要）

- ⏳ skill 元信息文件 `beehive-skill.json`、受管文件清单与 drift 判定。
- ⏳ drift 确认流程（push / discard / abort）与 `SKILL.local.md` 哨兵规则。
- ⏳ 安装目录的“受管/非受管文件”区分与卸载安全策略。
