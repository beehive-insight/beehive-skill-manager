# 06. prompt 在每一阶段长什么样

> Beehive Copilot 系列文章第 6 篇。本文是"动手写 prompt 的人"看的：**5 阶段对 LLM 的真实暴露面** + 每阶段发给模型的具体文本。
>
> 上一篇：[05-end-to-end-flow](./05-end-to-end-flow.md) · 下一篇：[07-capability-stack](./07-capability-stack.md)

## 本文覆盖

- 阶段 A：组装 — 发请求前 server 端准备好的 4 块
- 阶段 B：LLM 第一轮决策
- 阶段 C：SDK 自动执行 tool，把结果回塞，模型第二轮
- 阶段 D：第二轮 tool 跑完，模型开始吐文本并嵌 Action
- 阶段 E：流结束，server 把 user 与 assistant 落盘
- 一图看完 5 个阶段对 LLM 的暴露面
- 阶段对照表

> 代码引用（均见 [service.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/service.ts) 的 `startChat` 函数）：
>
> - system prompt 拼接（`systemInstructions` 常量 + `buildTopologySegment`）
> - context hint（`buildContextHint` 函数）
> - messages 拼装（`readMessages` + push user）
> - streamText 调用（含 `stopWhen: stepCountIs(5)` + 可选 `providerOptions`）
>
> **行号会随代码改动漂移，故本文只引用函数名 / 常量名，不写具体行号**。如需定位，在 `service.ts` 内搜对应符号即可。

> **约定**：下面所有"真正发给 LLM 的文本"都用 `<pre>` 标签包，**不会被 Markdown 二次解析**。`· xxx 段` 仅作标题引导。
>
> **关于转义**：本文中出现的 `&lt;` `&gt;` 是 HTML 转义（代表 `<` `>`）；`\u0060\u0060\u0060` 是作者为避免与外层 Markdown 代码围栏冲突而写的"三个反引号"占位，真实 streaming chunk / 落盘文件里就是三个普通反引号字符。

---

## 阶段 A：组装，发请求前 server 端准备好的 4 块

### · system 段（走向 `streamText({ system: finalSystem })`）

```md
You are Beehive Copilot, an AI assistant for the @beehive-insight/skills monorepo.
Your goal is to help users manage skills, projects, and workspace maintenance.

## Topology (Workspace vs Project)

- Workspace = 每台机器 1 个的中心仓库 / 真源（workspace.dir）。下含
  packages/<id>/（dev 阶段 skill 源码）+ storage/<id>/<id>@<v>.tgz（打包后 artifact）。
- Project = 下游消费者（任意数量）。下含 .trae/skills/<id>/（已安装的 skill）
  - beehive-manifest.(yaml|yml|json)（项目元数据）。
- 数据流：workspace → project（install / upgrade），project → workspace（push）。
  两者平级。
- 严禁错误类比：workspace 不是 project 的父级，project 也不是 workspace 的子模块。
- 读 skill 内容 → read_skill_doc / list_workspace_skills；
  查 project 关联 → search_skills(scope="projects") + read_skill_doc。

## Output Format Instructions

1. Use markdown for your text responses.
2. When you recommend a specific action (like install, push, upgrade),
   you MUST embed a JSON action block in your response using the following format:

   {"type":"action","data":{
   "id":"unique-action-id",
   "label":"Human readable label for the action",
   "actionType":"execute_install|execute_upgrade|execute_push|execute_publish|execute_uninstall|request_clarification",
   "payload":{"projectId":"...","skillId":"..."},
   "requiresConfirm":true
   }}

3. For request_clarification, you can optionally provide an options array
   in the data field:
   {"type":"action","data":{"id":"clarify-id","label":"Please select a project",
   "actionType":"request_clarification","options":["proj-a","proj-b"],"payload":{}}}

4. When the user picks an option, their next message will contain a
   clarification_reply action block:
   {"type":"action","data":{"id":"clarify-reply-xxx","actionType":"clarification_reply",
   "payload":{"question":"...","value":"chosen option","options":[...]}}}
   Treat this block as the user's answer. Use the value field to populate
   the context and continue with the original task immediately.

## Constraints

- NEVER execute or suggest silent execution of destructive actions.
- ALWAYS provide an ActionCard for any write/mutation operation.
- If a query is ambiguous, use request_clarification to ask for missing parameters.
```

> **关于 `clarification_reply` 的说明**：上面 system prompt 第 4 条里出现了 `"actionType":"clarification_reply"`，但前端 [action-types.ts](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/client-ui/src/pages/copilot/utils/action-types.ts) 的 `ActionType` 封闭枚举只有 **6 种**（`execute_install` / `execute_upgrade` / `execute_push` / `execute_publish` / `execute_uninstall` / `request_clarification`），**不包含 `clarification_reply`**。
>
> 这不是矛盾：`clarification_reply` 是**用户侧回发**的块（用户在澄清 UI 选了选项后，前端把选择拼成 `clarification_reply` 块塞进下一轮 user message），不是 AI 推荐的 Action。封闭枚举管的是"AI 能推荐哪些动作"，不管"用户能回发哪些块"。

### · snapshot 段（6000 字以内的纯文本，真实示例）

```md
## Packages

- skill-foo@1.2.0
- skill-bar@0.3.1

## Artifacts

- skill-foo@1.1.0 (sha256:abc..., size:12k)

## Projects

- proj-a
- proj-b
```

### · context hint 段（仅当 `ChatRequest.context` 有 `projectId` / `skillId` 时存在）

```md
<context source="client-context">
本轮对话由前端携带以下实体引用（用户从 Projects / Workspace 跳到 Copilot）：

- projectId="p-123"
- skillId="skill-foo"
  你必须主动调以下工具获取实际内容后再作答：
- 调 search_skills(scope="projects", query="p-123") 查找与该 project 关联的 skill；
- 再对命中 skill 调 read_skill_doc(skillId=...) 读 SKILL.md 内容；
- 调 read_skill_doc(skillId="skill-foo") 读该 skill 的文档内容；
  不要仅凭 &lt;context&gt; 里的引用 ID 猜答案，必须用工具把内容拉进来再作答。
  </context>;
```

### · messages 段（走向 `streamText.messages`，不含 system）

```text
[
  { role: "user", content: "帮我看下哪些项目需要 push" }, ← history[0]
  { role: "assistant", content: "好的，我先看一下维护状态…" }, ← history[1]
  { role: "user", content: "重点看 skill-foo" }, ← history[2]
  { role: "user", content: "看看哪些项目需要 push" } ← 本轮用户输入
]
```

### · tools 段（6 个 `tool()` 工厂对象，结构形态）

```text
{
  listInstalledSkills: { description: "…", inputSchema: z.object({}), execute: … },
  getGlobalMaintenanceSummary: { description: "…", inputSchema: z.object({...}), execute: … },
  read_skill_doc: { description: "…", inputSchema: z.object({...}), execute: … },
  get_skill_versions: { description: "…", inputSchema: z.object({...}), execute: … },
  list_workspace_skills: { description: "…", inputSchema: z.object({...}), execute: … },
  search_skills: { description: "…", inputSchema: z.object({...}), execute: … }
}
```

> **关键点**：`system` 单独走 `streamText({ system })`，**不塞进 `messages` 数组**。
> 如果误塞进 messages，会触发 AI SDK 的 prompt injection 安全警告
> （`service.ts` 的 `startChat` 函数里有注释明确写过这条）。

---

## 阶段 B：LLM 第一轮决策（带 6 个工具的"思考"）

把上面 4 块 + `messages` + `tools` 喂给 LLM。Vercel AI SDK 发起的 HTTP 请求大致长这样（**OpenAI Chat Completions 协议**）：

```text
POST {baseURL}/chat/completions
Authorization: Bearer &lt;apiKey&gt;

{
  "model": "&lt;用户配置的 modelName&gt;",
  "stream": true,
  "messages": [
    // ↑ 上面 messages 数组直接发（注意：不含 system）
    { "role": "user",      "content": "帮我看下哪些项目需要 push" },
    { "role": "assistant", "content": "好的，我先看一下维护状态…" },
    { "role": "user",      "content": "重点看 skill-foo" },
    { "role": "user",      "content": "看看哪些项目需要 push" }
  ],
  "system": "You are Beehive Copilot ...（上面那段 system 全量）",
  "tools": [
    { "type": "function", "function": {
        "name": "getGlobalMaintenanceSummary",
        "description": "跨 Projects + Workspace 汇总『现在该维护什么』…",
        "parameters": { /* zod schema 编译后的 JSON Schema */ }
    }},
    /* …共 6 个… */
  ]
}
```

LLM 看完 → 决策"先查全局"，发出第一个 chunk：

```json
{
  "data": {
    "choices": [
      {
        "delta": {
          "tool_calls": [
            {
              "index": 0,
              "function": {
                "name": "getGlobalMaintenanceSummary",
                "arguments": "{}"
              }
            }
          ]
        },
        "index": 0
      }
    ]
  }
}
```

**这里模型没吐一个字文本**，直接决定调工具。

---

## 阶段 C：SDK 自动执行 tool，把结果回塞，模型第二轮

SDK 收到上面的 tool_call 后：

1. 解析 `arguments`（这里是 `{}`）
2. 查 `tools.getGlobalMaintenanceSummary` 拿到对应 `tool` 对象
3. 调 `execute({})` → 内部是 `timedExecute("getGlobalMaintenanceSummary", async (input) => { const summary = await buildGlobalMaintenanceSummary(input); return JSON.stringify(summary); })`
4. 拿到结果字符串（比如 `"{ \"summary\": { \"skillsTotal\": 5, \"needsPush\": [...] }}"`）

然后 SDK **自动发起第二轮 LLM 请求**，把 tool 结果塞进 messages 里：

```json
{
  "model": "&lt;modelName&gt;",
  "stream": true,
  "messages": [
    { "role": "user",      "content": "帮我看下哪些项目需要 push" },
    { "role": "assistant", "content": "好的，我先看一下维护状态…" },
    { "role": "user",      "content": "重点看 skill-foo" },
    { "role": "user",      "content": "看看哪些项目需要 push" },
    { "role": "assistant", "content": null, "tool_calls": [{
        "id": "call_001", "type": "function",
        "function": { "name": "getGlobalMaintenanceSummary", "arguments": "{}" }
    }]},
    { "role": "tool", "tool_call_id": "call_001",
      "content": "{\"summary\":{\"skillsTotal\":5,\"needsPush\":[…],…}}" }
  ],
  "system": "…（同上）",
  "tools": […同上 6 个…]
}
```

注意多了 **2 条 message**：

- `assistant` 带 `tool_calls`（记录"我刚刚决定调啥"）
- `tool` 带 `tool_call_id` + result（"这是那次调用的结果"）

LLM 拿到这 2 条新增 → 决定"再读 skill-foo 文档"，发出第二个 tool_call：

```text
data: {"choices":[{"delta":{"tool_calls":[{"index":0,
  "function":{"name":"read_skill_doc","arguments":"{\"skillId\":\"skill-foo\"}"}}]},"index":0}]}
```

---

## 阶段 D：第二轮 tool 跑完，模型开始吐文本并嵌 Action

SDK 又执行 `read_skill_doc` → 又塞一条 `tool` 消息 → 发起**第三轮 LLM 请求**：

```text
{
  "messages": [
    /* history 略 */
    { "role": "user", "content": "看看哪些项目需要 push" },
    { "role": "assistant", "tool_calls": [{ tool_call: getGlobalMaintenanceSummary }] },
    { "role": "tool",     "content": "{…summary 结果…}" },
    { "role": "assistant", "tool_calls": [{ tool_call: read_skill_doc skill-foo }] },
    { "role": "tool",     "content": "{…SKILL.md 内容…}" }
  ]
}
```

这一轮 LLM 决定"够了，开始编答案"，开始 stream 文本：

```text
data: {"choices":[{"delta":{"content":"我"},"index":0}]}
data: {"choices":[{"delta":{"content":"帮"},"index":0}]}
data: {"choices":[{"delta":{"content":"你"},"index":0}]}
…
data: {"choices":[{"delta":{"content":"\n"},"index":0}]}
data: {"choices":[{"delta":{"content":"\u0060\u0060\u0060"},"index":0}]}
data: {"choices":[{"delta":{"content":"json"},"index":0}]}
data: {"choices":[{"delta":{"content":"\n"},"index":0}]}
data: {"choices":[{"delta":{"content":"{"},"index":0}]}
…
```

> 注：上面 `\u0060\u0060\u0060` 是三个反引号的转义写法（避免和本节外层 Markdown 围栏打架），真实 streaming chunk 里就是三个反引号。

**注意**：这些 chunk 都不带 `event:` 行、没有 `data: { "type": "block" }` 后置事件 —— 我们直接把 SDK 的原始 OpenAI 流转发给前端，让前端 `fetch` + `reader.read()` 把所有 `data:` 行后面的 JSON 解出来。

文本流里嵌的那段 ActionCard 长这样（外层 `<pre>` 已经把 `<` `>` 都转义，文本流里的三个反引号也以 `\u0060\u0060\u0060` 转义存在）：

```text
我帮你查了一下，发现 proj-a 里的 skill-foo 有本地修改：

\u0060\u0060\u0060json
{
  "type": "action",
  "data": {
    "id": "act-001",
    "label": "把 skill-foo push 回 workspace",
    "actionType": "execute_push",
    "payload": { "items": [{"projectId": "p-123", "skillId": "skill-foo"}] },
    "requiresConfirm": true
  }
}
\u0060\u0060\u0060
```

---

## 阶段 E：流结束，server 把 user 与 assistant 落盘

[`service.ts`](file:///e:/alphabetabc-fe/beehive-insight/beehive-skill-manager/packages/server/src/features/ai/chat/service.ts) 的 `startChat` 函数里落盘代码：

```text
const finalAssistant = chunks.join("");   // 把所有 delta 拼回完整文本
const newMessages = [
  ...history,
  ...(request.message ? [{ role: "user", content: request.message }] : []),
  { role: "assistant", content: finalAssistant }
];
await writeMessages(conversationId, newMessages);
```

> 注意：**assistant 消息里同时保留自然语言 + 内嵌的 JSON action 块**。
> 刷新页面 / 切会话后，前端从 server 拉回来时 `projectMessagesToItems` 会从这段文本里
> 再次解析出 ActionCard。这就是为什么历史 ActionCard 不需要单独持久化。

`writeMessages` 落到 `<server>/public/conversations/<id>.json`，结构大致：

```text
{
  "id": "&lt;conversationId&gt;",
  "title": "看看哪些项目需要 push",
  "createdAt": "…",
  "updatedAt": "…",
  "messages": [
    { "role": "user",      "content": "帮我看下哪些项目需要 push" },
    { "role": "assistant", "content": "好的，我先看一下维护状态…" },
    { "role": "user",      "content": "重点看 skill-foo" },
    { "role": "user",      "content": "看看哪些项目需要 push" },
    { "role": "assistant", "content": "我帮你查了一下，发现 proj-a 里的 skill-foo 有本地修改：\n\n\u0060\u0060\u0060json\n{\"type\":\"action\",…}\n\u0060\u0060\u0060" }
  ]
}
```

> 同样，`\u0060\u0060\u0060` 在真实文件里是 3 个反引号字符。落盘的 assistant 文本就是会被前端再次正则解析的源头。

---

## 一图看完 5 个阶段对 LLM 的暴露面

```mermaid
flowchart TB
    subgraph A["阶段 A：组装 prompt"]
      A1["system = 人设 + 拓扑 + 输出格式约束<br/>(service.ts:65-122)"]
      A2["snapshot = renderWorkspaceSnapshot(...)<br/>(service.ts:60-63)"]
      A3["context hint = buildContextHint(...) 仅当 context 存在<br/>(service.ts:128-136)"]
      A4["messages = [...history, user: request.message]<br/>(service.ts:141-145)"]
      A5["tools = buildTools({ workspaceDir })<br/>6 个 tool 工厂"]
      A1 --> AB[组装]
      A2 --> AB
      A3 --> AB
      A4 --> AB
      A5 --> AB
    end

    AB --> B["阶段 B：第一轮 LLM 请求<br/>system + messages + tools → SDK 自动发 HTTP"]
    B --> C{"LLM 是否要调工具?"}

    C -- "是：吐 tool_call" --> C1["SDK 解析 tool_call<br/>execute() → JSON 结果<br/>塞回 messages 两条<br/>(assistant tool_calls + tool result)"]
    C1 --> D["阶段 D：第二轮 LLM 请求<br/>messages += 2 条 tool 消息<br/>system + tools 不变<br/>→ SDK 又发 HTTP"]

    D --> C2{"步骤数 < 5 ?"}
    C2 -- 是 --> C
    C2 -- 否（≥5） --> Stop["强制停止<br/>避免死循环"]

    C -- "否：吐 text-delta" --> E["阶段 E：流式文本<br/>delta 推到 textStream<br/>内嵌的 JSON action 块混在 delta 里"]
    E --> F["流结束<br/>server 落盘 (user, assistant)<br/>client 拉权威态"]
    Stop --> F

    style AB fill:#fff9c4
    style B fill:#e3f2fd
    style D fill:#e3f2fd
    style E fill:#c8e6c9
    style F fill:#c8e6c9
    style Stop fill:#ffcdd2
```

---

## 阶段对照表

| 阶段        | 谁主导              | 给 LLM 的输入             | LLM 的输出              | server 侧动作                                         |
| ----------- | ------------------- | ------------------------- | ----------------------- | ----------------------------------------------------- |
| A 组装      | service.ts          | ——                        | ——                      | 拼 system / snapshot / contextHint / messages / tools |
| B 第一轮    | Vercel AI SDK       | system + messages + tools | tool_call               | 解析 → execute → 准备回塞                             |
| C tool 执行 | tools.ts            | tool_call 参数            | ——                      | 调 Core service 拿结果                                |
| D 第二轮+   | Vercel AI SDK       | + 2 条 tool 消息          | tool_call 或 text-delta | 继续回塞 / 开始流式文本                               |
| E 流结束    | use-chat-service.ts | ——                        | ——                      | server 落盘 + client 拉权威态重建 ActionCard          |

> **最核心的"魔法"**：LLM 在 B/D 看到的 messages 一直在涨（history + user → +assistant tool_calls → +tool result → +assistant tool_calls → +tool result …），但 **system + tools 两块基本不变**。
> 这就是"system 是人设""tools 是能力边界""messages 是上下文事实"三者的分工 —— LLM 每轮看到的"我"和"我能干啥"都恒定，变的只是"我刚做完啥"。

---

## 下一步

- [07-capability-stack](./07-capability-stack.md) — 五层 Capability Stack 演进骨架，何时扩到 L4 / L5 / L3
- [04-five-figures](./04-five-figures.md) — 图 2（system prompt 5 段拼接）对应本文
