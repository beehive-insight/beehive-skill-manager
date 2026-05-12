# beehive-skill CLI

用于管理 beehive skills 配置与 workspace 模板的命令行工具。

- 可执行文件：`beehive-skill`
- Node.js：`>=18`

## 使用方式

如果你在本仓库根目录开发：

```bash
pnpm dev
pnpm beehive-skill -- init
pnpm beehive-skill -- config list
pnpm beehive-skill -- doctor
```

构建后也可以直接运行：

```bash
node packages/cli/dist/index.js --help
```

## 命令

### `beehive-skill init`

初始化项目配置文件，并在 `workspace.dir` 下生成/更新 workspace 模板。

- `--yes`：跳过交互；若缺失必填项会直接报错
- `--force`：覆盖写入 workspace 模板文件
- 通用参数：见「通用参数」

执行后会写入当前工作目录下的 `beehive-skill-config.yaml`。

### `beehive-skill config list`

输出当前目录下的“最终生效配置”（含默认值、用户/项目配置、环境变量、命令行覆盖的合并结果）。

### `beehive-skill config validate`

校验配置完整性。通过输出 `OK`，失败会输出错误原因并以非 0 退出码退出。

### `beehive-skill doctor`

基础自检：

- 先校验配置
- 检查 `workspace.dir` 是否存在且可写（会创建并删除一个临时文件）

## 配置

### 配置文件位置

- 项目配置（当前工作目录）：`beehive-skill-config.yaml`
- 用户配置（用户目录）：`~/.beehive-skill-config.yaml`

### 配置优先级

从低到高：

1. 内置默认值
2. 用户配置
3. 项目配置
4. 环境变量
5. 命令行参数

### 关键字段

- `registry.default`：默认 registry 地址（必填）
- `registry.scopes["@beehive"]`：当 `security.requireScopeRegistry=true` 时必填
- `workspace.dir`：用于保存 skills workspace 的目录（必填）
- `targets.default`：默认目标（例如 `trae`）
- `targets.trae.skillsDir` / `targets.cursor.skillsDir`：不同目标的 skills 目录
- `security.verifyIntegrity`：完整性校验开关（默认 `true`）
- `security.requireScopeRegistry`：是否强制配置 scope registry（默认 `true`）
- `registry.allowPublicFallback`：是否允许回退到公共 registry（默认 `false`）
- `install.source.default`：skills 来源（`registry|workspace|dir`，默认 `registry`）
- `install.source.dir`：当来源为 `dir` 时的本地根目录

示例：

```yaml
registry:
  default: http://localhost:4873
  scopes:
    "@beehive": http://localhost:4873
  allowPublicFallback: false

workspace:
  dir: E:/beehive/skills-workspace

targets:
  default: trae
  trae:
    skillsDir: .trae/skills

security:
  verifyIntegrity: true
  requireScopeRegistry: true
```

## 环境变量

以下环境变量会覆盖配置文件中的对应字段：

- `BEEHIVESKILLS_REGISTRY_DEFAULT`
- `BEEHIVESKILLS_TARGET`
- `BEEHIVESKILLS_TRAE_SKILLS_DIR`
- `BEEHIVESKILLS_WORKSPACE_DIR`
- `BEEHIVESKILLS_INSTALL_SOURCE`
- `BEEHIVESKILLS_INSTALL_SOURCE_DIR`
- `BEEHIVESKILLS_REGISTRY_ALLOW_PUBLIC_FALLBACK`（可解析 `1/0`, `true/false`, `yes/no`, `on/off`）
- `BEEHIVESKILLS_SECURITY_REQUIRE_SCOPE_REGISTRY`（同上）

另外支持按 scope 批量配置 registry：

- `BEEHIVESKILLS_REGISTRY_SCOPES__BEEHIVE=http://localhost:4873` 会映射为 `registry.scopes["@beehive"]`

## 通用参数

以下参数可用于多个命令，用于临时覆盖配置：

- `--registry <url>` → `registry.default`
- `--workspace-dir <path>` → `workspace.dir`
- `--target <trae|cursor>` → `targets.default`
- `--skills-dir <path>` → `targets.<target>.skillsDir`（`target` 未指定时默认 `trae`）
- `--source <registry|workspace|dir>` → `install.source.default`
- `--source-dir <path>` → `install.source.dir`

## Workspace 模板

`init` 会确保 `workspace.dir` 目录下存在可用的 workspace 模板（见 `templates/workspace/`），默认结构：

- `pnpm-workspace.yaml`
- `packages/<skill-package>/...`

约定：每个 skill 对应一个 npm package，例如 `@beehive/skill-foo` 对应 `packages/skill-foo/`。
