# 配置规范

> 项目的所有配置层（CLI / Server / Core 共用）。
> 详细设计（兼容旧版）见 [../backend/](../../backend/config-spec.md)（待 R5 归档）。

---

## 1. 配置层级（优先级从低到高）

```
1. 内置默认值（packages/core/src/config/defaults.ts）
   ↓
2. 用户级配置文件（~/.beehive-insight/config.yaml）
   ↓
3. 项目级配置（<project>/.beehive-insight/config.yaml）
   ↓
4. 环境变量（BEEHIVE_* 前缀）
   ↓
5. CLI 参数（--xxx）
```

**优先级**：数字越大越优先。

---

## 2. 配置文件格式

仅支持 YAML（未来可扩展 JSON）。

```yaml
# ~/.beehive-insight/config.yaml 示例
workspace:
  dir: ~/.beehive-insight/workspace

targets:
  trae:
    skillsDir: ".trae/skills"

ai:
  source: client  # env | client
  config:
    provider: openai
    baseURL: https://api.openai.com/v1
    modelName: gpt-4
    # apiKey 不写入文件，必须通过 PUT /api/ai/config 或环境变量
```

---

## 3. 关键配置项

| 路径 | 默认 | 说明 |
|---|---|---|
| `workspace.dir` | `~/.beehive-insight/workspace` | workspace 中心仓位置 |
| `targets.trae.skillsDir` | `.trae/skills` | Trae agent 的 skill 安装目录 |
| `targets.cursor.skillsDir` | `.cursor/skills` | Cursor agent 的 skill 安装目录 |
| `ai.source` | `env` | AI 配置来源：env / client |
| `ai.config.provider` | — | openai / openrouter / ollama / deepseek |
| `ai.config.baseURL` | — | API base URL（仅 client 模式） |
| `ai.config.modelName` | — | 模型名（仅 client 模式） |
| `ai.config.apiKey` | — | API key（**不写入文件**，仅 env / PUT） |

详细：[../../packages/core/src/config/defaults.ts](../../packages/core/src/config/defaults.ts)

---

## 4. 环境变量

| 变量 | 含义 |
|---|---|
| `BEEHIVE_WORKSPACE_DIR` | 覆盖 `workspace.dir` |
| `BEEHIVE_CONFIG` | 配置文件路径 |
| `OPENAI_API_KEY` | AI env 模式 apiKey |
| `OPENAI_BASE_URL` | AI env 模式 baseURL |
| `OPENAI_MODEL` | AI env 模式 modelName |
| `PORT` | Server 端口（默认 7711） |
| `LOG_LEVEL` | 日志级别（debug / info / warn / error） |

---

## 5. 安全约束

- 🚫 **API key 不得写入任何配置文件**
- 🚫 **不得在代码中提供敏感信息默认值**
- ✅ 环境变量 + PUT 接口是 apiKey 的唯二来源
- ✅ apiKey 永远不回显原值（仅 `***<last4>`）

---

## 6. 配置加载

```
config/env.ts       # 读取 env
config/yaml.ts      # 解析 YAML
config/service.ts   # 合并多层 + 提供 get/set
config/defaults.ts  # 内置默认
config/constants.ts # 常量
```

详细：[../../packages/core/src/config/](../../packages/core/src/config/)

---

## 7. 相关文档

- 整体架构：[../architecture/00-overview.md](../architecture/00-overview.md)
- 包结构：[../architecture/01-monorepo-layout.md](../architecture/01-monorepo-layout.md)
- 关键机制：[../architecture/05-key-mechanisms.md](../architecture/05-key-mechanisms.md)（含 §4 安全默认）
- 详细规范（兼容旧版）：[../backend/config-spec.md](../../backend/config-spec.md)（待 R5 归档）
