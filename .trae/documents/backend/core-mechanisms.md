# Core 核心机制详解

> `packages/core` 是项目唯一事实来源。
> 关键不变式见 [../architecture/05-key-mechanisms.md](../architecture/05-key-mechanisms.md)。
> 当前状态见 [current-state.md](./current-state.md)。

---

## 1. Core 的边界

### 1.1 职责

- 业务逻辑
- Drift 判定
- 文件操作（创建 / 删除 / 复制 / 移动）
- Hash 计算
- Skill schema 校验
- 配置加载
- Manifest 解析

### 1.2 禁止

- 依赖 React / antd / HTTP 框架
- 直接读 `process.env`（应走 `config/env.ts`）
- 引入网络依赖（fs / path / os 允许）

---

## 2. 目录结构

```
packages/core/src/
├── index.ts                          # 公共导出
├── types.ts                          # 核心类型
├── skills/
│   ├── decl.ts                       # beehive-skill.json 解析
│   ├── spec.ts                       # schema 校验
│   ├── meta.ts                       # 元数据读写
│   ├── scan.ts                       # skill 目录扫描
│   ├── layout.ts                     # skill 目录布局
│   ├── drift.ts                      # drift 检测
│   ├── hash.ts                       # 内容 hash
│   ├── version.ts                    # 版本管理
│   └── baseline.ts                   # 基准对比
├── sources/
│   ├── workspace.ts                  # workspace 源
│   ├── dir.ts                        # 本地目录源
│   ├── artifact.ts                   # tarball 源
│   ├── pack.ts                       # 打包
│   └── pack-files.ts                 # 打包文件
├── installer/
│   ├── extract.ts                    # artifact 解压
│   ├── install-files.ts              # 文件安装
│   └── uninstall.ts                  # 卸载
├── workspace/
│   ├── push.ts                       # project → workspace
│   ├── sync.ts                       # 状态同步
│   ├── storage.ts                    # artifact 存储
│   └── template.ts                   # skill 模板
├── manifest/
│   ├── project.ts                    # project manifest
│   └── state.ts                      # project state
├── config/
│   ├── service.ts                    # 配置读写
│   ├── yaml.ts                       # YAML 解析
│   ├── constants.ts                  # 常量
│   ├── defaults.ts                   # 默认值
│   └── env.ts                        # 环境变量
├── services/
│   └── doctor.ts                     # 环境诊断
├── utils/                            # 工具
└── test-utils/
    └── temp.ts                       # 测试用临时目录
```

---

## 3. 关键流程

### 3.1 install 流程

```
1. installer/install-files.ts:install(params)
   ↓
2. 解析 source（workspace / dir / artifact）
   ↓
3. 解析 items（skill id + version）
   ↓
4. 对每个 item：
   a. 检测目标 .trae/skills/<id>/ 是否存在
   b. 已存在 → 检测 drift（如有：返回 conflict）
   c. 解析源：打包 / 拷贝
   d. 写入 .trae/skills/<id>/
   e. 写入 beehive-skill.meta.json（含基线 hash）
   ↓
5. updateProjectStateFromDisk() 更新 beehive-manifest.state
   ↓
6. 返回 ApplyResponse
```

### 3.2 upgrade 流程

```
1. installer/install-files.ts:upgrade(params)
   ↓
2. 解析 source + items
   ↓
3. 对每个 item：
   a. 检测目标存在
   b. 检测 drift（**必须**先解决）
   c. 解析新源
   d. 应用新版本
   e. 更新 beehive-skill.meta.json
   ↓
4. updateProjectStateFromDisk()
   ↓
5. 返回 ApplyResponse
```

### 3.3 push 流程

```
1. workspace/push.ts:push(params)
   ↓
2. 读取 .trae/skills/<id>/ 内容
   ↓
3. 对比 workspace packages/<id>/ 现状
   ↓
4. 备份 workspace（packages/<id>/.push.bak）
   ↓
5. 覆盖 workspace 内容
   ↓
6. 更新 workspace state
   ↓
7. 失败时回滚
   ↓
8. 返回 PushResponse
```

### 3.4 publish 流程

```
1. workspace/storage.ts:publish(params)
   ↓
2. 读取 packages/<id>/ 内容
   ↓
3. 计算 sha256
   ↓
4. 解析 version（来自 beehive-skill.json）
   ↓
5. 打包为 tgz（sources/pack.ts + pack-files.ts）
   ↓
6. 写入 storage/<id>/<id>@<version>.tgz
   ↓
7. 返回 WorkspacePublishResponse
```

### 3.5 uninstall 流程

```
1. installer/uninstall.ts:uninstall(params)
   ↓
2. 对每个 skillId：
   a. 检测 .trae/skills/<id>/ 存在
   b. 删除目录
   c. （可选）从 manifest 移除
   ↓
3. updateProjectStateFromDisk()
   ↓
4. 返回结果
```

### 3.6 drift 检测

```
1. skills/drift.ts:detect(params)
   ↓
2. 读取当前 .trae/skills/<id>/ 内容
   ↓
3. 读取 beehive-skill.meta.json 基线 hash
   ↓
4. 计算当前 hash
   ↓
5. 对比：
   - added: 当前有 / meta 没有
   - modified: 当前有 / hash 不同
   - deleted: 当前没有 / meta 有
   ↓
6. 返回 DriftSummary
```

### 3.7 workspace sync 状态检测

```
1. workspace/sync.ts:resolveWorkspaceSyncInfo(params)
   ↓
2. 读取 project 端 meta.baseline.contentHash
   ↓
3. 读取 workspace 侧 decl.contentHash
   ↓
4. 对比：
   - synced：两者 contentHash 相等
   - project_modified：project 有 drift 且 hash 不等
   - workspace_changed：project 无 drift 但 hash 不等
   - unknown：缺 workspace 或缺 hash
   ↓
5. 返回 WorkspaceSyncInfo
```

> **规划中（路线图 G1）**：增加 `workspace_deleted` 状态——workspace 目录存在但该 skill 的 decl 不存在，区别于 `unknown`（workspace 不可达）。详见 [../design/03-roadmap.md §G](../design/03-roadmap.md)。

---

## 4. Hash 机制

### 4.1 内容 hash

```typescript
// skills/hash.ts
async function contentHash(dir: string): Promise<string> {
  // 遍历所有文件
  // 排序后拼接
  // SHA256
}
```

### 4.2 artifact hash

```typescript
// sources/pack.ts
async function packToTgz(dir: string): Promise<Buffer> {
  // tgz 打包
}
async function sha256(buffer: Buffer): Promise<string> {
  // SHA256
}
```

### 4.3 snapshot hash

```typescript
// services/doctor.ts 或 server snapshot
async function snapshotHash(items: SnapshotItem[]): Promise<string> {
  // mapWithConcurrencyLimit(items, 8, computeHash)
}
```

---

## 5. Source 类型

| Source | 实现位置 | 描述 |
|---|---|---|
| `workspace` | `sources/workspace.ts` | workspace 真源（packages/） |
| `dir` | `sources/dir.ts` | 外部本地目录 |
| `artifact` | `sources/artifact.ts` | 已发布的 tgz（storage/） |
| `git` | ❌ 计划中（路线图 A2） | Git 远程 |
| `http` | ❌ 计划中（路线图 A1） | HTTP tarball |
| `registry` | ❌ 计划中（路线图 A3） | 注册中心 |

**安全默认**：仅 `workspace` / `dir` / `artifact` 可用。

---

## 6. Schema 校验

### 6.1 `beehive-skill.json` schema

```typescript
// skills/spec.ts
type SkillDecl = {
  id: string;
  name: string;
  version: string;
  description?: string;
  author?: string;
  // ... 详见 skills/decl.ts
};
```

> **规划中（路线图 B4）**：新增可选字段 `internal?: boolean`。`scanInstalledSkills` 默认过滤 `internal: true` 的 skill，`--include-internal` 可查看。详见 [../design/03-roadmap.md §B4](../design/03-roadmap.md)。

### 6.2 校验

- 文件存在 → 解析 YAML / JSON
- 必填字段：id / name / version
- version 格式：semver

---

## 7. Manifest 解析

### 7.1 project manifest（期望态）

```yaml
skills:
  - "skill-foo@1.2.3"           # 字符串 spec
  - id: skill-bar               # 对象 spec
    version: 2.0.0
    source: dir
    packageName: skill-bar
```

**查找**：`manifest/project.ts:findProjectManifest()`
- 从 `cwd` 向上查找 `beehive-manifest.(yaml|yml|json)`（`findUp`）
- 以 manifest 所在目录为 `projectDir`

### 7.2 state（实际态）

```yaml
skills:
  - id: skill-foo
    version: 1.2.3
    target: trae
    installedAt: 2026-07-01T00:00:00.000Z
```

**生成**：`manifest/state.ts:updateProjectStateFromDisk()`
- 扫描 `.trae/skills/` 目录
- 写回 `beehive-manifest.state`

---

## 8. 配置加载

### 8.1 层级

```
defaults → user config → project config → env → CLI
```

### 8.2 实现

- `config/defaults.ts`：内置默认
- `config/yaml.ts`：YAML 解析
- `config/env.ts`：环境变量
- `config/service.ts`：合并多层 + get/set API

---

## 9. 测试

- 测试框架：vitest
- 测试文件：与源文件同目录 `<name>.test.ts`
- 临时文件：`test-utils/temp.ts:createTempDir()`
- 核心覆盖：drift / install / upgrade / push / publish / uninstall

---

## 10. 禁止事项

| 禁止 | 原因 |
|---|---|
| ❌ 跨包导入（import from `../cli` 等） | core 是叶子 |
| ❌ 依赖 HTTP 框架 | core 是 Node-only |
| ❌ 依赖 React / antd | core 不含 UI |
| ❌ 写死配置默认值（含敏感信息） | 安全默认 |
| ❌ 跳过 hash 校验 | drift 判定失效 |

---

## 11. 相关文档

- 关键不变式：[../architecture/05-key-mechanisms.md](../architecture/05-key-mechanisms.md)
- 数据流：[../architecture/02-data-flow.md](../architecture/02-data-flow.md)
- 当前状态：[current-state.md](./current-state.md)
- 详细 README（兼容旧版）：[../../packages/core/README.md](../../packages/core/README.md)
