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
- [ ] **B4** - Internal skill 隐藏（`beehive-skill.json` 增加 `internal: true`）
  - decl 新增 `internal?: boolean` 可选字段
  - `scanInstalledSkills` 默认过滤 internal skill
  - `searchSkills` Copilot tool 同样过滤
  - `--include-internal` 或 doctor 可查看

## §C Multi-Target 分发

- [ ] **C1** - Agent 配置清单化（`agents/*.yaml`）
- [ ] **C2** - Canonical 层（`.agents/skills/`）+ symlink 分发
  - 新增 `getCanonicalSkillsDir()` → `.agents/skills/<id>/`
  - `meta.target` 扩展为 `string | string[]`
  - install 写 canonical + `symlink-dir` 创建 target symlink
  - drift 在 canonical 检测（一次即可）
  - 向后兼容：单 target 无 canonical 层继续工作
- [ ] **C3** - 引用计数式删除 + multi-target sync
  - 删 target 先删 symlink，引用计数归零才删 canonical
  - 更新只改 canonical，symlink 透传
- [ ] **C4** - `--target trae,cursor` 多目标安装（CLI 参数解析）
- [ ] **C5** - Agent 环境检测（CLI 被 agent 程序化调用时自动 `--yes`）
  - 检测环境变量 / 进程特征判断是否在 agent 内运行
  - agent 环境自动跳过交互式 prompt
  - 非 agent 保持现有交互行为

## §F 安全缺口补齐（来自 vercel-skills 对比）

- [ ] **F1** - 终端转义清理（`sanitize.ts`，CWE-150 防御）
  - 剥离 CSI/OSC/DCS/C1 六类转义序列
  - 应用点：skill name/description/文件内容的终端输出
- [ ] **F2** - skillId 归一化（`sanitizeName`）
  - 过滤非法字符 + 限长 255 + 拒绝 `..`
- [ ] **F3** - 路径安全统一入口
  - 合并 `uninstall.ts` 和 `push.ts` 的重复 `assertSafeRelativePath`
  - 导出 `isPathSafe`/`pathsOverlap`/`isSubpathSafe`

## §G Doctor 增强

- [ ] **G1** - 上游删除检测
  - `resolveWorkspaceSyncInfo` 增加 `workspace_deleted` 状态
  - workspace 目录存在但 skill decl 不存在 → `workspace_deleted`（区别于 `unknown`）
  - doctor 扫描 `workspace_deleted` 的 skill，提示"上游已删除，是否卸载"
  - 非交互模式下只报告不操作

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

- **F1 / F2 / F3**：可立即启动（无前置依赖，安全缺口补齐）
- **B4**：可立即启动（无前置依赖，decl 加字段 + scan 过滤）
- **G1**：可立即启动（无前置依赖，sync 状态扩展 + doctor 增强）
- **A1 / B1 / D3 / D5**：可立即启动（无前置依赖）
- **A2**：等 A1 落地后（共享 source parser 框架）
- **A3**：等 A1 / A2 落地后
- **B2**：等 B1 落地后
- **C2**：需引入 `symlink-dir` 依赖 + Windows junction 验证
- **C3**：等 C2 落地后
- **C4**：等 C2 落地后
- **C5**：可立即启动（无前置依赖，CLI 层环境检测）
- **D1 / D2**：业务明确诉求时启动
- **D4**：业务 / 协议稳定性诉求
- **E1-E4**：V3.x 启动

> 详细路线图见 [../design/03-roadmap.md](../design/03-roadmap.md)
