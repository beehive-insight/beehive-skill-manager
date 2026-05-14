---
name: "project-context-skill"
description: "维护交接 Prompt，并按需更新设计/计划/进度文档。切换智能体、创建新任务、或需要同步阶段进度与设计变更时调用。"
---

# Schedule Task Skill（交接与计划更新）

## 何时调用

在以下任一场景调用本 skill：

- 你准备切换到新的智能体，或需要把当前上下文“交接”给新的智能体
- 你准备创建一个复杂任务（Task）并希望任务执行前先整理“上下文 + 约束 + 当前进度”
- 你要求同步/更新计划、进度、设计文档（尤其是阶段切换、范围变更、验收口径变化）
- 你希望生成一个“可复制给新智能体”的统一 Prompt，减少反复解释

## 权威输入（只允许这些作为需求来源）

必须以这些文档为权威来源；若与代码现状冲突，以文档为准，并在输出中说明冲突点：

- `e:\alphabetabc-fe\beehive-insight\beehive-skill-manager\.trae\documents\design\design.md`
- `e:\alphabetabc-fe\beehive-insight\beehive-skill-manager\.trae\documents\backend\config-spec.md`
- `e:\alphabetabc-fe\beehive-insight\beehive-skill-manager\.trae\documents\plans\backend-dev-plan.md`
- `e:\alphabetabc-fe\beehive-insight\beehive-skill-manager\.trae\documents\plans\frontend-dev-plan.md`
- 交接 Prompt 主文件：`e:\alphabetabc-fe\beehive-insight\beehive-skill-manager\.trae\documents\plans\agent-handoff-prompt.md`

## 交付目标

调用后需要产出两类结果：

1. 交接 Prompt（主目标）

- 自动维护 `agent-handoff-prompt.md`：保证其内容与当前事实一致、可直接复制给新智能体使用
- 当发现已实现能力/关键入口/关键路径发生变化时，必须同步更新该文档中的对应段落

2. 计划/进度/设计（按需目标）

- 对 `.trae/documents/plans/` 与 `design.md` 的更新必须“先问再改”
- 先向用户提出需要确认的问题（例如：要更新哪一阶段？是否记录为已完成？是否调整验收口径？）
- 得到用户确认后再落盘修改

## 更新策略（可改正文，但要可追踪）

允许直接修改正文，但必须满足：

- 不引入与权威来源冲突的新需求
- 每次改动都要“可诊断”：在文档内保留“变更记录”小节（或沿用已有记录方式），至少包含：变更原因、影响范围、涉及文件/模块（不写敏感信息）
- 不要把一次性的对话细节写进设计文档；只写稳定结论与可复用规则

## 工作流程（必须按顺序）

1. 读取权威文档

- 读取上面列出的权威输入，确认硬约束与当前阶段要求

2. 梳理当前状态

- 从用户最近的指令/对话中提炼：当前要做的阶段/模块、已完成/未完成事项、风险点、阻塞点

3. 更新交接 Prompt（自动）

- 把“项目定位、硬约束、代码入口、已实现能力、关键文件、下一步范围”更新到 `agent-handoff-prompt.md`
- Windows 优先：涉及路径时使用 Windows 友好的表述（盘符/反斜杠/相对路径风险提示）

4. 决定是否更新其它文档（先问）

- 若发现计划/设计需要同步（例如：阶段范围变化、验收标准调整、重大架构决定变化），先向用户提问确认
- 用户确认后才对对应文档进行修改

5. 输出交接 Prompt（可复制）

- 输出一段“可直接复制”的交接文本，内容应与 `agent-handoff-prompt.md` 一致（可略去与任务无关的冗余）

## 输出格式（每次回复必须包含）

按以下格式输出（与交接文档约定保持一致）：

1. 本次完成的阶段编号与目标
2. 变更文件清单（新增/修改）
3. 关键实现说明（只写核心逻辑）
4. 单测清单与覆盖点
5. 自测 checklist
6. 风险点与回退方案（阻塞则给降级路径）

## 安全与合规

- 不要写入、打印或回显任何敏感信息（token、内网地址、账号口令等）
- 任何“敏感配置”不得提供默认值；缺失必须显式报错（只在文档中表达规则，不要填默认值）
- 解包/写入涉及路径时必须强调路径穿越防护要求（尤其是 tar entry）

## 交互规则（必须遵守）

- 若需要新增 npm 依赖：只允许改 `package.json` 的 `dependencies/devDependencies`；一旦修改，立即停止并等待用户手动安装后再继续
- 若需要更新 plans/design：先问用户是否要更新、更新到哪一节、是否标记完成/调整范围，再落盘

## 例子

### 例 1：用户说“我准备切换智能体继续做阶段 13”

- 自动更新 `agent-handoff-prompt.md`
- 输出可复制交接 Prompt
- 询问：是否需要把 `frontend-dev-plan.md` 的阶段 13 标记为进行中/已完成？是否更新验收点？

### 例 2：用户说“我们决定修改 drift 的处理策略”

- 先对照权威文档确认是否允许该策略
- 若允许：询问是否同步更新 `design.md` 与计划文档
- 得到确认后再修改对应段落，并同步 `agent-handoff-prompt.md`
