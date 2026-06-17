# 05 · 验收标准

> 每个功能 / 任务的验收标准。
> 任务级验收见 [../tasks/templates/task-template.md](../tasks/templates/task-template.md)。

---

## 1. 功能验收（FVT）

每个功能上线前必须：

### 1.1 单元测试

- [ ] 核心逻辑（drift / install / upgrade / push / publish）有单测
- [ ] 边界条件（drift / conflict / 版本不匹配）有覆盖
- [ ] 错误路径（not_found / invalid / timeout）有覆盖

### 1.2 集成测试

- [ ] 端到端流（CLI 一次性 / Server 端到端 / UI 交互）有覆盖
- [ ] Copilot 流式响应 + Tool 调用有覆盖
- [ ] ActionCard 渲染 + 确认 + 执行有覆盖

### 1.3 安全验收

- [ ] drift 显式处理（不静默覆盖）
- [ ] API key 脱敏（不返回原值）
- [ ] 路径不外泄（Copilot tool 输出仅 basename / 相对路径）
- [ ] 显式确认（所有写操作有 ActionCard / CLI 触发）

### 1.4 文档验收

- [ ] 更新 [../architecture/](../architecture/) 中对应章节
- [ ] 更新 [../frontend/](../frontend/) 或 [../backend/](../backend/) 闭环文档
- [ ] 更新 CHANGELOG / release notes

---

## 2. 性能验收（PVT）

| 指标 | 阈值 |
|---|---|
| CLI 命令响应 | < 2s（不含网络） |
| Server API 响应（非 chat） | p95 < 500ms |
| Copilot 首包 | p95 < 30s（含模型思考） |
| Copilot 已开流后 chunk 间隔 | p95 < 5s |
| snapshot.build（17 个 artifact） | < 50ms（实测 23ms） |

---

## 3. 兼容性验收

### 3.1 平台

- [ ] Windows 10/11（PowerShell 7+）
- [ ] macOS 13+
- [ ] Linux（Ubuntu 22+）

### 3.2 Node

- [ ] Node 18.x
- [ ] Node 20.x
- [ ] Node 22.x

### 3.3 pnpm

- [ ] pnpm 9.x
- [ ] pnpm 10.x

---

## 4. 回归验收

每次发版前必须：

- [ ] 跑完整测试套件（server / client-ui / core / contracts / cli）
- [ ] tsc 全包 0 错（**当前 server 有 2 个 TS6310 错误，是阻塞**）
- [ ] build 全包成功（**当前 server build 失败，是阻塞**）
- [ ] 跑最小手测套件：
  - `beehive init` → `beehive create` → `beehive publish` → `beehive install` → `beehive upgrade` → `beehive push`
  - UI：projects 列表 → install prepare/apply → drift 显式处理
  - Copilot：chat 启动 → 工具调用 → ActionCard 渲染 → 确认 → 执行

---

## 5. 文档验收

发版前：

- [ ] [../architecture/03-current-state.md](../architecture/03-current-state.md) §3 baseline 数字更新
- [ ] [../architecture/04-api-surface.md](../architecture/04-api-surface.md) 反映新增/废弃 API
- [ ] [../design/01-features.md](../design/01-features.md) §1 已实现功能更新
- [ ] [../design/03-roadmap.md](../design/03-roadmap.md) 进度更新
- [ ] CHANGELOG 写明 breaking change / 新功能 / 修复

---

## 6. 验收签字

| 角色 | 责任 |
|---|---|
| 开发 | 单元测试 + 集成测试 + 自测通过 |
| 架构师 | 性能 + 兼容性 + 架构不变式 |
| 产品 | 功能完整性 + 用户场景 |
| 安全 | 显式确认 + 脱敏 + 路径不外泄 |
| 发布 | 文档 + CHANGELOG + baseline 更新 |

详细任务卡片模板见 [../tasks/templates/task-template.md](../tasks/templates/task-template.md)。
