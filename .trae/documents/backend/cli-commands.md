# CLI 命令详细规范

> 详细命令清单、参数、行为、示例。
> 速查表见 [../architecture/04-api-surface.md §1](../architecture/04-api-surface.md)。
> 已落地状态见 [current-state.md](./current-state.md)。

---

## 1. 全局约定

### 1.1 命令格式

```
beehive <command> [args] [options]
```

### 1.2 全局选项

| 选项 | 说明 |
|---|---|
| `--workspace <dir>` | 覆盖 workspace 目录 |
| `--project <dir>` | 覆盖 project 目录 |
| `--json` | 输出 JSON（机器可读） |
| `--yes` / `-y` | 跳过确认 |
| `--help` / `-h` | 帮助 |
| `--version` / `-V` | 版本 |

### 1.3 退出码

| 码 | 含义 |
|---|---|
| 0 | 成功 |
| 1 | 业务错误（如 drift 冲突未解决） |
| 2 | 参数错误 |
| 3 | 系统错误（如文件系统失败） |

### 1.4 输出格式

- 默认：人类可读（带颜色如有 TTY）
- `--json`：JSON（机器可读，CI/CD 友好）

---

## 2. 命令详解

### 2.1 `init`

初始化 workspace。

```bash
beehive init
beehive init --dir <path>
```

**行为**：
- 创建 `<workspace>/packages/` 和 `<workspace>/storage/`
- 写入初始配置到 `<workspace>/.beehive-insight/config.yaml`
- 如果已初始化，提示"已存在"并退出

**返回**：成功消息 / 已存在警告

### 2.2 `create <id>`

在 workspace 真源中创建新 skill。

```bash
beehive create my-skill
beehive create my-skill --from-template basic
```

**行为**：
- 在 `<workspace>/packages/<id>/` 创建目录
- 写入 `beehive-skill.json` 模板
- 写入 `SKILL.md` 占位
- 写入 `references/` `assets/` 等空目录

**模板**：`--from-template <name>`，默认 `basic`

### 2.3 `publish <id>`

把 skill 打包为 artifact。

```bash
beehive publish my-skill
```

**行为**：
- 读取 `<workspace>/packages/<id>/` 内容
- 计算 sha256 + version（来自 `beehive-skill.json`）
- 打包为 `storage/<id>/<id>@<version>.tgz`
- 如果版本未变，返回 `status: 'unchanged'`

**返回**：

```json
{
  "skillId": "my-skill",
  "version": "1.0.0",
  "artifactPath": "<workspace>/storage/my-skill/my-skill@1.0.0.tgz",
  "sha256": "abc123...",
  "size": 12345,
  "status": "created"
}
```

### 2.4 `install [skill...]`

从 source 装到 project。

```bash
# 1. 显式指定
beehive install my-skill
beehive install my-skill@1.0.0
beehive install my-skill --from <dir>

# 2. 无参数 → 读 beehive-manifest.yaml
beehive install
```

**行为**：
- **有参数**：直接 install 指定 skill
- **无参数**：从 `cwd` 向上查找 `beehive-manifest.(yaml|yml|json)`（`findUp`），以 manifest 所在目录为 `projectDir`，读取 `skills` 列表
- drift 显式处理（push / discard / abort / backup）

**Source 解析**：
- 默认 `workspace`
- `--from <dir>`：使用 `dir` source
- 未来：`git` / `http` / `registry`（需显式配置）

### 2.5 `upgrade [skill...]`

升级已安装 skill。

```bash
beehive upgrade my-skill
beehive upgrade my-skill --to 1.1.0
beehive upgrade        # 读 manifest
```

**行为**：
- **有参数**：升级指定 skill
- **无参数**：从 manifest 读取，升级所有声明的 skill
- drift 显式处理

### 2.6 `uninstall <id...>`

卸载 skill。

```bash
beehive uninstall my-skill
beehive uninstall my-skill other-skill
beehive uninstall my-skill --force
```

**行为**：
- 删除 `.trae/skills/<id>/`
- 更新 `beehive-manifest.state`
- `--force` 跳过 drift 检查

### 2.7 `list`

列出 project 已安装 skill。

```bash
beehive list
beehive list --project <dir>
```

**输出**（人类可读）：

```
my-skill@1.0.0  (drift: ✗, workspace: ✓)
other-skill@2.0.0  (drift: ✓, workspace: ✓)
```

**输出（--json）**：

```json
{
  "skills": [
    { "id": "my-skill", "version": "1.0.0", "drift": true, ... }
  ]
}
```

### 2.8 `status`

查看 project 状态（含 drift）。

```bash
beehive status
beehive status --project <dir>
```

**输出**：
- manifest 状态
- 每个 skill 的 `drift` / `workspaceSyncStatus`
- 错误信息（如有）

### 2.9 `diff <id>`

查看 drift 详情。

```bash
beehive diff my-skill
```

**输出**：
- `added`: 新增的文件
- `modified`: 修改的文件
- `deleted`: 删除的文件

### 2.10 `push <id>`

把 project 端修改推回 workspace。

```bash
beehive push my-skill
```

**行为**：
- 备份 workspace 真源（`packages/<id>/.push.bak`）
- 覆盖 workspace 内容
- 更新 workspace state
- 失败时自动回滚

### 2.11 `config [get|set] [key] [value]`

查看 / 修改配置。

```bash
beehive config get workspace.dir
beehive config set workspace.dir /path/to/workspace
beehive config list
```

**安全约束**：
- 🚫 **不能 set apiKey**（必须经 `PUT /api/ai/config` 或环境变量）

### 2.12 `doctor`

诊断环境与状态。

```bash
beehive doctor
```

**输出**（示例）：

```
✓ Workspace directory: /Users/xxx/.beehive-insight/workspace
✓ Packages directory exists
✓ Storage directory exists
✓ All projects have valid manifests
✗ Project A: 2 skills with drift
✓ AI configuration: source = env
```

---

## 3. 测试

- 测试框架：vitest
- 测试文件：与命令同目录 `<name>.test.ts`
- 覆盖：参数解析、错误路径、drift 显式处理

---

## 4. 相关文档

- 速查表：[../architecture/04-api-surface.md §1](../architecture/04-api-surface.md)
- 关键机制：[../architecture/05-key-mechanisms.md](../architecture/05-key-mechanisms.md)
- 详细 README（兼容旧版）：[../../packages/cli/README.md](../../packages/cli/README.md)
- 当前状态：[current-state.md](./current-state.md)
