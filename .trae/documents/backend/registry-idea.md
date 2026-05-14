# Registry 分发方案（想法草案，暂不纳入当前实现）

本文档记录 “registry（如 verdaccio/npm registry）作为 skill artifact 分发渠道” 的可选方案，用于后续评估与立项。当前主设计以 **workspace/dir + artifact（tgz/tar）** 为核心，不依赖 registry。

## 目标

- 作为可选的 artifact 获取渠道：让不同机器/团队成员能拉取同一份 `<skillId>@<version>.tgz`。
- 不改变 Core 的业务边界：落地/基线/drift/卸载/推送等规则仍由 Core 统一实现。
- 保持安全默认：不启用公网回退；私有源配置缺失时显式报错。

## 非目标（暂不做）

- 不把 registry 作为“事实源”（truth source）。
- 不把管理端/CLI 的写操作下沉到 registry（例如在线编辑 skill）。
- 不实现复杂冲突合并/三方 merge。

## 与现有架构的关系

建议将 registry 视为 Source Provider 的一种实现：

- 已有：`workspace` / `dir` / `artifactPath`
- 未来可选：`registry`

统一流程保持不变：

1) 获取 artifact（tgz/tar）到临时目录  
2) 安全解包（路径穿越防护 + 目录边界校验）  
3) 落地到 `.trae/skills/<skillId>/`  
4) 写入 `beehive-skill.meta.json`（含 baseline），并同步更新项目 `beehive-manifest.state.*`  
5) drift 规则不变（push / discard / abort）

## 可能的形态

- 分发对象：`<skillId>@<version>.tgz`（文件名以版本号命名，便于沟通与回滚）
- registry 里可以是：
  - npm 包 tarball（沿用 npm 的打包/发布机制），或
  - 自定义 “artifact registry”（HTTP + object storage），但这属于更大范围

## 配置与安全建议（若未来立项）

- `source.registry.enabled`：默认 `false`
- `source.registry.url`：必填（启用时）
- `source.registry.scopes`：可选；若启用 scope 强约束则必填
- `security.allowPublicFallback`：默认 `false`

行为约束：

- 当 `source.registry.enabled=true` 且缺少必要配置：必须显式报错
- 默认不允许访问公网 registry

## 迁移注意事项

- 当前主路径实现已移除 registry 相关代码与配置项，降低维护面。
- 若未来立项引入 registry：建议以独立的 `source=registry` Provider 形式接入，并遵循本文档的安全默认与边界约束。
