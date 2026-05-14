# @beehive-insight/skills 文档总目录

## 文档体系说明

本文档为 `@beehive-insight/skills` 项目的统一文档索引，提供文档间的交叉导航能力。所有分类文档均通过相对路径链接关联，确保文档跳转畅通。

---

## 📋 文档分类总览

```
📁 文档目录
├── 📄 README.md（本文档）
├── 📁 design/
│   └── 📄 design.md（产品需求与设计规范）
├── 📁 frontend/
│   ├── 📄 client-ui-design.md（前端设计细节）
├── 📁 backend/
│   ├── 📄 config-spec.md（配置规范）
│   └── 📄 registry-idea.md（Registry分发方案）
└── 📁 plans/
    ├── 📄 backend-dev-plan.md（后端/CLI/Core 开发计划）
    ├── 📄 frontend-dev-plan.md（前端开发计划）
    └── 📄 agent-handoff-prompt.md（开发交接指南）
```

---

## 1️⃣ 设计需求文档（Design）

**分类说明**：包含产品需求、设计规范、交互原型说明等相关文档。

| 文档名称 | 说明 | 关联文档 |
|---------|------|---------|
| [design.md](./design/design.md) | 统一设计文档（总需求 + 架构基线） | [前端技术](./frontend/client-ui-design.md) · [后端技术](./backend/config-spec.md) · [后端计划](./plans/backend-dev-plan.md) · [前端计划](./plans/frontend-dev-plan.md) |

**核心内容**：
- 产品背景与目标
- 核心原则与约束（drift不静默覆盖、安全默认、Core为准等）
- 总体架构设计
- 关键流程定义（init/install/upgrade/push/uninstall等）
- 元信息文件规范
- 验收标准与实现进度

👉 [进入设计需求文档](./design/design.md)

---

## 2️⃣ 前端技术文档（Frontend）

**分类说明**：前端领域的技术方案、架构设计、开发规范、部署指南等内容。

### 2.1 前端设计细节

| 文档名称 | 说明 | 关联文档 |
|---------|------|---------|
| [client-ui-design.md](./frontend/client-ui-design.md) | Client UI 设计说明 | [设计基线](./design/design.md) · [前端开发计划](./plans/frontend-dev-plan.md) |

**核心内容**：
- 信息架构（IA）与路由约定
- 交互与安全策略（写操作确认、冲突处理）
- 状态治理（loading/empty/error统一）
- UI组件与样式约束
- 目录与命名约定
- 数据流与API约定

👉 [进入前端设计细节](./frontend/client-ui-design.md)

### 2.2 前端开发计划

| 文档名称 | 说明 | 关联文档 |
|---------|------|---------|
| [frontend-dev-plan.md](./plans/frontend-dev-plan.md) | Client UI 开发执行计划 | [前端设计](./frontend/client-ui-design.md) · [后端开发计划](./plans/backend-dev-plan.md) |

**核心内容**：
- 项目概述与依赖关系
- 前端包与工程约定
- UI交付物清单（Projects视角、Workspace视角）
- 状态治理与可复用组件
- 当前进度与下一步建议

👉 [进入前端开发计划](./plans/frontend-dev-plan.md)

---

## 3️⃣ 后端技术文档（Backend）

**分类说明**：后端的系统架构、接口定义、数据库设计、部署运维等技术资料。

### 3.1 配置规范

| 文档名称 | 说明 | 关联文档 |
|---------|------|---------|
| [config-spec.md](./backend/config-spec.md) | 配置规范文档 | [设计基线](./design/design.md) · [后端开发计划](./plans/backend-dev-plan.md) |

**核心内容**：
- 配置层级与优先级（默认值→用户级→项目级→环境变量→CLI参数）
- 配置文件格式与校验
- 配置项详细说明（Targets、Workspace、安装策略、安装源等）
- 项目manifest规范
- CLI命令输出规范

👉 [进入配置规范](./backend/config-spec.md)

### 3.2 Registry分发方案

| 文档名称 | 说明 | 关联文档 |
|---------|------|---------|
| [registry-idea.md](./backend/registry-idea.md) | Registry分发方案（可选方案） | [设计基线](./design/design.md) · [配置规范](./backend/config-spec.md) |

**核心内容**：
- Registry作为可选artifact获取渠道
- 与现有架构的关系
- 配置与安全建议
- 迁移注意事项

👉 [进入Registry分发方案](./backend/registry-idea.md)

---

## 4️⃣ 开发计划文档（Plans）

**分类说明**：项目的开发里程碑、任务排期、交付节点等内容。

### 4.1 后端开发计划（CLI/Core/Server）

| 文档名称 | 说明 | 关联文档 |
|---------|------|---------|
| [backend-dev-plan.md](./plans/backend-dev-plan.md) | 后端/CLI/Core 开发计划 | [设计基线](./design/design.md) · [配置规范](./backend/config-spec.md) · [前端开发计划](./plans/frontend-dev-plan.md) |

**核心内容**：
- 分阶段里程碑（阶段0-13）
- 各阶段目标、关键文件、验收标准、预计工时
- 当前实现状态（阶段0-12已完成，阶段13进行中）
- 依赖管理约束

👉 [进入后端开发计划](./plans/backend-dev-plan.md)

### 4.2 前端开发计划（client-ui）

| 文档名称 | 说明 | 关联文档 |
|---------|------|---------|
| [frontend-dev-plan.md](./plans/frontend-dev-plan.md) | 前端开发计划（交付物/页面/里程碑） | [前端技术](./frontend/client-ui-design.md) · [后端开发计划](./plans/backend-dev-plan.md) |

### 4.3 开发交接指南

| 文档名称 | 说明 | 关联文档 |
|---------|------|---------|
| [agent-handoff-prompt.md](./plans/agent-handoff-prompt.md) | 多智能体协作交接Prompt | [设计基线](./design/design.md) · [后端开发计划](./plans/backend-dev-plan.md) · [前端开发计划](./plans/frontend-dev-plan.md) |

**核心内容**：
- 项目定位与硬约束
- 代码位置快速导航
- 管理端补充上下文
- 任务执行格式要求
- Windows优先注意事项

👉 [进入开发交接指南](./plans/agent-handoff-prompt.md)

---

## 📌 文档关联图

```
┌─────────────────────────────────────────────────────────┐
│                    设计基线 (design.md)                   │
│         ↙           ↓           ↘           ↘           │
│   前端设计       配置规范      Registry        开发计划   │
│ client-ui-   config-       registry-     backend-      │
│ design.md    spec.md       idea.md       dev-plan.md    │
│       ↓                      ↓                      │
│   前端开发计划              交接指南                    │
│   frontend-dev-plan.md     agent-handoff-             │
│                             prompt.md                  │
└─────────────────────────────────────────────────────────┘
```

---

## 📝 更新日志

| 日期 | 更新内容 |
|-----|---------|
| 2026-05-26 | 初始化文档分类体系，建立四类文档目录结构 |

---

## 🔗 快速导航

- [产品需求与设计规范](./design/design.md)
- [前端技术文档](./frontend/)
- [后端技术文档](./backend/)
- [开发计划文档](./plans/)
