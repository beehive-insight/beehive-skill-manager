# beehive-skill CLI

用于管理 beehive skills 配置与 workspace 模板的命令行工具。

- 可执行文件：`beehive-skill`
- Node.js：`>=18`

## 使用方式

### 在本仓库开发

```bash
pnpm dev                          # dev 模式监听 CLI 代码变更
pnpm beehive-skill -- init
pnpm beehive-skill -- config list
pnpm beehive-skill -- doctor
```

### 安装后使用

```bash
# 全局安装后
beehive-skill --help

# 或直接使用构建产物
node packages/cli/dist/index.js --help
```

## 快速开始

```bash
# 1. 初始化配置（推荐使用 --user 写入全局配置）
beehive-skill init --user

# 2. 创建一个新 skill
beehive-skill create my-skill

# 3. 发布到 workspace storage
beehive-skill publish my-skill

# 4. 在项目内安装
cd my-project
beehive-skill install my-skill

# 5. 查看已安装的 skills
beehive-skill list
```

## 前置概念

### 项目目录与文件语义（target=trae）

安装后项目内文件分为三类：

- **managed files**：从 skill artifact 解压落地的受管文件。范围由 `beehive-skill.json` 中的 `files` 白名单（若有）+ 强制包含文件（`beehive-skill.json`, `SKILL.md`）共同决定。
- **tool files**：安装/管理器生成的安装态文件（`beehive-skill.meta.json`、`SKILL.local.md`）。
- **unmanaged files**：除 managed 与 tool 之外的文件。

项目内结构示例：

```text
<project>/
├── .trae/skills/<skillId>/
│   ├── SKILL.md                        # managed：skill 内容文件
│   ├── beehive-skill.json              # managed：声明文件（随发布包分发）
│   ├── beehive-skill.meta.json         # tool：安装态文件（本机生成）
│   └── SKILL.local.md                  # tool：drift 哨兵文件（可选）
├── beehive-manifest.yaml               # 期望态（见下方说明）
└── beehive-manifest.state.yaml         # 实际态（见下方说明）
```

### 关键元信息文件

#### 1. Skill 声明文件 `beehive-skill.json`

随 skill 内容分发，表达声明信息：

- `id`: Skill 唯一标识。
- `version`: 发布版本号（lockedstep 统一版本）。
- `files`: 发布文件白名单（相对路径数组）。若缺省则打包整个目录。
- `updatedAt`: 最近一次同步到 Workspace 的时间。
- `contentHash`: 受管内容的哈希值，用于判断 Project/Workspace/Artifact 是否同步。

#### 2. 安装态文件 `beehive-skill.meta.json`

记录本机安装状态，用于 drift 判定和卸载边界：

- `installedAt`: 安装时间。
- `source`: 安装来源（`workspace|dir|artifact`）。
- `baseline`: 基线信息（文件列表、sha256、contentHash），用于 drift 判定。

### 项目 manifest 与 state

- `beehive-manifest.(yaml|yml|json)`：期望态，项目声明要用哪些 skills；CLI 支持向上查找并以 manifest 所在目录作为 projectDir。
- `beehive-manifest.state.(yaml|yml|json)`：实际态，工具生成的安装快照；`install/upgrade/uninstall` 完成后自动更新。

## 命令

> 每个命令可通过 `beehive-skill <command> --help` 查看完整参数说明。

### `beehive-skill init`

初始化项目配置文件，并在 `workspace.dir` 下生成/更新 workspace 模板。

- `--yes`：跳过交互；若缺失必填项会直接报错。
- `--force`：覆盖写入 workspace 模板文件。
- `--user`：**（推荐）** 写入用户级配置 `~/.beehive-skill-config.yaml`。若不指定则默认写入当前目录的项目配置。

### `beehive-skill create`

创建一个新的 skill 目录。

- 默认创建到：`<workspace.dir>/packages/<skillId>/`。
- `--version <X.Y.Z>`：写入 `beehive-skill.json` 的版本号。

### `beehive-skill publish`

从 workspace 的开发态目录生成版本化发布产物到 `workspace/storage/`。

- **内容白名单**：根据 `beehive-skill.json` 的 `files` 字段进行打包。
- **状态更新**：打包前会自动计算 `contentHash` 并更新 `beehive-skill.json`。
- **版本不可变**：同版本已存在但内容不一致会失败。

### `beehive-skill config list`

输出当前目录下的“最终生效配置”及其来源（默认值、用户/项目配置、环境变量、命令行覆盖）。

### `beehive-skill doctor`

基础自检：校验配置完整性，检查 `workspace.dir` 可写性，以及安装源路径的可用性。

### `beehive-skill install`（无参数时从 manifest 读取）

安装 skills 到项目目录。

- **漂移检测**：检测到 drift 时禁止静默覆盖，需通过交互（`push/discard/abort`）处理。
- **状态同步**：成功后自动更新 `beehive-manifest.state`。

### `beehive-skill upgrade`（无参数时从 manifest 读取版本）

升级已安装 skill。drift 场景强制确认，不静默覆盖。

### `beehive-skill list | status | diff`

- `list`：列出已安装 skills（id/version/target/drift）。
- `status`：输出详细结构化状态，包含与 Workspace 的同步状态。
- `diff`：输出文件级差异摘要。

### `beehive-skill push`

把项目内 skill 的受管文件同步回 workspace 真源。

- **白名单同步**：仅同步 `files` 字段定义的 managed files。
- **状态更新**：成功后更新 workspace 侧的 `updatedAt` 和 `contentHash`。

### `beehive-skill uninstall`

安全卸载：仅删除 managed files + tool files。若存在 unmanaged files 则需 `--force`。

## 配置

### 配置优先级（从低到高）

1. 内置默认值
2. 用户配置 `~/.beehive-skill-config.yaml`
3. 项目配置 `./beehive-skill-config.yaml`
4. 环境变量 `BEEHIVESKILLS_*`
5. 命令行参数

### 关键字段

- `workspace.dir`：Workspace 根目录（必填）。
- `install.source.default`：默认来源（`workspace|dir|artifact`）。
- `install.strategy.onDrift`：检测到 drift 时的策略（`prompt|fail`）。
- `install.actions.allowed`：确认流程中允许的操作（`allowBackup|allowDiscard|allowPush`）。

## Workspace 模板

`init --force` 会在 `workspace.dir` 下生成最小 workspace 结构：

- `pnpm-workspace.yaml`
- `packages/`：Skill 开发目录。
- `storage/`：版本化发布产物（tgz）。
