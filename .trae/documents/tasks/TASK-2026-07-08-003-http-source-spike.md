# TASK-2026-07-08-003 · V2 A1 HTTP tarball source 调研

> **状态**：⏳ 待启动
> **优先级**：P1
> **创建**：2026-07-08
> **负责人**：（待指派）
> **Sprint**：[../../current-sprint.md](../../current-sprint.md)

---

## 1. 目标（一句话）

> 完成 V2 A1 "HTTP tarball source" 的技术调研 + 选型 + PoC 计划，明确是否进入实施。

## 2. 来源

- **路线图**：[../../../design/03-roadmap.md §3.1 §A1](../../../design/03-roadmap.md)
- **产品愿景**：[../../../design/00-product-vision.md §5.3 借鉴方向](../../../design/00-product-vision.md)
- **借鉴**：[Vercel Labs `skills`](https://github.com/vercel-labs/skills) 的 `src/source-parser.ts` / `src/add.ts`

## 3. 调研范围

### 3.1 用户故事

```
用户希望：beehive install https://internal.example.com/skills/my-skill@1.0.0.tgz
效果：下载 tarball + sha256 校验 + 解压到 .trae/skills/my-skill/
```

### 3.2 关键技术问题

| 问题 | 候选方案 | 待验证 |
|---|---|---|
| 下载方式 | `fetch` (Node 18+) / `https` / 第三方 | 进度条、超时、断点续传 |
| 校验方式 | sha256 内嵌在 manifest / 单独 sidecar / 无 | 误用风险 |
| 协议支持 | https only / https + http（内部） | 安全默认 |
| 协议拒绝 | 拒绝 `http://` / 拒绝 `file://` / 拒绝 `ftp://` | 明确协议白名单 |
| 缓存 | 不缓存 / ETag / Last-Modified | 离线场景 |
| Source parser 集成 | 复用现有 `core/sources/artifact.ts` / 新增 `core/sources/http.ts` | 架构不变式 |
| 与 manifest 集成 | `beehive-manifest.yaml` 加 `source: http` / 加 `packageName` 字段 | schema 变更 |
| CLI 命令 | `beehive install https://...` 直接支持 / 必须配 manifest | UX 一致性 |

### 3.3 借鉴 Vercel Skills

- Vercel `src/source-parser.ts` 已有完整 source 解析（GitHub / GitLab / 任意 git / 本地 / well-known）
- 但 Vercel 默认**开放**（任何人都能 add），我们是**默认关闭**（需显式配置）
- 借鉴的"源解析"思路，不借鉴"默认开放"策略

## 4. 任务清单

### 4.1 调研阶段

- [ ] 读 Vercel `src/source-parser.ts` 完整源码
- [ ] 读 Vercel `src/add.ts` 完整源码
- [ ] 列 Vercel 支持的所有 source 类型
- [ ] 写"我们能从 Vercel 借鉴什么 / 不能借鉴什么"对比表
- [ ] 调研 Node 18+ `fetch` + `AbortController` 的 timeout / progress 用法

### 4.2 选型阶段

- [ ] 决定"http source"的核心 API 形态（CLI 参数 / manifest 字段 / server 端点）
- [ ] 决定 sha256 校验机制（用户必填 / 可选 / 默认禁用）
- [ ] 决定协议白名单（https only / https + http for 内网 IP）
- [ ] 决定是否支持"无 sha256"（仅允许 internal workspace / 显式开关）
- [ ] 写选型 ADR（Architecture Decision Record）

### 4.3 PoC 计划

- [ ] 写 PoC 任务卡片（`TASK-2026-XX-XX-004-poc-http-source.md`）
- [ ] 列 PoC 的功能子集
- [ ] 列 PoC 的验收标准
- [ ] 列 PoC 的时间投入

### 4.4 文档阶段

- [ ] 更新 [../../../design/03-roadmap.md §A1](../../../design/03-roadmap.md)（如选型有变）
- [ ] 写调研报告（位置待定，可能是 `architecture/08-source-extension-research.md`）
- [ ] 给产品 / 架构师做一次汇报

## 5. 验收标准

### 5.1 调研成果

- [ ] Vercel Skills 借鉴对比表
- [ ] 选型 ADR（含 3 个候选方案对比）
- [ ] PoC 任务卡片（粗粒度）
- [ ] 调研报告（≥ 1 页）

### 5.2 不破

- [ ] 不写实际代码（仅调研 + 计划）
- [ ] 不修改任何 source 文件
- [ ] 不破坏现有 `core/sources/workspace.ts` / `dir.ts` / `artifact.ts`

### 5.3 约束

- 🚫 调研不引入新依赖
- 🚫 调研不破坏 V1.x baseline
- 🚫 调研产出的选型必须符合"默认禁用公网源"原则

## 6. 约束

> 同 [../../../design/04-constraints.md](../../../design/04-constraints.md)

## 7. 实现笔记

> （调研时填）

## 8. 风险与缓解

| 风险 | 缓解 |
|---|---|
| Vercel Skills 设计哲学与"私有可控"冲突 | 借鉴"解析"思路，不借鉴"默认开放"策略 |
| HTTP 下载可能引入网络攻击面（DNS rebinding / SSRF） | 强制 https only + 显式白名单 + 拒绝 127.x / 10.x / 172.16-31.x / 192.168.x |
| 用户配置错 URL 导致生产事故 | 默认禁用 + 显式确认 + dry-run 模式 |

## 9. 变更日志

| 日期 | 变更 |
|---|---|
| 2026-07-08 | 任务创建 |
