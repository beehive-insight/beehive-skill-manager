# `@beehive-insight/skills` 配置规范

## 0. 实现状态（截至 2026-05-21）

- ✅ 已实现：默认值（非敏感）/ 用户级 / 项目级 / 环境变量 / CLI 参数的合并；基础必填校验（按 `install.source.default` 校验 workspace/dir/artifact 必填项）。
- ✅ 已实现：`config list` 逐行输出 `{ key, value, source, raw }`（JSON Lines）。
- ✅ 已实现：`config get <key>` 与 `config paths`（快速定位用户级/项目级配置文件路径）。
- ✅ 已实现：`doctor` 输出 `install.source.default` 并检查 workspace/dir/artifact 相关路径的可用性（已移除 `.npmrc/registry` 检查）。注意：当前 CLI `doctor` 不支持通过 CLI 参数覆盖配置，只读取默认值/用户级/项目级/环境变量。

## 1. 设计目标

- 配置对用户清晰：任何时候用户都能知道“从哪拉包、装到哪、遇到冲突怎么处理”。
- 支持多层覆盖：项目级、用户级、环境变量、CLI 参数。
- 安全默认：敏感信息不提供默认值；缺失明确报错。
- 默认不依赖公网下载源：主路径以本地 `workspace/dir/artifact` 为准。

## 2. 配置层级与优先级

从低到高（高覆盖低）：

1. 内置默认值（仅非敏感项）
2. 用户级：`<home>/.beehive-skill-config.yaml`（Windows 上等价于 `%USERPROFILE%\\.beehive-skill-config.yaml`）
3. 项目级：`<projectDir>/beehive-skill-config.yaml`
4. 环境变量：`BEEHIVESKILLS_*`
5. CLI 参数

说明：
- 若希望“对项目零侵入”：建议仅使用项目 `beehive-manifest` 管理 skills 列表；配置层面使用用户级配置或环境变量即可。

要求：
- `beehive-skill config list` 必须展示每个配置项的：最终值、来源层级、原始值。

## 3. 配置文件格式

- 文件名：`beehive-skill-config.yaml`
- 格式：YAML
- 编码：UTF-8

CLI 必须提供：
- `beehive-skill config validate`：对“最终生效配置”做必填关系校验（仅校验 source=workspace/dir/artifact 的必填字段关系，不做路径存在性检查）。

## 4. 配置项（MVP）

### 4.0 配置示例（MVP）

`beehive-skill-config.yaml` 示例：

```yaml
targets:
  default: "trae"
  trae:
    skillsDir: ".trae/skills"

workspace:
  dir: "E:\\\\dev\\\\skills-workspace"

install:
  source:
    default: "workspace"              # workspace | dir | artifact
    dir: "E:\\\\dev\\\\skills-root"   # 当 default=dir 时必填
    artifactDir: "E:\\\\dev\\\\artifacts" # 当 default=artifact 且未指定 artifact 时使用
    artifact: "E:\\\\dev\\\\skill-foo@1.2.3.tgz" # 当 default=artifact 且只安装一个 skill 时可用
  strategy:
    onExisting: "prompt"
    onDrift: "prompt"
  actions:
    allowed:
      allowBackup: true
      allowDiscard: true
      allowPush: true
```

### 4.1 Targets

- `targets.default: "trae" | "cursor"`
- `targets.trae.skillsDir: string`
  - 默认：`.trae/skills`

### 4.2 Workspace

- `workspace.dir: string`
  - 必填（例如 `E:\\...\\skills-workspace`）

### 4.3 安装/升级策略

- `install.strategy.onExisting: "noop" | "overwrite-managed" | "prompt"`
  - 目录已存在但无 drift 时如何处理
- `install.strategy.onDrift: "prompt" | "fail"`
  - 检测到 drift 时如何处理（项目不分叉口径下推荐 `prompt`）
- `install.actions.allowed: { allowBackup: boolean; allowDiscard: boolean; allowPush: boolean }`
  - 控制确认流程可选项

### 4.3.1 安装源（多 source）

用途：同一套 CLI 支持从不同来源获取 skills（本地开发/自用、固定目录、预制 artifact 等）。

- `install.source.default: "workspace" | "dir" | "artifact"`
  - 默认：`workspace`
- `install.source.dir: string`
  - 当 `install.source.default=dir` 时必填，表示本地 skills 根目录
- `install.source.artifactDir: string`
  - 当 `install.source.default=artifact` 时可用：作为 `<skillId>@<version>.tgz/.tar` 的查找目录
- `install.source.artifact: string`
  - 当 `install.source.default=artifact` 且只安装/升级一个 skill 时可用：直接指定 artifact 文件路径

必填关系（校验规则）：
- source=`workspace`：必须提供 `workspace.dir`
- source=`dir`：必须提供 `install.source.dir`
- source=`artifact`：必须提供 `install.source.artifact` 或 `install.source.artifactDir`
 
## 5. 项目 manifest（beehive-manifest）

项目侧可用 `beehive-manifest.(yaml|yml|json)` 声明需要安装/升级的 skills 列表，避免对本地项目配置产生侵入。

- 查找策略：从当前工作目录开始向上查找，找到第一个即生效
- 当前用途：当 `install/upgrade` 未显式传入 skills 时，使用 manifest 中的 `skills` 作为输入
- 说明：`beehive-manifest` 只管理“要用哪些 skills”；skill 自身的声明文件为 `beehive-skill.json`，项目安装态文件为 `beehive-skill.meta.json`（两者都不属于配置文件范畴）。
 
已实现：
- `beehive-manifest.state.(yaml|yml|json)`：工具生成的安装态快照（不建议手改，也不建议提交）；用于记录 installedAt/source/artifact/baseline 等信息，供后续 UI/快速读取使用。

示例（当前实现支持三种写法）：

```yaml
skills:
  - "skill-foo@1.2.3"
  - id: skill-bar
    version: "2.0.0"
  - spec: "skill-baz@3.0.0"
```

## 6. 环境变量映射（MVP）

- `BEEHIVESKILLS_TARGET`
- `BEEHIVESKILLS_TRAE_SKILLS_DIR`
- `BEEHIVESKILLS_WORKSPACE_DIR`
- `BEEHIVESKILLS_INSTALL_SOURCE`
- `BEEHIVESKILLS_INSTALL_SOURCE_DIR`
- `BEEHIVESKILLS_INSTALL_ARTIFACT_DIR`
- `BEEHIVESKILLS_INSTALL_ARTIFACT`

说明：环境变量的 key 规范在实现时需固定，并在 `config list` 中展示来源。

## 7. CLI 参数（MVP）

- `--target <trae|cursor>`
- `--skills-dir <path>`（允许覆盖 target 默认路径）
- `--workspace-dir <path>`
- `--source <workspace|dir|artifact>`
- `--source-dir <path>`
- `--artifact <path>`
- `--artifact-dir <path>`
- `--yes`（跳过部分确认，仅对低风险场景有效；drift 场景仍需明确策略）

说明：
- 上述参数由 CLI 通用 options 支持于大多数命令（install/upgrade/push/publish/create/init 等）。
- 当前 `doctor` 命令未挂载通用 options，也不会读取 CLI 参数覆盖值。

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

- 当前实现：仅输出必填关系错误（逐行字符串）并返回非 0 退出码；不区分错误来源于用户级/项目级配置文件，也不输出修复建议。

### 8.4 `beehive-skill config paths`

- 输出用户级/项目级配置文件路径与存在性（JSON）。
