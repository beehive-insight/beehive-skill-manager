# 多智能体协作交接 Prompt（复制给新智能体）

你将接手一个已完成 MVP 的 monorepo 项目：`@beehive-insight/skills`（全阶段 0~13 已完成）。你的任务是在现有基础上做增量优化，确保安全与可诊断。

## 0. 必读文件（权威，优先级从高到低）

1) `/.trae/documents/design/design.md`：统一设计文档（需求 + 架构 + 关键原则）
2) `/.trae/documents/backend/config-spec.md`：配置规范（层级覆盖、必填校验、doctor/config 输出要求）
3) `/.trae/documents/plans/backend-dev-plan.md`：后端/CLI/Core 开发计划（每阶段关键文件/验收/工时）
4) `/.trae/documents/plans/frontend-dev-plan.md`：前端（client-ui）开发计划（交付物/页面/里程碑）

只允许用上述文件作为需求来源；若与代码现状冲突，以文档为准并在输出中说明。

## 1. 项目定位（请牢记）

- 目标：提供可开源的"Skill 安装/升级/卸载/诊断/配置"能力；skills 包本身可以私有。
- 分发：主路径以本地 Source Provider（workspace/dir/artifact）为准；支持 workspace 真源同步（push）。push 成功后应由 `beehive-skill.json.updatedAt + contentHash` 表达 Project/Workspace/Artifact 内容同步状态；不跟踪 Git commit/push 远端状态。registry 仅作为可选方案记录在 [registry-idea.md](../backend/registry-idea.md)（不在主路径启用）。
- 版本：lockedstep（所有 `@beehive-insight/skill-*` 同版本 `X.Y.Z`）。
- 安装：不进入 `node_modules`，而是落地到项目内（例如 Trae：`.trae/skills/<skillId>/...`）。

## 2. 不可违背硬约束（破坏即视为失败）

1) drift 不静默覆盖
- 任何 install/upgrade 只要检测到 drift，禁止静默覆盖；必须 fail 或显式确认流程（push/discard/abort）。

2) 卸载不误删 unmanaged files
- uninstall 默认只删除 managed files + tool files；若发现 unmanaged files，必须提示并要求 `--force` 或用户手动处理。

3) 安全默认
- 敏感配置（token/内网地址等）不得提供默认值；缺失必须显式报错。
- 默认禁止公网 registry fallback（除非用户显式允许）。

4) Core 为唯一事实来源
- CLI 与（可选）管理端 必须共享同一套 Core 逻辑；不得在 UI/命令层复制业务规则。

5) 依赖管理约束（必须遵守）
- 如实现需要新增 npm 依赖：只允许修改 `package.json` 的 `dependencies` 或 `devDependencies` 字段。
- 一旦修改 deps 字段：立刻停止后续步骤，等待我手动执行安装，然后你再继续。

## 3. 完成状态

- ✅ 阶段 0~12（CLI/Core/Server）全部完成
- ✅ 阶段 13（管理端 UI）MVP 全部交付完成（2026-05-26）
- ✅ 新增增强项（已实现 2026-05-27）：`beehive-skill.json` 增加 `files` 字段，白名单确定 publish 打包内容与 managed files 边界（强制包含 `beehive-skill.json`、`SKILL.md`）；后端 + UI 均已接入。
- ✅ 新增增强项（已实现 2026-06-09）：`beehive-skill.json.updatedAt` 用于展示最近一次同步到 workspace 的时间，`contentHash` 用于判断 Project / Workspace / Artifact 是否内容一致；CLI/Client 不跟踪核心仓库 Git 远端状态。
- ✅ 新增增强项（已实现 2026-06-01）：
  - 未配置友好引导页 — AppLayout 启动时全局检查 workspace.dir 配置，缺失时展示 NotConfigured 友好引导页，替代零散 400/500 错误
  - Workspace Docs 文件树以 skillId 为根节点展示（如 `skill-foo`> `SKILL.md` / `scripts/run.ts`），提升目录层级清晰度
- ✅ 体验一致性优化（已实现 2026-06-01）：
  - Project 详情页 Header 与 Workspace/Projects 风格统一：Ant Design Layout Header + text-[30px] + tailwindStyle
  - Config/Doctor 面板从 antd Card 切换为 Skills Tab 风格的统一 panel（rounded-xl bg-app-panel border）
  - Workspace 子页面移除双层标题、预览区高度自适应、全局 scrollbar 定制等
- ✅ Skills 列表增强（已实现 2026-06-16）：
  - 增加名称模糊查询、drift sync 状态快速过滤能力
  - UI 样式对齐现有暗色主题，支持清空筛选条件

所有核心能力已覆盖：config 溯源、doctor 诊断、基线/drift 判定、install/upgrade/uninstall/push、beehive-manifest.state 快照、workspace packages/storage + publish、声明/安装态文件拆分迁移。

新增增强已完成：push/import 等 workspace 更新操作成功后，维护 workspace `beehive-skill.json.updatedAt` 与 `contentHash`；status/UI 可基于 hash 展示“已同步到 Workspace / 本地修改未 push / Workspace 有新内容 / unknown”。

## 3.1 管理端（client-ui）当前上下文

- 管理端前端：`/packages/client-ui`（package name：`beehive-client-ui`）
- 本地 API 服务端：`/packages/server`
- 前端栈：React + Vite + antd + TailwindCSS + Less；路由 `react-router`；hooks `ahooks`；状态 `zustand`；图标 `lucide-react`。<mccoremem id="01KS7EV2WN9K3PSJ7SVPGWZFTA" />
- 前端目录/命名硬约束：`pages/components` 小写或 kebab-case，组件出口统一 `index.tsx`。<mccoremem id="01KS7HA60FFJYT27GEBP9TMNHG" />
- 本地持久化路径（B：以 workspace 为中心）：Projects 列表位于 `<workspaceDir>/.beehive-skills-manager-db/projects/list.json`（自动兼容迁移旧的 `<workspaceDir>/.beehive-skills-manager-db/projects.json`）；workspace 强相关数据统一落在 `<workspaceDir>/.beehive-skills-manager-db/`；存储实现使用 `unstorage`（fs driver）。

已实现的 UI 能力（便于续做）：

- 主题与视觉（2026-05-26 最新改进）：
  - 全局暗色主题：暖灰黑底色 `#111318`，Ant Design token（colorBgContainer/colorBgElevated/borderRadius）形成清晰层级
  - 侧栏导航：Ant Design Menu 组件，active 状态白色高亮
  - 侧栏标题醒目化、页眉区域亮度统一
- Projects：添加/移除项目（二次确认 + Card/List 双模式）
- Project 详情：Skills 表格（rowSelection 批量卸载、drift Popover 摘要）+ Config + Doctor
- 批量操作：prepare → 冲突确认（ConflictResolutionModal）→ apply
- Workspace 视角（2026-05-27 增强）：
  - Overview：Card 显示 dir + files 列表；View Files 不再受 hasDoc 限制
  - Artifacts：列表/删除（useLatest 保持最新依赖）
  - Docs（重写）：左侧 Ant Design Tree 文件树展示所有受管文件；默认自动选中 SKILL.md；右侧预览区展示文件内容
- 全页面 ErrorBoundary、统一 ApiErrorAlert/EmptyState/JsonViewer
- 组件规范（2026-05-27 新增）：
  - 统一 named export（`export { ComponentName }`，禁止 `export default`）
  - 新增 `AsyncContent` 组件封装 loading/error/empty/content 状态
  - ahooks 最佳实践：`useSetState` 管理多状态，`useMemoizedFn` 保持最新依赖，需要最新依赖的回调用 `useLatest`
- 体验一致性优化（2026-06-01）：
  - Project 详情页 Header 与 Workspace/Projects 风格统一：Ant Design Layout Header + text-[30px] + tailwindStyle
  - Config/Doctor 面板从 antd Card 切换为 Skills Tab 风格的统一 panel（rounded-xl bg-app-panel border）
  - Workspace 子页面（Overview/Artifacts）移除双层 text-[30px] 标题，内容区改用 flex-1 自适应
  - Docs 预览区移除硬编码 h-[calc(100%-65px)]，改为 flex-1 自适应布局
  - Project 详情页 Content overflow: hidden → overflow: auto，修复 3 个子路由滚动
  - 全局 scrollbar 定制（6px 细条 + 暗色半透明滑块 + Firefox scrollbar-width: thin）

关键文件（常改动入口）：

- `packages/client-ui/src/components/app-layout/index.tsx`（侧栏布局 + Menu 导航 + 全局配置检查）
- `packages/client-ui/src/components/not-configured/index.tsx`（未配置友好引导页，新增）
- `packages/client-ui/src/components/app-provider/index.tsx`（Ant Design 主题 token）
- `packages/client-ui/src/styles/global.less`（CSS 变量）
- `packages/client-ui/src/styles/tailwind-style.ts`（布局样式常量，contentHeight/header）
- `packages/client-ui/src/index.css`（Tailwind v4 入口 + 全局 scrollbar）
- `packages/client-ui/src/components/async-content/index.tsx`（异步状态封装，新增）
- `packages/client-ui/src/pages/workspace/overview/index.tsx`
- `packages/client-ui/src/pages/workspace/artifacts/index.tsx`
- `packages/client-ui/src/pages/workspace/docs/index.tsx`（重写）
- `packages/client-ui/src/pages/projects/index.tsx`
- `packages/client-ui/src/pages/project/index.tsx`（Project 详情布局，Header + Tabs）
- `packages/client-ui/src/pages/project/config/index.tsx`
- `packages/client-ui/src/pages/project/doctor/index.tsx`
- `packages/client-ui/src/pages/project/skills/index.tsx`
- `packages/client-ui/src/pages/project/skills/install-upgrade-panel/index.tsx`
- `packages/client-ui/src/pages/project/skills/conflict-resolution-modal/index.tsx`

## 4. 发布部署架构

> 完整文档见：[release-deployment-design.md](../design/release-deployment-design.md)

**核心原则：不新增独立分发包。** `@beehive-insight/skills`（CLI 包）作为唯一的 npm 发布载体，Server + UI 以构建产物的形式内置到 CLI 包内。

关键实现路径：
- 新增 `beehive-skill serve` 子命令 → 启动内嵌 Server + 托管 UI
- 扩展 `prepack.js` → 发布前自动构建 Server + UI 并复制到 CLI 包内
- 创建 GitHub CI/CD 流水线 → PR 自动测试 + Tag 自动发布

具体实施细节（打包机制、代码骨架、CI yaml、Electron 计划等）请查阅 [release-deployment-plan.md](./release-deployment-plan.md)。

## 5. 你的任务（增量优化方向）

MVP 功能已覆盖（含 2026-06-01 增强 + 体验一致性优化）。后续优化方向按优先级排列：

1. **体验一致性（✓ 第一批完成，共 7 项改动落地）** — Project 详情页 Header 对齐、Workspace 子页面标题清理、全局 scrollbar 定制等
2. **性能优化** — 按需 code-splitting（build 有 chunk size 提示）
3. **通用组件沉淀** — CodeBlock（复制）、loading skeleton、统一 Confirm 弹窗
4. **Skills 运维增强** — 批量 push、force uninstall、批量 upgrade

选择一个方向，只做该范围的事情：

- 明确输入：当前已有的依赖模块
- 明确输出：要新增/修改的文件清单
- 实现要点：关键分支、错误处理
- 自测 checklist：本地如何验证

## 6. 输出格式（你每次回复必须包含）

1) 本次完成的优化项与目标
2) 变更文件清单（新增/修改）
3) 关键实现说明（只写核心逻辑，不要长篇叙述）
4) 自测 checklist
5) 风险点与回退方案（若遇到阻塞，给出降级路径）

## 7. 本次交接明细 (2026-06-10)
147→
148→### 7.1 Skill 命名规范与 Scope 方案记录
149→
150→**背景**：
151→用户在中心仓库建立嵌套目录（如 `packages/project-a/skill-b`）时，由于 CLI 的 `assertSafeSkillId` 拦截斜杠且 `packages` 扫描不支持嵌套，导致无法发布。
152→
153→**关键结论**：
154→- **当前策略**：优先使用 **“短前缀命名法”**。例如 `projectA-skillB`，以平衡“中心仓库分类防重名”与“项目侧目录长度”的需求。
155→- **未来规划**：已在 `design.md` 第 15 节记录了 **“Scope 方案”** 需求。后续若需支持 `@scope/name` 格式，需放开 CLI 校验并增强 Core 层的路径映射能力（自动剥离 scope 落地）。
156→
157→**修改文件**：
158→- `.trae/documents/design/design.md` — 新增第 15 节“未来规划”，记录 Scope 方案设计需求与当前命名建议。
159→
160→## 8. 本次交接明细（2026-06-09）

### 7.9 Project / Workspace / Artifact 同步状态设计口径（文档与代码已完成）

**修改文件：**
- `.trae/documents/design/design.md` — 记录 `beehive-skill.json.updatedAt` 与 `contentHash` 的语义、push/publish/status/UI 口径
- `.trae/documents/plans/agent-handoff-prompt.md` — 同步本交接口径
- `packages/core/src/skills/decl.ts`、`baseline.ts`、`workspace/sync.ts` — 规范化声明文件、稳定 contentHash、Project/Workspace 同步状态计算
- `packages/core/src/workspace/push.ts`、`packages/cli/src/commands/publish.ts`、`packages/server/src/routes/workspace.ts` — push/import/publish 刷新 workspace `updatedAt/contentHash`
- `packages/cli/src/commands/status.ts`、`packages/server/src/projects.ts`、`packages/client-ui/src/pages/project/skills/index.tsx` — CLI / Server / UI 展示同步状态

**关键结论：**
- `updatedAt`：工具维护字段，用于展示 workspace 真源最近一次被 push/import 等操作更新的时间
- `contentHash`：工具维护字段，用于判断 Project 安装目录、Workspace 真源、Artifact 三者是否内容一致
- 计算 `contentHash` 时，`beehive-skill.json` 只使用去除 `updatedAt`、`contentHash` 后的规范化声明内容，避免自引用
- Project 侧权威值为 `beehive-skill.meta.json.baseline.contentHash`；Workspace / Artifact 侧权威值为 `beehive-skill.json.contentHash`
- CLI/Client 不跟踪核心仓库 Git commit/push 远端状态；Git 状态由用户自行管理

## 8. 本次交接明细（2026-06-02）

### 8.1 LICENSE 文件（2026-06-02）

**新增文件：**
- `LICENSE` — Apache License 2.0，Copyright 2026 Beehive Insight

**说明：**
- 项目根目录新增 `LICENSE` 文件，采用 Apache License 2.0 协议
- 版权所有者：Beehive Insight
- 根 `package.json` 中 `"private": true` 是因为本项目不基于根目录发布 npm 包（各子包独立发布）

## 9. 本次交接明细（2026-05-27）

### 9.1 后端变更

**新增/改动文件：**
- `packages/core/src/types.ts` — `BeehiveSkillDecl` 新增 `files?: string[]` 字段
- `packages/core/src/sources/pack-files.ts` — 新增：路径校验（`path.posix.normalize` +越界检测）、强制包含 `beehive-skill.json` + `SKILL.md`
- `packages/core/src/sources/pack.ts` — `packDirToTgzFile` 新增 `declFiles` 参数
- `packages/core/src/sources/dir.ts` — `readDirSkillDecl` 返回完整声明（含 files）；`getDirTarball` 接入 `declFiles`
- `packages/core/src/sources/pack-files.test.ts` — 新增 13 个单测（校验规则、resolve 逻辑）
- `packages/core/src/sources/pack.test.ts` — 新增 3 个打包集成测试
- `packages/core/src/test-utils/temp.ts` — 新增测试工具
- `packages/server/src/routes/workspace.ts` — `/workspace/skills` 返回 `files`；`/workspace/docs/:skillId/files` 新接口；`/workspace/docs/:skillId` 支持 `?file=xxx`
- `packages/contracts/src/index.ts` — `WorkspaceSkill` 新增 `files`；新增 `WorkspaceSkillFile` 类型

**关键实现说明：**
- `normalize = (p) => path.posix.normalize(p.replace(/\\/g, "/"))`：先统一 POSIX 分隔符，再 normalize，确保 `./xxx.md` 与 `SKILL.md` 同层
- 打包时 files 缺省则打包整个目录（向后兼容）

### 7.2 前端变更

**新增/改动文件：**
- `packages/client-ui/src/components/async-content/index.tsx` — 新增：封装 loading/error/empty/content 四态
- `packages/client-ui/src/pages/workspace/docs/index.tsx` — 重写：Ant Design Tree 文件树 + 默认选中 SKILL.md + `?file=xxx` 预览
- `packages/client-ui/src/pages/workspace/overview/index.tsx` — Card 显示 dir + files 列表
- `packages/client-ui/src/pages/workspace/artifacts/index.tsx` — `useLatest` 替换闭包依赖
- `packages/client-ui/src/services/api.ts` — `listWorkspaceSkillFiles` + `getWorkspaceDoc` 新增 file 参数
- `packages/client-ui/src/App.tsx`、`main.tsx` 及所有 pages — 统一 named export

**关键实现说明：**
- `buildTreeData`：用 Map 建立父子关系，`Object.values().filter()` 提取顶层节点
- `useSetState` 统一管理 `selectedFile/expandedKeys/limit`；`useMemoizedFn` 替代 `useCallback`
- `/docs/:skillId?file=xxx` 路径做 POSIX normalize 后校验越界

### 6.3 单测清单

- Core sources: 16 passed
- CLI publish: 2 passed
- 所有包构建通过

### 7.4 自测 checklist

- [ ] `files: []` 时只打包 beehive-skill.json + SKILL.md
- [ ] `files: ["a.txt", "sub/"]` 时正确包含子目录
- [ ] `./xxx.md` 与 `xxx.md` 处理为同层
- [ ] 越界路径（绝对路径/`..`）抛出 PackFilesError
- [ ] publish tgz 内容与 files 白名单一致
- [ ] Docs 页面 Tree 点击文件正确预览内容
- [ ] 默认选中 SKILL.md
- [ ] 切换 skillId 时重置选中状态

### 8.5 风险点

- Windows 路径 `.\xxx.md` 需先用 `replace(/\\/g, "/")` 再 normalize（已处理）
- dist 缓存：tsc 构建后需确认 dist 文件更新（强制 `tsc -b --force`）

### 8.6 Push 修复：files 字段同步（2026-05-28）

**问题：** push 只依赖 `meta.baseline.files`（安装时快照），用户更新 `beehive-skill.json.files` 后新增的文件不会被 push。

**改动文件：**
- `packages/core/src/workspace/push.ts` — `resolvePushFileList` 新增：优先读取 `beehive-skill.json.files` 确定推送范围；无 `files` 字段时回退到 `baseline.files`（向后兼容）；无 baseline 时扫描目录全量推送（文末兜底）
- `packages/cli/src/commands/push.test.ts` — 新增 2 个单测：`files: ["notes.txt"]` 时只 push 声明+强制文件；`files: []` 时只 push 强制文件

**关键实现说明：**
- 优先级：`beehive-skill.json` 有 `files` 字段 → 用 `resolveSkillFiles` 确定推送列表（强制包含 `beehive-skill.json` + `SKILL.md`）→ 只 push 这些文件
- 向后兼容：没有 `files` 字段或不存在 `beehive-skill.json` → 回退到 `baseline.files`（旧行为）→ 不 push unmanaged 文件
- 兜底：既无 files 字段也无 baseline → 全量推送（极边缘场景）

**单测：** CLI 3 passed（原 1 + 新增 2），Core 35 passed，全量 build 通过

### 8.7 体验一致性优化（2026-06-01）

**已完成 7 项改动：**

1. Project 详情页 Header 与 Workspace/Projects 风格统一：Ant Design Layout Header + text-[30px] + tailwindStyle
2. Config/Doctor 面板从 antd Card 切换为 Skills Tab 风格的统一 panel（rounded-xl bg-app-panel border）
3. Workspace 子页面（Overview/Artifacts）移除双层 text-[30px] 标题，内容区改用 flex-1 自适应
4. Docs 预览区移除硬编码 h-[calc(100%-65px)]，改为 flex-1 自适应布局
5. Project 详情页 Content overflow: hidden → overflow: auto，修复 3 个子路由滚动
6. 全局 scrollbar 定制（6px 细条 + 暗色半透明滑块 + Firefox scrollbar-width: thin）
7. Workspace Docs 文件树以 skillId 为根节点展示（如 `skill-foo`> `SKILL.md` / `scripts/run.ts`），提升目录层级清晰度

**改动文件（共 7 个）：**
- `packages/client-ui/src/pages/project/index.tsx` — Header 统一使用 Ant Design Layout Header + text-[30px]
- `packages/client-ui/src/pages/project/config/index.tsx` — 切换为统一 panel 样式
- `packages/client-ui/src/pages/project/doctor/index.tsx` — 切换为统一 panel 样式
- `packages/client-ui/src/pages/workspace/overview/index.tsx` — 移除双层标题
- `packages/client-ui/src/pages/workspace/artifacts/index.tsx` — 移除双层标题
- `packages/client-ui/src/pages/workspace/docs/index.tsx` — 移除固定高度，改为 flex-1 自适应；文件树以 skillId 为根节点
- `packages/client-ui/src/index.css` — 全局 scrollbar 定制

**关键实现说明：**
- 所有改动均为纯 UI 层调整，无业务逻辑变更
- scrollbar 定制使用 `::-webkit-scrollbar` + `scrollbar-width: thin` 兼容 Firefox
- Workspace Docs 树节点先展开 skillId 根节点，再展开内部文件树

**自测 checklist：**
- [ ] Project 详情页 Header 与列表页视觉对齐
- [ ] Config/Doctor 面板统一使用 rounded-xl bg-app-panel border 样式
- [ ] Workspace 子页面无双层标题
- [ ] Docs 预览区高度自适应，无滚动跳跃
- [ ] Project 详情页内容区滚动正常，无溢出截断
- [ ] 全局滚动条为 6px 细条，鼠标悬浮可见半透明滑块
- [ ] Workspace Docs 文件树显示 skillId 根节点

## 9. 特别注意（Windows 优先）

- 路径处理需兼容 Windows（反斜杠、盘符、相对路径）。
- 解包/写入必须做路径穿越防护：任何 tar entry 不得写出目标目录。
- 不要在仓库内写入或打印任何敏感信息。
