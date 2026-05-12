# Review 入口（截至 2026-05-12）

本仓库当前已落地的能力以 CLI 的 `init/config/doctor` 为主，其余（install/upgrade/uninstall/drift 等）尚未实现。

## 文档进度对照

- PRD：`.trae/documents/requirements.md`（已补充“当前实现进度”）
- 配置规范：`.trae/documents/config-spec.md`（已补充“实现状态”）

## 代码入口

- CLI 入口：`packages/cli/src/index.ts`、`packages/cli/src/program.ts`
- 命令实现：`packages/cli/src/commands/init.ts`、`packages/cli/src/commands/config.ts`、`packages/cli/src/commands/doctor.ts`

## 配置实现

- 默认值：`packages/cli/src/config/defaults.ts`
- 合并与校验：`packages/cli/src/config/service.ts`
- 环境变量映射：`packages/cli/src/config/env.ts`
- YAML 读写：`packages/cli/src/config/yaml.ts`

## Workspace 模板

- 模板生成：`packages/cli/src/workspace/template.ts`
- 模板内容：`packages/cli/templates/workspace/`

## 已知缺口（供 review 时确认口径）

- `config list`：当前仅输出合并后的 YAML，未按 key 输出来源（default/user/project/env/cli）与 raw。
- `doctor`：当前未读取 `.npmrc` 并展示 registry/scope registry 对照信息。
- PRD 中的安装/升级/卸载/漂移判定/元信息文件/确认流程：均未开始实现。
