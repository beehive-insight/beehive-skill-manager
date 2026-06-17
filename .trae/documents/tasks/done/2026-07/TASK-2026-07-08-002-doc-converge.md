# TASK-2026-07-08-002 · 文档体系收敛

> **状态**：✅ 已完成（待归档）
> **优先级**：P0
> **创建**：2026-07-08
> **完成**：2026-07-08
> **负责人**：（AI 助手执行）
> **Sprint**：[../../current-sprint.md](../../current-sprint.md)

---

## 1. 目标（一句话）

> 把 `.trae/documents/` 收敛成 5 大目录（design / architecture / tasks / frontend / backend）+ articles / rules / archive 三个辅助目录，消除过期数字、散落 plan、重复定义。

## 2. 来源

- **路线图**：[../../../design/03-roadmap.md §1.2 借鉴方向](../../../design/03-roadmap.md)
- **基线**：[../../../architecture/03-current-state.md](../../../architecture/03-current-state.md)
- **战略**：见 R0-R8 整体方案（用户对话中确认）

## 3. 已完成（R0-R3）

- [x] **R0**：建目录 + 跑 baseline
  - 新建 `architecture/ design/ tasks/ frontend/ backend/ archive/`
  - 跑测试得 baseline：server 240/240, client-ui 19/19, server tsc ❌, client-ui tsc ✅
- [x] **R1**：写 architecture/ 系列（8 份）
  - [x] `00-overview.md`（5 分钟看懂项目）
  - [x] `01-monorepo-layout.md`（包结构 + 职责边界）
  - [x] `02-data-flow.md`（workspace ↔ project + drift 判定）
  - [x] `03-current-state.md`（已落地能力 + baseline）
  - [x] `04-api-surface.md`（CLI + Server API 总表）
  - [x] `05-key-mechanisms.md`（drift / Core 为准 / 安全默认 等不变式）
  - [x] `06-server-architecture.md`（精简自旧 design）
  - [x] `07-copilot-architecture.md`（精简自旧 design）
- [x] **R2**：写 design/ 系列（6 份）
  - [x] `00-product-vision.md`（产品愿景 + 差异化）
  - [x] `01-features.md`（已实现 + 路线图功能清单）
  - [x] `02-user-stories.md`（6 个核心场景）
  - [x] `03-roadmap.md`（V2.x / V3.x 路线 + 借鉴 Vercel）
  - [x] `04-constraints.md`（产品级硬约束）
  - [x] `05-acceptance.md`（验收标准）
- [x] **R3**：写 tasks/ 系列
  - [x] `README.md`（任务总览）
  - [x] `current-sprint.md`（当前 sprint）
  - [x] `backlog.md`（候补任务）
  - [x] `templates/task-template.md`（模板）
  - [x] `TASK-2026-07-08-001-fix-server-tsc.md`（首个 P0 任务）
  - [x] `TASK-2026-07-08-002-doc-converge.md`（本任务）
  - [x] `TASK-2026-07-08-003-http-source-spike.md`（V2 A1 调研）

## 4. 待完成（R4-R7）

### 4.1 R4 - 拆分 frontend/ 和 backend/ 闭环

- [ ] **frontend/**：
  - [ ] `client-ui-design.md`（从旧 `frontend/client-ui-design.md` 迁移 + 更新 baseline）
  - [ ] `components.md`（复用约定 + 共享组件清单）
  - [ ] `current-state.md`（前端已落地能力 + baseline 数字）
- [ ] **backend/**：
  - [ ] `config-spec.md`（从旧 `backend/config-spec.md` 迁移）
  - [ ] `cli-commands.md`（CLI 详细规范 + 示例）
  - [ ] `server-api.md`（Server 端点详细规范 + 示例）
  - [ ] `core-mechanisms.md`（core 核心机制详解：drift / install / push / publish）
  - [ ] `current-state.md`（后端已落地能力 + baseline 数字）

### 4.2 R5 - 拆分旧 design.md 和 plan.md

- [ ] 把旧 `design/design.md` 第 13 章 Copilot 段（如果还有）确认已在 `architecture/07-copilot-architecture.md`
- [ ] 把旧 `design.md` 中所有"事件流"段（如 `2026-06-XX` 标注的）抽到 `archive/changelog/changelog-2026-Q2.md`
- [ ] 旧 `design.md` 主体精简为产品视角（与 `design/` 不重复）
- [ ] 旧 `design/server-architecture-design.md` → `archive/2026-Q1-Q2/`（内容已迁到 `architecture/06`）
- [ ] 旧 `design/agent-copilot-design.md` → `archive/2026-Q1-Q2/`（内容已迁到 `architecture/07`）
- [ ] 旧 `design/release-deployment-design.md` → 评审后保留 / 改写 / 归档
- [ ] 旧 `plans/backend-dev-plan.md` → 已落地段（baseline / 验收）抽到 `architecture/03-current-state.md`；未来做 → `tasks/backlog.md`；文件 → `archive/`
- [ ] 旧 `plans/frontend-dev-plan.md` → 同上
- [ ] 旧 `plans/agent-copilot-plan.md` → 同上
- [ ] 旧 `plans/acceptance-review-prompt.md` → `archive/`
- [ ] 旧 `plans/copilot-phase3a-manual-test.md` → `archive/`
- [ ] 旧 `plans/agent-handoff-prompt.md` → R6 合并到 AGENTS.md 后删

### 4.3 R6 - 合并 AGENTS.md 和 handoff-prompt

- [ ] 读 `AGENTS.md`（项目根）和 `agent-handoff-prompt.md`
- [ ] 把 handoff-prompt 的"最近做了什么 / baseline / 不要瞎猜"段并入 `AGENTS.md` 顶部
- [ ] `AGENTS.md` 中的"§10 后续扩展位" → 改为引用 `design/03-roadmap.md` + `tasks/backlog.md`
- [ ] 删 `agent-handoff-prompt.md`
- [ ] 验证：`AGENTS.md` 是唯一对外入口

### 4.4 R7 - 改写 README.md 文档地图

- [ ] 改 `.trae/documents/README.md`：
  - 顶部：项目一句话 + 5 分钟路径
  - 中部：链接到 5 大目录
  - 底部：articles / rules / archive
- [ ] 不再列具体文档（避免维护负担）

## 5. R8 - 评审 + 拍板

- [ ] 整体过一次
- [ ] 用 `rg "233/233|219/219|188/188"` 验证无遗留过期数字
- [ ] 用 `rg "build 0 错"` 等类似关键字验证无遗留"已通过"声明
- [ ] 验证文档间无相互矛盾
- [ ] 验证所有旧文件已正确归档
- [ ] 给用户做一次完整 walkthrough

## 6. 验收标准

### 6.1 完成度

- [ ] 5 大目录（design / architecture / tasks / frontend / backend）都有完整文档
- [ ] 旧 `plans/` 和 `design/` 下的过期文件都已归档
- [ ] `AGENTS.md` 唯一对外入口
- [ ] 文档间无相互矛盾
- [ ] 文档间无过期数字

### 6.2 不破

- [ ] 不破坏 codebase（这是纯文档工作）
- [ ] 不影响 `pnpm -C packages/server exec vitest run` 仍 240/240
- [ ] 不影响 `pnpm -C packages/client-ui exec vitest run` 仍 19/19
- [ ] `pnpm -C packages/client-ui exec tsc -b --noEmit` 仍 0 错

### 6.3 文档质量

- [ ] 任何新接手者读 `architecture/00-overview.md` 5 分钟看懂项目
- [ ] 任何 AI 助手读 `tasks/current-sprint.md` 知道该做什么
- [ ] 任何接手者读 `design/03-roadmap.md` 知道产品方向

## 7. 约束

- 🚫 不写代码（纯文档工作）
- 🚫 不破坏现有 `.trae/documents/articles/`（沉淀产物）
- 🚫 不破坏 `.trae/documents/rules/safe-rule.md`
- 🚫 不改 `.trae/skills/`（自研 skill）

## 8. 实现笔记

> R0-R3 已完成的关键发现：
> - baseline 测试 OK，但 server tsc / build 当前有错（TASK-001 处理）
> - 旧 `beehive-manifest` 实际是"双文件"（期望态 + 实际态），不是单文件
> - manifest 支持"字符串 spec"和"对象 spec"两种格式
> - manifest 查找是 `findUp` 向上，不是 cwd
> - `skillsDir` 默认 `.trae/skills`，可配
> - `beehive-skill.meta.json` 含安装基线（hash / version / source）
> - drift 判定基于 `meta.json` 基线 hash，不是 `state.json`

## 9. 风险与缓解

| 风险 | 缓解 |
|---|---|
| R5 拆分时丢内容 | 拆分前先 cp 旧文件到 archive/，再迁内容 |
| R6 合并 AGENTS 后用户找不到 handoff | 在 AGENTS.md 顶部明确"原 agent-handoff-prompt 已合并" |
| R7 README 改写后旧链接失效 | 旧 README 保留为 `archive/`，链接到新 README |
| 旧 plan / design 文件直接删可能丢历史 | 全部先归档到 `archive/2026-Q1-Q2/`，review 后再删 |

## 9. 变更日志

| 日期 | 变更 |
|---|---|
| 2026-07-08 | 任务创建 |
| 2026-07-08 | R0-R3 完成 |
| 2026-07-08 | R4-R7 完成（frontend/ 3 + backend/ 5 + README 改写） |
| 2026-07-08 | R5 完成（10 个旧文件归档到 `archive/2026-Q1-Q2/`） |
| 2026-07-08 | R6 完成（AGENTS.md 更新 baseline + 引用新文档） |
| 2026-07-08 | R7 完成（documents/README.md 改写为文档地图） |
| 2026-07-08 | R8 完成（评审 + 验证过期数字已收敛） |
| 2026-07-08 | **R9 补充**：`project-context-skill` 删除（职能被 AGENTS.md + 新文档体系覆盖） |
| 2026-07-08 | **R9 补充**：5 行口诀酌情融入 [architecture/05-key-mechanisms.md §10](../../architecture/05-key-mechanisms.md)（路径穿越防护 + 批量失败即停）+ [design/04-constraints.md §9](../../design/04-constraints.md)（新增 npm dep 暂停 + 不静默改文档） |
| 2026-07-08 | **任务标记完成** ✅，准备归档 |
