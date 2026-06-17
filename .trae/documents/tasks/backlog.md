# Backlog · 候补任务

> 来自 [../design/03-roadmap.md](../design/03-roadmap.md) 的候补任务。
> 进入当前 sprint 的项会移到 [current-sprint.md](./current-sprint.md)。

---

## §A Source 扩展

- [ ] **A1** - 远端 tarball source（HTTP URL + sha256 锁定）
- [ ] **A2** - Git source（GitHub / GitLab / 任意 git，sub-path 切片）
- [ ] **A3** - Local registry（`registry.json` 索引 → 多源聚合）

## §B Skill 格式演进

- [ ] **B1** - `SKILL.md` 解析器（YAML frontmatter + Markdown body）
- [ ] **B2** - `beehive-skill.json` ↔ `SKILL.md` 互转工具
- [ ] **B3** - Skill 自描述资源（`scripts/` `references/` `assets/` 标准目录）

## §C Agent 分发深化

- [ ] **C1** - Agent 配置清单化（`agents/*.yaml`）
- [ ] **C2** - Symlink / Copy 双模式
- [ ] **C3** - Project 侧 `.trae/skills` 软链共享

## §D Copilot 演进

- [ ] **D1** - Skill-as-Agent
- [ ] **D2** - 元工具 + 意图路由（Tool > 10 启动）
- [ ] **D3** - 流中断重连 + 服务端断点续传
- [ ] **D4** - ActionType 协议版本化
- [ ] **D5** - Discovery 增强（参考 Vercel 的 `find` + 关键字搜索）

## §E 平台层（远期）

- [ ] **E1** - Well-known 端点（`/.well-known/beehive-skills/index.json`）
- [ ] **E2** - Skill 签名 + 供应链审计
- [ ] **E3** - 多 workspace 联邦（企业场景）
- [ ] **E4** - Skill 评分 / 收藏 / 社区

---

## 启用条件

- **A1 / B1 / D3 / D5**：可立即启动（无前置依赖）
- **A2**：等 A1 落地后（共享 source parser 框架）
- **A3**：等 A1 / A2 落地后
- **B2**：等 B1 落地后
- **C2 / C3**：需评估 Windows 兼容性
- **D1 / D2**：业务明确诉求时启动
- **D4**：业务 / 协议稳定性诉求
- **E1-E4**：V3.x 启动

> 详细路线图见 [../design/03-roadmap.md](../design/03-roadmap.md)
