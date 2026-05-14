# @beehive-insight/skills-core

beehive-skill-manager 的核心逻辑库（纯 Node.js/TypeScript，ESM）。

该包被 CLI（`packages/cli`）依赖，用于提供可复用的“技能（skill）”管理能力：配置加载、workspace 结构约定、技能打包/解包、安装/卸载、安装态（meta/baseline）生成与漂移（drift）检测、项目 manifest/state 读写等。

- Node.js：`>=18`
- 包名：`@beehive-insight/skills-core`
- 入口：`src/index.ts`（统一 re-export）

## 使用方式

此包当前为 monorepo 内部依赖（`private: true`），推荐通过 workspace 引用：

```json
{
  "dependencies": {
    "@beehive-insight/skills-core": "workspace:*"
  }
}
```

## 快速开始

下面示例演示一个“从 workspace 产物安装 skill”到项目目录的最小流程（省略交互与策略处理）：

```ts
import path from "node:path";

import {
  ConfigService,
  extractTarballToTempDir,
  getWorkspaceTarball,
  installFilesFromExtractedDir,
  updateProjectStateFromDisk
} from "@beehive-insight/skills-core";

const projectDir = process.cwd();
const target = "trae";

const configService = new ConfigService();
const { config } = await configService.loadEffectiveConfig({
  cwd: projectDir,
  cliOverrides: configService.buildCliOverridesFromOptions({
    workspaceDir: "E:/beehive/skills-workspace"
  })
});

const { tarball, artifact } = await getWorkspaceTarball({
  workspaceDir: String(config.workspace?.dir),
  skillId: "skill-foo",
  version: "1.2.3"
});

const tempDir = path.join(projectDir, ".tmp");
const extractedDir = await extractTarballToTempDir({ tarball, tempDir });

await installFilesFromExtractedDir({
  extractedDir,
  projectDir,
  target,
  config,
  skillId: "skill-foo",
  version: "1.2.3",
  source: "workspace",
  artifact
});

await updateProjectStateFromDisk({ projectDir, target, config });
```

## 模块概览

### Config（配置）

配置合并优先级：默认值 → 用户配置 → 项目配置 → 环境变量 → CLI 覆盖。

- `ConfigService`
  - `loadEffectiveConfig()`：读取并合并默认/用户/项目/env/cli 得到最终配置
  - `loadEffectiveConfigWithEntries()`：同时输出每个 key 的 value/source/raw（敏感字段会被 `***` 掩码）
  - `validateConfig()`：校验必填项（与 `install.source.default` 关联）
- 配置文件名常量
  - `PROJECT_CONFIG_FILE = beehive-skill-config.yaml`
  - `USER_CONFIG_FILE = ~/.beehive-skill-config.yaml`
- 环境变量覆盖：见 `loadEnvConfig()`（`BEEHIVESKILLS_*`）

### Installer（安装/卸载）

- 解包
  - `extractTarballToDir()` / `extractTarballToTempDir()`
  - 内置 tar entry 路径清洗与路径穿越防护：`sanitizeTarEntryPath()` + `assertPathInsideDir()`
- 安装
  - `installFilesFromExtractedDir()`：复制文件到目标技能目录，生成 baseline 与 `beehive-skill.meta.json`
- 卸载
  - `uninstallSkillDir()`：默认只删除 managed files + tool files
  - 若存在 unmanaged files 且未 `force`：直接失败并提示用户处理

### Skills（元信息/基线/漂移）

关键文件：

- `beehive-skill.meta.json`：安装态文件（本机生成；用于 drift/uninstall 边界）
- `SKILL.local.md`：漂移哨兵文件（可选；当缺失 baseline 时用于标记 drift）

能力：

- `buildBaselineFromSkillDir()`：生成 baseline（文件 path/sha256/size + contentHash）
- `detectDrift()`：对比 baseline 检测 added/modified/deleted
- `scanInstalledSkills()`：扫描 `<skillsRootDir>/<skillId>/beehive-skill.meta.json`
- `parseSkillSpec()`：解析 `skill-foo@1.2.3` / `@scope/skill-foo@1.2.3`
- layout helpers
  - `getSkillsRootDir()` / `getSkillDir()`：根据 target + config 决定 skills 目录
  - `classifySkillFiles()`：按 managed/tool/unmanaged 分组（用于 uninstall 等）

### Sources（skill 来源）

用于把“skill 真源”统一转成 tarball（Buffer）供 installer 使用：

- workspace 源（版本化产物）
  - `getWorkspaceTarball()`：读取 `<workspace>/storage/<skillId>/<skillId>@<version>.tgz`
- dir 源（本地目录临时打包）
  - `getDirTarball()`：将 `<rootDir>/<skillId>/` 临时打成 tgz 返回
  - `readDirSkillVersion()`：从 `<skillDir>/beehive-skill.json` 读取 version（并校验 id）
- artifact 源（直接读取文件）
  - `readArtifactTarball()`：读取 `.tgz/.tar` 并推断 format
- pack
  - `packDirToTgzFile()`：把目录打包为 tgz（tar prefix 固定为 `package/`，与解包逻辑配套）

### Manifest / State（项目期望态与实际态）

- `findProjectManifest()`：向上查找 `beehive-manifest.(yaml|yml|json)`，并返回 `projectDir`
- `readProjectManifestSkills()`：读取 manifest 中的 `skills` 列表（字符串或对象 spec）
- state（工具生成快照）
  - `readProjectState()` / `writeProjectState()`
  - `updateProjectStateFromDisk()`：扫描安装目录并写回 `beehive-manifest.state.(yaml|yml|json)`

### Workspace（workspace 模板与回推）

- `WorkspaceTemplateService.ensureWorkspaceTemplate()`：生成/补齐最小 workspace 结构（`packages/` + `storage/` 等）
- `pushManagedFilesToWorkspace()`：将项目内 skill 的 managed files 回推至 workspace packages 真源目录
- storage helpers：`getWorkspacePackagesDir()` / `getWorkspaceStorageArtifactPath()` 等

### Doctor（自检）

- `doctorConfig()`：检查关键配置与路径可用性（例如 workspace 是否可写；dir/artifact 源路径是否存在）

## 设计约束（行为语义）

- Windows 路径：对外暴露的路径参数一般接受 Windows/Unix 分隔符，内部会按需标准化（例如 `normalizeWindowsPath()`）。
- 安全解包：tarball 解压前会做路径清洗与目录边界校验，防止写出目标目录。
- Drift 不做静默处理：`detectDrift()` 只负责给出事实（diff/原因），策略（fail/prompt/overwrite/push/discard）应由上层（CLI/服务端）决定。
- 卸载边界：uninstall 默认不触碰 unmanaged files；`force` 仅用于“允许继续删除 managed/tool”，并不会删除 unmanaged。
