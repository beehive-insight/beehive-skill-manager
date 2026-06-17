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

## 实现状态（截至 2026-06-22）

- ✅ 阶段 0–9（核心 CLI 能力 + 诊断能力）已落地并通过 `packages/cli` 的 build/test 验证。
- ✅ 安装源已迁移为 `workspace/dir/artifact`，主路径不依赖 registry；registry 仅作为可选方案保留在 [registry-idea.md](../backend/registry-idea.md)。
- ✅ 项目侧支持 `beehive-manifest.(yaml|yml|json)`（向上查找）管理 skills 列表：当 `install/upgrade` 未传参时，从 manifest 读取输入，且以 manifest 所在目录作为 projectDir。
- ✅ 阶段 10–12 已落地并通过 `packages/cli` 的 build/test 验证：
  - ✅ 方案B：中心仓库 packages/storage + publish（严格版本语义；install/upgrade 在 source=workspace 时仅从 storage 取包，缺失即报错）
  - ✅ A：beehive-skill.json 作为声明文件；安装态迁移为 beehive-skill.meta.json（兼容旧目录自动迁移）
  - ✅ 项目 state：beehive-manifest.state（install/upgrade/uninstall 后同步更新）
- ✅ 交互体验：push 与 drift 处理已切换为 `@clack/prompts`（方向键选择/回车确认），并保留 `--yes` 作为非交互环境兜底。
- ✅ 阶段 14（`beehive-skill.json.files` 发布白名单）为新增增强项：设计已更新，代码已接入。
- ✅ 2026-06-09 增强：`beehive-skill.json.updatedAt` + `contentHash` 表达 Project / Workspace / Artifact 内容同步状态；push/import/publish 刷新 workspace 的 `updatedAt` + `contentHash`；status 命令 / Server / UI 展示同步状态。
- ✅ 2026-06-18 增强：push 修复（`resolvePushFileList` 优先 `beehive-skill.json.files`，回退到 `baseline.files`，向后兼容）。
- ✅ Agent Copilot v1（2026-06-18）：详见阶段 13 章节末；v1 + 跟进 + 2026-06-22 设计骨架对齐完整记录见 [agent-handoff-prompt.md §5.8/§5.9](./agent-handoff-prompt.md)。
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
- ✅ 体验一致性优化（2026-06-01，共 7 项）：详见 design.md §14.5 / agent-handoff-prompt.md §5.2。
- ✅ Skills 列表增强（2026-06-16）：名称模糊查询、drift sync 状态快速过滤、清空筛选。
- ✅ Agent Copilot（2026-06-18 v1 + 跟进）：详见 design.md §14.6 / agent-handoff-prompt.md §5.7/§5.8。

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

> **本节是下一轮工作的"默认优先级列表"**。如需调整，请与用户确认。

### A. v1.x 增量（"现在做"子集，2026-06-22 决策首选）

按 [agent-copilot-design.md §13](../design/agent-copilot-design.md) 五层 Capability Stack 拆解：

1. ✅ **L1 事实层**：workspace snapshot 进 system message（已完成）
   - 现状：已实现 `buildWorkspaceSnapshot` + `renderWorkspaceSnapshot`，并注入到 chat system message
   - 验收：Copilot 回答"workspace 里有什么"类问题不再答非所问
   - 涉及文件：`packages/server/src/features/ai/chat/{service.ts,snapshot.ts}`
2. ✅ **L2 能力层**：ToolRegistry 6 个只读工具已落地
   - 现状：当前可用工具为 `listInstalledSkills` / `getGlobalMaintenanceSummary` / `read_skill_doc` / `get_skill_versions` / `list_workspace_skills` / `search_skills`
   - 验收结论：L2 工具集已完整；`getGlobalMaintenanceSummary.summary.skillsTotal` 统计口径**已修正**（对齐 `summary.skills.length` 真实总数，与 `needsPush/workspaceChanged/synced/unknown` 分解结果一致）
   - 涉及文件：`packages/server/src/features/ai/{tools.ts,maintenance-summary-service.ts}`、`packages/contracts/src/index.ts`
3. ✅ **L4 完整**：snapshot render 层 + chat 主链路 keywords 注入已全部接通
   - 当前链路：`renderWorkspaceSnapshot` 已支持 `keywords` 排序与 `maxTotalChars` 截断；`features/ai/chat/service.ts` 通过 `extractKeywordsFromMessage(request.message)` 把用户输入的 keywords 透传给 `renderWorkspaceSnapshot`，命中关键字的 skill/artifact 在 system prompt 中优先保留
   - 验收目标已达成：snapshot 大小可控（`maxTotalChars: 6000`），context 不会随项目数线性爆炸，chat 主链路真正能用关键字优先级排序
   - 涉及文件：`packages/server/src/features/ai/chat/{snapshot.ts,service.ts,snapshot.test.ts,service.test.ts}`

### A.1 配套新增能力（2026-06-29 落地）

> 本节是本轮交付中**超出 v1.x L1/L2/L4 范围**的支撑能力，与"v1.x 增量"主线平行。

- ✅ **服务端 debug logger**（`packages/server/src/shared/log/debug-logger.ts`，zero new deps）：
  - API：`debugLog` / `debugLogSync` / `timeAsync` / `timeSync` / `isDebugLogEnabled` / `refreshDebugLogEnabled`
  - 落盘路径：`<server 包根>/public/logs/debug-<date>.log`（基于 `import.meta.url` 解析，**与 process.cwd 解耦**）
  - 敏感字段脱敏：`SENSITIVE_KEYS`（大小写不敏感）+ `SENSITIVE_VALUE_RE`（命中 `sk-…` / `Bearer …`）
  - 开关策略：`DEBUG_LOG=true` 强开；`NODE_ENV=test` / `CI=true` 默认关；prod 默认关；其它 dev 默认开
  - category sanitize：仅保留 `[a-z0-9_-]`，长度 ≤ 32，防路径穿越
  - 写盘失败 best-effort 不抛错
  - 测试：13 个 case 全覆盖（开关 / 写盘 / 脱敏 / sanitize / 失败容错 / timeAsync/timeSync / DEBUG_LOG=true / refresh / 默认 logsDir 路径）
  - `.gitignore` 加 `**/public/logs` / `**/debug-*.log` 兜底
- ✅ **AI chat / snapshot / tools 主链路埋点**（`packages/server/src/features/ai/chat/{service.ts,snapshot.ts,tools.ts}` + `packages/server/src/features/ai/tools/{maintenance-summary-service.ts,list-workspace-skills-service.ts}`）：
  - `chat.start` / `chat.config-load` / `chat.workspace-config-load` / `chat.history-load` / `chat.agent-create` / `chat.preflight-done` / `chat.first-chunk` / `chat.stream-timeout` / `chat.done` / `chat.error`
  - `snapshot.build` (timeAsync) / `snapshot.render` (timeSync) / `snapshot.artifacts` (debugLog)
  - 6 个工具全部 `timedExecute` 包装（`timeAsync("tool.<name>")` + `tool.invoke` / `tool.ok` / `tool.error` + 入参形状摘要）
  - `svc.getGlobalMaintenanceSummary` / `svc.listWorkspaceSkills` timeAsync 包装
- ✅ **snapshot.build sha256 并发化**（`packages/server/src/features/ai/snapshot.ts`）：
  - 引入 `mapWithConcurrencyLimit(pending, SHA256_CONCURRENCY=8, ...)` 把 N 次串行 sha256 降到约 N/8 路并发
  - `cap = min(limit, items.length)` 避免空转
  - 真实运行日志：17 个 artifact → `snapshot.build durMs=23`
  - 验收：解决了"问 workspace skill 总数持续超时"（`snapshot.ts` 串行 sha256 为根因）的工单

> 涉及文件：
> - `packages/server/src/shared/log/debug-logger.ts`（新增）+ `debug-logger.test.ts`
> - `packages/server/.gitignore`（+`public/logs` / `**/public/logs` / `**/debug-*.log`）
> - `packages/server/src/features/ai/chat/{service.ts,snapshot.ts,tools.ts}` + `packages/server/src/features/ai/tools/{maintenance-summary-service.ts,list-workspace-skills-service.ts}`（埋点 / 修复）
> - `packages/server` 全量 188/188、tsc 0 错

### A.2 配套新增能力（2026-06-30 落地）

> 本节承接 §A.1，继续沉淀"超出 v1.x L1/L2/L4 主线"的支撑能力；与 §B Phase 3A 代码层全部收口配套。

- ✅ **Copilot 上下文链路收口 + 测试侧加固**：
  - `packages/server/src/features/ai/chat/router.ts` `POST /api/ai/chat/:conversationId` 真实入口已透传 `context`（route 单测覆盖）
  - `packages/server/src/features/ai/chat/service.ts` `buildContextHint` 已改用 `source="client-context"` + `search_skills(scope="projects")` / `read_skill_doc(...)` 指令，移除错误的 `listInstalledSkills(project=...)` 语义（service 单测覆盖）
  - `packages/client-ui/src/pages/copilot/hooks/use-action-handler.tsx` `buildClarificationReply` 补 2 个 case（payload 未知字段透传 + options 重复 value 不去重），`use-action-handler.test.ts` 现共 9 个 case 全绿
  - `packages/client-ui/src/stores/copilotStore.ts` `setActiveId` 不再清空 `activeSource`；`projectMessagesToItems` 已能从 assistant 文本重建 ActionCard / clarification 卡片（4 + 6 = 10 个 store 单测覆盖）
- ✅ **conversations 测试临时文件兜底**：
  - 新增 `packages/server/test/global-conversations-cleanup.ts` + `packages/server/vitest.config.ts` 注册 `globalSetup`
  - vitest 启动前记录 baseline `<packages/server>/public/conversations/*.json`，结束 teardown 只删"测后新增"的临时文件，保留测试前已存在的真实会话（避免误删用户在仓库里的真实 .json）

> 涉及文件：
> - `packages/server/src/features/ai/chat/{router.ts,service.ts}`（context 透传 + hint 语义修正）
> - `packages/client-ui/src/stores/copilotStore.ts` + `copilotStore.test.ts`（新增）
> - `packages/client-ui/src/pages/copilot/hooks/use-action-handler.tsx` + `.test.ts`
> - `packages/server/test/global-conversations-cleanup.ts`（新增）+ `packages/server/vitest.config.ts`
> - server vitest 16 文件 233/233 通过；client-ui vitest 2 文件 19/19 通过；`pnpm -C packages/server build` 与 `pnpm -C packages/client-ui exec tsc -b --noEmit` 0 错（与 §B 一致；本节初稿为 2026-06-29 12 文件 145/145，2026-06-30 新增 4 个 service/tool 单测后口径同步）

### B. Phase 3A（读优先工作流）✅ 已交付（2026-06-30 独立验收通过）

- ✅ **代码层全部收口**：`request_clarification` UI、查询结果到 `ActionCard` 的桥接、`activeSource` + chat `context` 的基础代码都已就绪
  - ✅ `/api/ai/chat/:conversationId` 已真实透传 `context`（route 单测覆盖）
  - ✅ `buildContextHint` 已改用 `client-context` + `search_skills(scope="projects")` / `read_skill_doc(...)` 指令，不再引用不存在的 project 过滤能力（service 单测覆盖）
  - ✅ clarification 选项点击后会回发结构化 `clarification_reply` JSON 块（9 个 buildClarificationReply 单测覆盖）
  - ✅ `copilotStore.setActiveId()` 不再清空 `activeSource`，上下文在切会话/新建会话后可稳定跨轮次保留（4 个 store 单测覆盖）
  - ✅ 历史 `ActionCard` / clarification 卡片已能从会话消息重建，刷新页面或重开会话后可继续点击（6 个 store 单测覆盖）
- ✅ **测试侧加固**：`packages/client-ui/src/stores/copilotStore.test.ts` 10 个 case + `packages/client-ui/src/pages/copilot/hooks/use-action-handler.test.ts` 9 个 case 全绿
- ✅ **conversations 测试临时文件兜底**：`packages/server/test/global-conversations-cleanup.ts` + `vitest.config.ts` 注册 `globalSetup`：vitest 启动前 baseline 现有 `<packages/server>/public/conversations/*.json`，结束 teardown 只删"测后新增"的临时文件，保留测试前已存在的真实会话（避免误删用户在仓库里的真实 .json）
- ✅ **最小手测文档已落档**：[`/.trae/documents/plans/copilot-phase3a-manual-test.md`](./copilot-phase3a-manual-test.md)（3 个 Test Case + 12 项正向证据）
- ✅ **独立验收复核**（2026-06-30）：server vitest 16 文件 233/233 通过；client-ui vitest 19/19 通过；`pnpm -C packages/server build` 与 `pnpm -C packages/client-ui exec tsc -b --noEmit` 0 错；§2 严重缺陷清单零命中
- **默认下一步**：见 handoff §下一步默认目标 §1a/§1b/§1c（补手测档收口 + useActionHandler hook 层 RTL 覆盖 + Ask Copilot 入口重启时 URL→store 链路梳理）
- 范围约束：本阶段不新增 `generateSkillTemplate` / `writeToWorkspace` 等写入型工具，不改变"Copilot 不自动驾驶"的核心口径

### C. Copilot 体验增强

- Action 二次确认细化：把"默认 discard"改为可让用户对每个 conflict 单独选择 `push` / `discard` / `abort`
- 流式中断/重试：网络抖动时自动重连最后一段（先以首包/idle 分段超时兜底）

### D. 性能与组件沉淀

- 按需 code-splitting（build 有 chunk size 提示）
- CodeBlock（复制）、loading skeleton、统一 Confirm 弹窗

### E. Skills 运维增强

- 批量 push、force uninstall、批量 upgrade

### 约束（任何阶段都必须遵守）

1) 按约定保持 `pages/components` 目录小写或 kebab-case，组件出口统一 `index.tsx`。
2) 不新增 npm 依赖（除非显式授权）；若必须新增，只改 `package.json` 后立即暂停等待用户安装。
3) 实施偏差记录：参考 v1 实施偏差表（详见 [agent-handoff-prompt.md §5.8.1.3/§10.3](./agent-handoff-prompt.md)），新增功能时同步记录"原设计 vs 实际实现 vs 原因"。<mccoremem id="01KS7HA60FFJYT27GEBP9TMNHG" />

## 变更记录

- 2026-06-25：同步 v1.x L1/L2/L4 的真实实现状态与验收结论（L1/L2 已完成；L4 render 层已落地，但 chat 主链路 keywords 注入仍待接线；`getGlobalMaintenanceSummary.summary.skillsTotal` 统计口径待修正）。
- 2026-06-29：**v1.x 增量 L1/L2/L4 全部收口**：L4 chat 主链路 keywords 注入接通（`features/ai/chat/service.ts` `extractKeywordsFromMessage` → `renderWorkspaceSnapshot({ maxTotalChars, keywords })`）；`getGlobalMaintenanceSummary.summary.skillsTotal` 改用 `summary.skills.length` 对齐真实总数。**配套新增 debug logger + AI/snapshot/tools 主链路 debugLog/timing 埋点 + snapshot.build sha256 8 路并发（O(N) → O(N/8)）**。`packages/server` 全量 188/188、tsc 0 错。详见 [design.md §14.6 / §14.7.2](../design/design.md)。
- 2026-06-30：**L4 P1 模型测试端点切换**：删 `POST /api/ai/config/test`（`ai-config-service.testAIConfig` + `ai-config-router.handleTest`）；新建 `POST /api/ai/model-validate`（`ai-model-validate-router.ts` + `ai-model-validate-service.ts`），**只读 server-side 当前生效 AIConfig**；已注册到 `app.ts`；contracts `AITestConfigRequest/Response` 改名 `AIModelValidateRequest/Response`；前端 `api.testAIConfig(form)` → `api.validateAIModel()`（无 body）；app.test.ts 删 2 条 /test 用例、新增 2 条 /model-validate 用例。**Ask Copilot 上下文注入入口暂停**（用户决定）：删 5 处按钮（Projects Table/Card、Workspace Overview Table/Card、Workspace Artifacts Table）；Copilot Page 不再提供这些入口按钮，但页面内部仍会在进入时读取一次 `?projectId&skillId` 写入 `activeSource` 后清掉 URL；底层 `buildContextHint` + `ChatRequest.context` + 7 条单测保留。`packages/server` 全量 219/219、tsc 0 错；contracts / client-ui 编译通过。
- 2026-06-30：更新下一步默认路线：Phase 3 先做“读优先工作流”（查询/问答/澄清/推荐受控操作），写入型 workflow 后置。
- 2026-06-30：**验收同步**：Phase 3A 状态改写为"已部分落地但未通过验收"。主要阻塞项为 `features/ai/chat/router.ts` 未透传 `context`、`buildContextHint` 工具语义错误、clarification 尚未结构化回传；因此默认下一步改为"先修验收缺陷，再继续扩功能"。
- 2026-06-30：**验收复核同步**：前一轮 3 个阻塞项已修复并补测；默认下一步改为"修 `activeSource` 生命周期 + 重建历史 action/clarification 卡片 + 补最小 `/copilot` 手测"，用于交接给低 token 模型继续收口。
- 2026-06-30：**Phase 3A 代码层全部收口 + 测试侧加固 + conversations 兜底**：
  - `setActiveId` 不清空 `activeSource` + `projectMessagesToItems` 重建 action/clarification 卡片，均已在 `packages/client-ui/src/stores/copilotStore.test.ts`（10 个 case）覆盖
  - `use-action-handler.test.ts` 补 2 个 case（payload 未知字段透传 + options 重复 value 不去重），现共 9 个 case
  - server `packages/server/test/global-conversations-cleanup.ts` + `vitest.config.ts` 注册 `globalSetup`：vitest 启动前 baseline 现有 `.json`，结束 teardown 只删"测后新增"的文件，保留用户真实会话
  - 默认下一步改为"补最小 `/copilot` 手测文档"
