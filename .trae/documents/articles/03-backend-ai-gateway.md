# 03. 后端 AI Gateway 与 ToolRegistry

> Beehive Copilot 系列文章第 3 篇。本文讲**后端的"大脑"**：怎么用 Vercel AI SDK 调 LLM、ToolRegistry 怎么组织 6 个只读工具、AI 配置怎么存。
>
> 上一篇：[02-frontend-block-ui](./02-frontend-block-ui.md) · 下一篇：[04-five-figures](./04-five-figures.md)

## 本文覆盖

1. 为什么不手写 HTTP、调 Vercel AI SDK
2. ToolRegistry：AI 怎么"看"世界
3. AI 配置怎么存：dev / prod 分层
4. 流式输出：从 SSE 退化为 plain-text

---

## 1. 不手写 HTTP，调 Vercel AI SDK

Copilot 的 LLM 集成层**必须**用 [`ai` (Vercel AI SDK)](https://sdk.vercel.ai/)，不允许自己写 `fetch` 调 OpenAI。这是为了：

- 自动适配多家厂商
- 内置流式输出
- 内置工具调用（function calling）

具体做法：用 `@ai-sdk/openai` 的 `createOpenAI` 工厂，动态传入用户配置的 `baseURL` 和 `apiKey`。这样**OpenRouter / Ollama / DeepSeek / 自部署网关**全都能用。

```ts
// provider.ts 的 createAgent 函数
const provider = createOpenAI({ baseURL: aiConfig.baseURL, apiKey: aiConfig.apiKey });
const model = provider.chat(aiConfig.modelName);   // 用 Chat Completions 协议
```

不调 `responses()` 是为了兼容 OpenRouter / SiliconFlow 等只支持 Chat Completions 的网关。

---

## 2. ToolRegistry：AI 怎么"看"世界？

LLM 不会自动知道"我们有哪些 API、怎么调用"。必须显式给它包装：

```ts
import { tool } from 'ai';
import { z } from 'zod';
import { listInstalledSkillsService } from '../../../features/projects/service';

export const listInstalledSkillsTool = (workspaceDir: string) => tool({
  description: '列出所有已安装 skill 的 id+version',
  inputSchema: z.object({}),
  execute: async () => {
    return await listInstalledSkillsService(workspaceDir);
  },
});
```

注意三件事：

1. **强类型 zod schema**：LLM 传参错了一秒报错
2. **execute 内直接调 service**：不绕 HTTP 调自己
3. **工具按 workspace 工厂化创建**：保证多 workspace 隔离

> 上例是 6 个工具之一的 `listInstalledSkills` 的简化形态，真实实现见 [tools.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/tools.ts) 的 `buildTools` 函数。

v1.x 后整个 ToolRegistry 共 **6 个只读工具**：

| 工具 | 作用 |
|---|---|
| `listInstalledSkills` | 列所有已安装 skill 的 id+version |
| `getGlobalMaintenanceSummary` | **核心**汇总"现在该维护什么" |
| `read_skill_doc` | 读 skill 的 SKILL.md 等文档 |
| `get_skill_versions` | 列 skill 历史发布版本 |
| `list_workspace_skills` | 列 workspace 真源下所有 skill 元信息 |
| `search_skills` | 跨 workspace + projects 模糊搜 skill |

[tools.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/tools.ts) 的 `buildTools` 函数用 Vercel AI SDK 的 `tool()` 工厂 + zod schema 注册。每个工具的三件套：

```ts
tool({
  description: "...",          // ① 告诉模型"这工具干啥的、能解决啥问题"
  inputSchema: z.object({...}),// ② 强类型参数，LLM 传错直接报错
  execute: timedExecute(...)    // ③ 真干活：直接调 service 函数，不走 HTTP
})
```

`timedExecute` 是两层包装（见 [tools.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/tools.ts) 的 `timedExecute` 函数）：

- 外层 `timeAsync("tool.<name>", ...)` 记耗时
- 内层 `instrumentedExecute` 记 `tool.invoke` / `tool.ok` / `tool.error` debug log

---

## 3. 模型配置怎么存？

AI 配置（baseURL / apiKey / modelName）不能强制环境变量（太麻烦），必须有 UI 配置面板。

设计是 dev / prod 两种模式：

- **dev 模式**（`NODE_ENV !== "production"`）：从 `.env.local` 读，UI 显示 `editable: false`，不能保存（避免与本地 .env 打架）
- **prod 模式**：读写 `<workspaceDbRoot>/ai-config.json`，UI 可编辑，**返回给前端时 apiKey 自动脱敏**

---

## 4. 流式输出：从 SSE 退化为 plain-text

v1 设计时是 SSE（`text` / `tool_call` / `tool_result` / `done` 四类事件）。但 v1.x 切到 Vercel AI SDK v6 的 `tool()` + zod 后：

- server 内部已能跑 tool loop
- client 拿到的就是**已消化 tool 的最终文本流**
- SSE 分层事件变成过度工程

于是改为 `Content-Type: text/plain; charset=utf-8` + `Readable.fromWeb(textStream).pipe(res)`，前端用 `fetch` + `reader.read()` 读 raw bytes。

**Action 怎么提取？** 模型在文本流里内嵌一个 JSON action 块（Markdown 代码围栏）。例如下面 `<pre>` 包裹的内容，渲染器会以原样展示：

<pre>
我帮你看下全局状态，发现 proj-a 里的 skill-foo 有本地修改。

```json
{
  "type": "action",
  "data": {
    "id": "act-001",
    "label": "批量 Push 回 Workspace",
    "actionType": "execute_push",
    "payload": { "items": [{"projectId": "p-123", "skillId": "skill-foo"}] },
    "requiresConfirm": true
  }
}
```
</pre>

前端用正则从累计文本里实时解析 ActionCard。模型产 Action 时更自然（边说边给按钮），前端解析也简单。

---

## 5. 下一步

- [04-five-figures](./04-five-figures.md) — 五张 Mermaid 图覆盖前后端整条链路
- [05-end-to-end-flow](./05-end-to-end-flow.md) — 从代码角度看完整链路（8 个步骤的真实代码）
