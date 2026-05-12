# `@beehive/skills` 配置规范

## 0. 实现状态（截至 2026-05-12）

- ✅ 已实现：默认值（非敏感）/ 用户级 / 项目级 / 环境变量 / CLI 参数的合并；基础必填校验（`registry.default`、`workspace.dir`、`requireScopeRegistry` 约束）。
- 🟡 部分实现：`config list` 仅输出合并结果（YAML），尚未按 key 输出 `value + source + raw`。
- 🟡 部分实现：`doctor` 目前仅做配置校验与 `workspace.dir` 可写检查，尚未覆盖 `.npmrc` 读取与 registry 对照。

## 1. 设计目标

- 配置对用户清晰：任何时候用户都能知道“从哪拉包、装到哪、遇到冲突怎么处理”。
- 支持多层覆盖：项目级、用户级、环境变量、CLI 参数。
- 安全默认：敏感信息不提供默认值；缺失明确报错。
- 与 npm 生态兼容：不要求完整实现 `.npmrc`，但能读取并提示关键 registry 信息。

## 2. 配置层级与优先级

从低到高（高覆盖低）：

1. 内置默认值（仅非敏感项）
2. 用户级：`%USERPROFILE%\\.beehive-skill-config.yaml`
3. 项目级：`<project>\\beehive-skill-config.yaml`
4. 环境变量：`BEEHIVESKILLS_*`
5. CLI 参数

要求：
- `beehive-skill config list` 必须展示每个配置项的：最终值、来源层级、原始值。

## 3. 配置文件格式

- 文件名：`beehive-skill-config.yaml`
- 格式：YAML
- 编码：UTF-8

CLI 必须提供：
- `beehive-skill config validate`：schema 校验、路径存在性与必要项检查。

## 4. 配置项（MVP）

### 4.0 配置示例（MVP）

`beehive-skill-config.yaml` 示例：

```yaml
registry:
  default: "http://localhost:4873"
  scopes:
    "@beehive": "http://localhost:4873"
  allowPublicFallback: false

targets:
  default: "trae"
  trae:
    skillsDir: ".trae/skills"

workspace:
  dir: "E:\\\\dev\\\\skills-workspace"

install:
  strategy:
    onExisting: "prompt"
    onDrift: "prompt"
  actions:
    allowed:
      allowBackup: true
      allowDiscard: true
      allowPush: true

security:
  verifyIntegrity: true
  requireScopeRegistry: true
```

### 4.0.1 典型发布形态：CLI 公网 + skills 私有

说明：
- CLI（`@beehive/skills`）发布到公网 npm，仅包含管理能力与模板，不包含私有 skills 内容。
- skills（例如 `@beehive/skill-foo`）仍可发布到私有 registry（verdaccio）。

配置建议：
- `registry.default` 指向私有 registry（或保持与 scope 一致）。
- `registry.scopes["@beehive"]` 必配且指向私有 registry。
- `registry.allowPublicFallback=false`，避免回退公网。

### 4.1 Registry

- `registry.default: string`
  - 默认 registry URL（例如 verdaccio）
- `registry.scopes: Record<string, string>`
  - scope 到 registry 的映射（YAML 中为对象映射），例如：
    - `scopes: { "@beehive": "http://localhost:4873" }`
- `registry.allowPublicFallback: boolean`
  - 是否允许回退到公网 registry（默认 `false`）

### 4.2 Targets

- `targets.default: "trae" | "cursor"`
- `targets.trae.skillsDir: string`
  - 默认：`.trae/skills`

### 4.3 Workspace

- `workspace.dir: string`
  - 必填（例如 `E:\\...\\skills-workspace`）

### 4.4 安装/升级策略

- `install.strategy.onExisting: "noop" | "overwrite-managed" | "prompt"`
  - 目录已存在但无 drift 时如何处理
- `install.strategy.onDrift: "prompt" | "fail"`
  - 检测到 drift 时如何处理（项目不分叉口径下推荐 `prompt`）
- `install.actions.allowed: { allowBackup: boolean; allowDiscard: boolean; allowPush: boolean }`
  - 控制确认流程可选项

### 4.4.1 安装源（多 source）

用途：同一套 CLI 支持从不同来源获取 skills（本地开发/自用、团队私有 registry、未来扩展固定目录等）。

- `install.source.default: "registry" | "workspace" | "dir"`
  - 默认：`registry`
- `install.source.dir: string`
  - 当 `install.source.default=dir` 时必填，表示本地 skills 根目录

必填关系（校验规则）：
- source=`registry`：必须提供 `registry.default`，且当 `security.requireScopeRegistry=true` 时必须提供 `registry.scopes["@beehive"]`
- source=`workspace`：必须提供 `workspace.dir`
- source=`dir`：必须提供 `install.source.dir`

### 4.5 安全

- `security.verifyIntegrity: boolean`（默认 `true`）
- `security.requireScopeRegistry: boolean`（默认 `true`）
  - 若安装 `@beehive/*` 且未配置 `registry.scopes["@beehive"]`，则拒绝并提示

## 5. 环境变量映射（MVP）

- `BEEHIVESKILLS_REGISTRY_DEFAULT`
- `BEEHIVESKILLS_REGISTRY_SCOPES__BEEHIVE`（示例：将 `@beehive` 规范化为 `BEEHIVE`）
- `BEEHIVESKILLS_REGISTRY_ALLOW_PUBLIC_FALLBACK`
- `BEEHIVESKILLS_TARGET`
- `BEEHIVESKILLS_TRAE_SKILLS_DIR`
- `BEEHIVESKILLS_WORKSPACE_DIR`
- `BEEHIVESKILLS_INSTALL_SOURCE`
- `BEEHIVESKILLS_INSTALL_SOURCE_DIR`
- `BEEHIVESKILLS_SECURITY_REQUIRE_SCOPE_REGISTRY`

说明：环境变量的 key 规范在实现时需固定，并在 `config list` 中展示来源。

## 6. CLI 参数（MVP）

- `--registry <url>`
- `--target <trae|cursor>`
- `--skills-dir <path>`（允许覆盖 target 默认路径）
- `--workspace-dir <path>`
- `--source <registry|workspace|dir>`
- `--source-dir <path>`
- `--yes`（跳过部分确认，仅对低风险场景有效；drift 场景仍需明确策略）

## 7. `.npmrc` 兼容与提示

### 7.1 读取与展示

`doctor` 至少展示：
- npm 默认 registry（当前环境）
- `@beehive` scope registry（若存在）
- `@beehive/skills` 生效的 registry 配置（来自 `beehive-skill-config.yaml`/env/cli）

### 7.2 约束

- 不依赖 `.npmrc` 也必须可工作（即 `beehive-skill-config.yaml` 是权威配置）。

## 8. `config` 命令输出规范

### 8.1 `beehive-skill config list`

每项输出：
- `key`
- `value`（最终生效）
- `source`（default | user | project | env | cli）

敏感项输出必须脱敏。

### 8.2 `beehive-skill config get <key>`

- 输出最终值与来源。

### 8.3 `beehive-skill config validate`

- 发现错误时：
  - 指出文件位置（用户级/项目级）
  - 指出字段与错误原因
  - 给出修复建议
