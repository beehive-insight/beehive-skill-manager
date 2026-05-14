# `@beehive-insight/skills` 分阶段开发计划（基于 design.md）

本计划基于 [design.md](../design/design.md) 与 [config-spec.md](../backend/config-spec.md) 约束制定，目标是把 CLI/Core 先做正确，再逐步增强可视化能力。

## 依赖管理约束（强制）

- 任何阶段如需新增 npm 依赖：仅允许修改 `package.json` 的 `dependencies` 或 `devDependencies` 字段。
- 一旦修改 `dependencies/devDependencies`：必须立刻暂停该阶段后续步骤，等待人工执行 `pnpm` 安装后再继续。

## 分阶段里程碑（可独立交付）

| 阶段编号 | 目标 | 关键文件 | 新增依赖 | 验收标准 | 预计工时 |
|---|---|---|---|---|---:|
| 0 | **工程基建与测试框架**<br>输入：现有 CLI（已有 `init/config/doctor`）<br>输出：可运行的单测框架 + 基础测试夹具 + CI 级别命令 | `~ packages/cli/package.json`（新增 test 脚本）<br>`+ packages/cli/vitest.config.ts`（或等价配置）<br>`+ packages/cli/src/test-utils/*`（临时目录、fixture、断言工具）<br>`+ packages/cli/src/**/*.test.ts`（先落 2-3 个基础用例：path normalize、mergeDeep、yaml 读写） | `devDependencies`：`vitest`（可选 `@vitest/coverage-v8`）<br>依赖管理：只改 `package.json`，然后暂停等待安装 | - `pnpm -C packages/cli test` 可运行且退出码正确<br>- 至少 3 个稳定单测（Windows 路径场景覆盖）<br>- 自测 checklist：`dev/build/start` 不受影响 | 4–6h |
| 1 | **Skill 安装目录模型 + 安装态元信息落地（beehive-skill.meta.json）**<br>输入：target=trae（先聚焦 `.trae/skills`）+ 已有 ConfigService<br>输出：可读写安装态元信息、可枚举已安装 skills、明确 managed/tool/unmanaged 分类 | `~ packages/cli/src/types.ts`（补齐 `BeehiveSkillMeta`、`BaselineFile` 等类型）<br>`+ packages/cli/src/skills/meta.ts`（读写安装态文件）<br>`+ packages/cli/src/skills/layout.ts`（安装目录规则、文件分类）<br>`+ packages/cli/src/skills/scan.ts`（扫描已安装 skill）<br>`+ packages/cli/src/skills/meta.test.ts`、`layout.test.ts` | 无 | - 在任意项目内：能扫描 `.trae/skills/*/beehive-skill.meta.json` 并输出结构化结果（后续供 list/status 用）<br>- 明确区分：managed files / tool files（`beehive-skill.meta.json`,`SKILL.local.md`）/ unmanaged files<br>- 单测要求：文件分类、读取缺失字段报错、Windows 路径兼容<br>- 风险/回退：先仅支持 `targets.trae.skillsDir` + 约定文件名（后续扩展 cursor） | 6–8h |
| 2 | **基线计算与 drift 判定（sha256 + contentHash）**<br>输入：阶段 1 的文件分类能力<br>输出：可生成 `baseline.files`，可对比当前目录并判定 drift；支持 sentinel `SKILL.local.md` 兜底 | `+ packages/cli/src/skills/hash.ts`（sha256、规范化 hash）<br>`+ packages/cli/src/skills/baseline.ts`（从 managed files 生成 baseline；计算 contentHash）<br>`+ packages/cli/src/skills/drift.ts`（对比 baseline/files；生成/清理 `SKILL.local.md` 规则）<br>`+ packages/cli/src/skills/*.test.ts`（对比/增删改文件用例） | 无 | - 给定一个安装目录：能生成 baseline 并写入 `beehive-skill.meta.json`<br>- 任意 managed file 发生变化：`drift=true`，输出差异摘要（至少文件级：added/modified/deleted）<br>- 若缺 baseline：以 `SKILL.local.md` 存在作为"需要确认"信号（兜底）<br>- 单测要求：新增/删除/内容变更/大小变更；tool files 不参与 drift<br>- 风险/回退：性能风险时先只做文件级 sha256（不做 contentHash 快速路径） | 8–12h |
| 3 | **Workspace/Dir + Artifact 解包落地（install source=workspace/dir/artifact）**<br>输入：配置 `workspace.dir`（必填）与可选本地 `sources.dir`<br>输出：从 workspace/dir 获取 `tgz` artifact（文件名含版本号），安全解包到临时目录，再落地到项目安装目录；写入安装态 meta+baseline | `+ packages/cli/src/sources/workspace.ts`（解析 workspace 真源与 artifacts 路径）<br>`+ packages/cli/src/sources/dir.ts`（本地目录 source）<br>`~ packages/cli/src/installer/extract.ts`（复用：解 tar 到 temp，路径穿越防护）<br>`~ packages/cli/src/installer/install-files.ts`（落地 managed files；写 meta/tool files）<br>`+ *.test.ts`（fixture tgz） | 无（复用现有 tar/解包能力） | - 配置正确：能把 `<skillId>@X.Y.Z.tgz` 安装到 `<project>/.trae/skills/<skillId>/`<br>- `beehive-skill.meta.json` 写入完整字段（含 version/source/artifact/baseline）<br>- 默认不启用任何公网下载源<br>- 单测要求：路径穿越防护（tar entry 不能写出目标目录） | 8–12h |
| 4 | **`list/status/diff`（只读能力）**<br>输入：阶段 1–2 的 scan+drift 能力<br>输出：可列出已安装 skills、展示状态、输出 diff 摘要（MVP 文件级） | `+ packages/cli/src/commands/list.ts`<br>`+ packages/cli/src/commands/status.ts`<br>`+ packages/cli/src/commands/diff.ts`<br>`~ packages/cli/src/program.ts`（注册命令）<br>`+ packages/cli/src/commands/*.test.ts`（用 fixture 项目目录） | 无 | - `beehive-skill list`：输出 `skillId/version/target/drift`（格式稳定）<br>- `status`：展示来源、artifact、installedAt、drift 细节<br>- `diff`：至少输出文件级差异（added/modified/deleted）<br>- 单测要求：空目录、缺 meta、meta 不完整、drift/非 drift 分支<br>- 风险/回退：diff 复杂时先仅输出文件列表（不输出内容 diff） | 6–10h |
| 5 | **`install`（含 onExisting 策略 + drift 确认骨架）**<br>输入：阶段 3 的安装落地；阶段 2 drift 判定<br>输出：支持目录不存在/已存在无 drift/已存在有 drift 的分支处理（prompt + abort/discard/backup/push） | `+ packages/cli/src/commands/install.ts`<br>`+ packages/cli/src/flows/drift-prompt.ts`（`@clack/prompts` 交互选择）<br>`~ packages/cli/src/config/defaults.ts`（补齐 install.strategy 默认值如需要）<br>`+ install.test.ts`（mock source + temp FS） | 无（阶段 3 新增依赖保持不变） | - `install` 行为正确：不存在则安装；存在无 drift 按策略；存在有 drift 必须确认且不静默覆盖<br>- 交互在 TTY 中使用方向键选择；非交互环境需使用 `onDrift=fail` 或 `--yes` 等避免交互<br>- 单测要求：覆盖 3 类分支；Backup 产物路径稳定且不覆盖用户文件 | 10–14h |
| 6 | **`upgrade`（含版本解析 + drift 确认）**<br>输入：install 已可用；workspace/dir/artifact source 已可用<br>输出：支持 `upgrade <skill...|--all> [--to X.Y.Z]`，无 drift 可升级，有 drift 强制确认 | `+ packages/cli/src/commands/upgrade.ts`<br>`+ packages/cli/src/skills/version.ts`（解析版本、选择目标版本）<br>`~ packages/cli/src/flows/drift-prompt.ts`（复用到 upgrade）<br>`+ upgrade.test.ts` | 无 | - `upgrade` 支持 `--to X.Y.Z`；默认目标版本可先要求显式 `--to`（降级）或从 workspace artifacts 中选择最新<br>- 无 drift：升级并更新 meta/baseline；有 drift：必须确认<br>- 单测要求：`--all`、指定 skill、版本不可用报错、drift 分支 | 10–16h |
| 7 | **`push`（同步到 workspace 真源）+ drift 流程接入 push**<br>输入：workspace.dir + 安装目录有 managed files<br>输出：`push <skill>` 同步 managed files 到 `<workspace.dir>/packages/<skillId>/`，并可作为 drift 处理动作之一 | `+ packages/cli/src/commands/push.ts`<br>`+ packages/cli/src/workspace/push.ts`（同步逻辑、覆盖策略、二次确认文案）<br>`~ packages/cli/src/flows/drift-prompt.ts`（加入 Push 选项，受 `install.actions.allowed` 控制）<br>`+ push.test.ts` | 无 | - `push` 前显示源/目标路径并二次确认<br>- 只同步 managed files，不同步 tool files<br>- 目标存在时提示覆盖风险并按策略执行<br>- drift 场景选择 Push 后：能把项目修改带回 workspace<br>- 单测要求：目标目录初始化/已存在覆盖、排除 tool files、Windows 路径 | 8–14h |
| 8 | **`uninstall`（安全卸载 + unmanaged 检测）**<br>输入：已安装目录的分类能力<br>输出：默认只删 managed+tool；发现 unmanaged 要求 `--force` 或提示手动处理 | `+ packages/cli/src/commands/uninstall.ts`<br>`+ packages/cli/src/installer/uninstall.ts`（删除策略）<br>`~ packages/cli/src/program.ts`（注册）<br>`+ uninstall.test.ts` | 无 | - 无 unmanaged：卸载不误删非受管文件<br>- 有 unmanaged：默认拒绝并提示 `--force`；`--force` 也不得误删 unmanaged<br>- 单测要求：含 unmanaged/仅 tool/重复卸载幂等性<br>- 风险/回退：若用户希望全删，提供显式 `--purge`（可选增强，不默认） | 6–10h |
| 9 | **可诊断增强：`config list` 溯源 + `doctor` 检查 workspace/dir/artifact**<br>输入：现有 ConfigService（已能 merge/validate）<br>输出：按 key 输出 `value + source + raw`；doctor 输出 workspace/dir/artifact 可用性与建议 | `~ packages/cli/src/commands/config.ts`（增强 list / 增加 get）<br>`~ packages/cli/src/config/service.ts`（产出 source map）<br>`~ packages/cli/src/commands/doctor.ts`（检查可写性/路径存在/典型误配置）<br>`+ *.test.ts` | 无 | - `config list`：每项包含 key/value/source/raw（敏感项脱敏）<br>- `doctor`：检查 `workspace.dir`、install.source.dir、install.source.artifact/dir 等可用性与典型误配置 | 8–12h |
| 10 | **方案B：中心仓库 packages/storage + publish（发布产物）**<br>输入：中心仓库目录结构（packages 开发态、storage 发布态）<br>输出：从 `packages/<skillId>` 生成 `<workspace>/storage/<skillId>/<skillId>@<version>.tgz`，并让 install/upgrade 从 storage 获取（缺失即报错，禁止"现打包冒充版本"） | `+ packages/cli/src/commands/publish.ts`（新命令）<br>`+ packages/cli/src/workspace/storage.ts`（封装 storage 路径规则）<br>`~ packages/cli/src/sources/workspace.ts`（从 storage 读取；不再自动从目录打包）<br>`+ publish.test.ts` | 无 | - publish 能稳定产出版本化 tgz（文件名/目录结构可推断版本）<br>- version 读取自 `beehive-skill.json`（开发态目录不要求 `package.json`）<br>- install/upgrade 在 source=workspace 时必须命中 storage 产物，否则报错<br>- 版本语义严格：版本名与内容快照一致 | 8–14h |
| 11 | **beehive-skill.json（声明文件）与安装态文件重命名迁移**<br>输入：A 方案口径（声明/安装态拆分）<br>输出：发布包/中心仓库 packages 内 `beehive-skill.json` 仅存声明信息；项目安装态为 `beehive-skill.meta.json`；并实现对旧目录"把安装态写在 beehive-skill.json 里"的兼容迁移策略 | `~ packages/cli/src/skills/meta.ts`（读取/写入文件名与 schema）<br>`~ packages/cli/src/installer/install-files.ts`（写入 meta 文件名）<br>`~ packages/cli/src/skills/layout.ts`（tool files 列表更新）<br>`~ packages/cli/src/workspace/push.ts`（tool files 排除规则更新）<br>`+ migration.test.ts` | 无 | - 旧项目目录存在 `beehive-skill.json` 安装态时能继续工作（兼容读取或自动迁移）<br>- 新安装写入 `beehive-skill.meta.json`<br>- beehive-skill.json（声明）不包含 installedAt/source/baseline/artifact 等字段 | 10–16h |
| 12 | **项目状态快照：beehive-manifest.state**<br>输入：install/upgrade/uninstall 的变更点<br>输出：在项目根维护 `beehive-manifest.state`，记录每个已安装 skill 的安装态信息，供后续 UI/快速读取使用；并定义 .gitignore 建议 | `+ packages/cli/src/manifest/state.ts`（读写 state）<br>`~ packages/cli/src/commands/install.ts`（写 state）<br>`~ packages/cli/src/commands/upgrade.ts`（写 state）<br>`~ packages/cli/src/commands/uninstall.ts`（写 state）<br>`+ state.test.ts` | 无 | - install/upgrade/uninstall 结束后 state 文件与实际安装目录一致<br>- state 文件为工具生成，不要求用户维护，不影响"项目零侵入"策略 | 6–10h |
| 13 | **可选：本地管理端 UI（Projects 视角 + 触发 Core）**<br>输入：CLI/Core 已稳定；UI 只做展示与确认<br>输出：本地 UI 展示 Projects/Skills/Config/Doctor，并通过本地 API 调用 Core 完成 install/upgrade/uninstall/push | `+ packages/client-ui/*`（管理端）<br>`+ packages/server/*`（本地 API） | 取决于技术选型：可能引入 `antd/react-router/ahooks/zustand` 等<br>依赖管理：一旦需要新增依赖，只改 `package.json` 然后暂停等待安装 | - UI 数据与 CLI 输出一致（同一 Core）<br>- UI 触发 install/upgrade/push/uninstall 与 CLI 一致，错误信息可操作<br>- drift 场景不静默覆盖（必须确认）<br>- 本地持久化统一落在 `<workspaceDir>/.beehive-skills-manager-db/`（Projects 列表：`projects/list.json`，兼容迁移旧的 `projects.json`） | 24–60h |
| 14 | **Skill 发布文件白名单（`beehive-skill.json.files`）**<br>输入：design.md 新增 `files` 字段约束<br>输出：`publish` 仅打包白名单命中的文件/目录（强制包含 `beehive-skill.json` + `SKILL.md`），并以此作为 managed files 的边界 | `~ packages/core/src/sources/dir.ts`（读取/校验 `files`，路径不得越界）<br>`~ packages/core/src/sources/pack.ts`（按白名单打包）<br>`~ packages/cli/src/commands/publish.ts`（publish 接入白名单）<br>`~ packages/server/src/routes/workspace.ts`（HTTP publish 接入白名单）<br>`+ *.test.ts`（覆盖 include/越界/空列表） | 无 | - `files` 未声明：行为保持现状（兼容旧 skill）<br>- `files` 声明：artifact 仅包含 `beehive-skill.json`、`SKILL.md` + 白名单文件<br>- 白名单路径必须是相对路径且规范化后仍在 skillDir 内（绝对路径/`..` 越界必须报错）<br>- 单测要求：目录 include、单文件 include、越界拦截、输出清单稳定<br>- 安全要求：tar entry 与落地写入继续保持路径穿越防护 | 6–10h |

## 实现状态（截至 2026-05-25）

- ✅ 阶段 0–9（核心 CLI 能力 + 诊断能力）已落地并通过 `packages/cli` 的 build/test 验证。
- ✅ 安装源已迁移为 `workspace/dir/artifact`，主路径不依赖 registry；registry 仅作为可选方案保留在 [registry-idea.md](../backend/registry-idea.md)。
- ✅ 项目侧支持 `beehive-manifest.(yaml|yml|json)`（向上查找）管理 skills 列表：当 `install/upgrade` 未传参时，从 manifest 读取输入，且以 manifest 所在目录作为 projectDir。
- ✅ 阶段 10–12 已落地并通过 `packages/cli` 的 build/test 验证：
  - ✅ 方案B：中心仓库 packages/storage + publish（严格版本语义；install/upgrade 在 source=workspace 时仅从 storage 取包，缺失即报错）
  - ✅ A：beehive-skill.json 作为声明文件；安装态迁移为 beehive-skill.meta.json（兼容旧目录自动迁移）
  - ✅ 项目 state：beehive-manifest.state（install/upgrade/uninstall 后同步更新）
- ✅ 交互体验：push 与 drift 处理已切换为 `@clack/prompts`（方向键选择/回车确认），并保留 `--yes` 作为非交互环境兜底。
- ✅ 阶段 14（`beehive-skill.json.files` 发布白名单）为新增增强项：设计已更新，代码已接入。
- 🟡 sqlite 仅用于未来客户端/UI 缓存索引；没有客户端前无需实现。

### 阶段 13（管理端 UI）已完成

- ✅ Core 抽离：新增 `packages/core`（`@beehive-insight/skills-core`），CLI 改为依赖并复用 Core；`packages/cli` 全量单测通过。
- ✅ Server↔UI 契约层：新增 `packages/contracts`（`@beehive-insight/skills-contracts`），放置管理端所需的基础 types。
- ✅ 本地服务端：新增 `packages/server`（`@beehive-insight/skills-server`），提供本地 HTTP API。
- ✅ 诊断逻辑下沉：Core 的 `doctorConfig` 被 CLI doctor 与 server doctor 复用。
- ✅ 前端初始化与完整 UI 交付：管理端位于 `packages/client-ui`，技术栈为 React + TailwindCSS + Less + antd + react-router + ahooks + zustand + lucide-react。
- ✅ 本地持久化：`<workspaceDir>/.beehive-skills-manager-db/`（unstorage fs driver）。
- ✅ 页面完整性：
  - Projects 列表：Card/List 双模式 + 添加/删除（含二次确认）
  - Project 详情 Tabs：Skills 表格（rowSelection 批量卸载、行级 push/uninstall、drift Popover 摘要）+ Config + Doctor
  - 批量操作：prepare → 冲突确认（ConflictResolutionModal）→ apply
  - Workspace 视角：Overview（源目录 Publish/Import/View Doc）+ Artifacts（列表/删除）+ Docs（只读预览/截断保护）
- ✅ 主题与体验（2026-05-26）：
  - 全局暖灰黑底色 `#111318` + 面板/边框/文字对比度提升
  - Ant Design 主题 token（`colorBgContainer`/`colorBgElevated`/`borderRadius`）与页面底色形成层级
  - 侧栏导航使用 Ant Design Menu 组件 + 白色高亮
  - 侧栏标题醒目化、页眉区域亮度统一
  - 全页面 ErrorBoundary、统一 ApiErrorAlert/EmptyState/JsonViewer

#### 阶段 13.1（新增）：Workspace 视角（与 Projects 并存）

定位：

- Projects：管理"项目内" skills（保持现状能力即可）
- Workspace：管理 workspace 内 skills 真源（源目录 + 发布产物），仅在 Workspace 视角提供更新/发布/删除（artifact）等操作

Workspace UI 能力（建议分批落地）：

- P0：workspace 概览（workspace.dir 校验、storage 可用性）
- P0：Artifacts 管理（列出版本化 tgz，支持删除某个版本 artifact；不删除源目录）
- P0：文档能力仅只读预览（不在 UI 内编辑/写回）
- P1：源目录更新（Import）：从本地目录导入覆盖 `packages/<skillId>/`（必须二次确认；导入前将现有源目录重命名为 `packages/<skillId>.backup.<timestamp>/` 作为回退点；导入失败可一键恢复）
- P1：Publish：从 `packages/<skillId>` 产出版本化 tgz 写入 storage，并在 UI 展示发布结果/错误

当前进度：

- ✅ P0 已补齐：Workspace 概览页 + Artifacts 列表/删除 + SKILL.md 只读预览
- ✅ P1 已补齐：Import 覆盖源目录（含备份与失败回滚恢复）+ Publish 产物（版本不可变校验）

## 下一步建议（给接手机器/智能体）

1) 🟡 阶段 13 已完成（阶段 0~13 全部交付），MVP 功能已覆盖（2026-06-01 新增增强：未配置友好引导页、Docs 文件树增强、体验一致性优化 7 项改动）。后续优化方向按优先级排列：
   - **体验一致性（✓ 第一批完成）**：Project 详情页 Header 对齐、Workspace 子页面标题清理、全局 scrollbar 定制等 7 项改动已落地
   - 性能优化：按需 code-splitting（目前 build 有 chunk size 提示）
   - 沉淀通用组件：CodeBlock 复制、loading skeleton、统一 Confirm 弹窗
   - Skills 运维增强：批量 push、force uninstall、批量 upgrade
2) 按约定保持 `pages/components` 目录小写或 kebab-case，组件出口统一 `index.tsx`。<mccoremem id="01KS7HA60FFJYT27GEBP9TMNHG" />
