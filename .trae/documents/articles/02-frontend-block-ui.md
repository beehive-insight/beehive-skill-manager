# 02. 前端 Block UI 与 Action 封闭枚举

> Beehive Copilot 系列文章第 2 篇。本文讲**前端的"脸"**：AI 的回复怎么被渲染成积木块（Block），以及为什么 ActionType 是一个封闭枚举。
>
> 上一篇：[01-architecture-and-intent](./01-architecture-and-intent.md) · 下一篇：[03-backend-ai-gateway](./03-backend-ai-gateway.md)

## 本文覆盖

1. Block UI 是什么、结构化协议长什么样
2. ActionType 为什么是封闭枚举
3. ActionCard 点击后的执行链路

---

## 1. 前端 Block UI：不只是聊天框

很多人把 Copilot 误解成"对话框 + 文本"。这是不对的。

前端 `/copilot` 页面是**"积木块（Block）"的组合**，AI 的每一次回复必须返回结构化协议：

```json
{
  "text": "我在 Project Alpha 发现了 skill-foo 有本地修改。",
  "blocks": [
    {
      "type": "summary",
      "data": { "drifted": [{"projectId": "p-123", "skillId": "skill-foo"}] }
    },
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
  ]
}
```

前端拿到这个 JSON 后：

- `text` → 渲染成聊天气泡（用 `XMarkdown` 做流式渲染）
- `summary` block → 渲染成一张玻璃卡片
- `action` block → 渲染成可点按钮，按钮上**已经填好** `payload`（`projectId`、`skillId` 全都有）

用户点按钮的瞬间，前端**直接调老 API**，**AI 不再参与**。这就是"AI 只出主意，真实执行走老路"。

---

## 2. Action 是"封闭枚举"，不是开放字符串

这一点很反直觉：**ActionType 故意做成封闭枚举**（只允许 6 种），而不是让 LLM 自由输出字符串。

原因很简单：

- 每个 ActionType 对应**确定的执行链路**（比如 `execute_install` 走 prepare → conflicts → apply，`execute_push` 走 Modal.confirm）
- 只有封闭枚举，才能保证**所有写操作都必须经过二次确认**——这正是原则 1 的硬要求
- 如果 LLM 自由输出 actionType，前端不知道该怎么路由，等于操作失控

当前 v1 已落地的 6 种：

| ActionType | 走哪条链路 | 状态 |
|---|---|---|
| `execute_install` | prepare → conflicts → apply | ✅ |
| `execute_upgrade` | prepare → conflicts → apply | ✅ |
| `execute_push` | Modal.confirm → 直接调 API | ✅ |
| `execute_publish` | Modal.confirm → 直接调 API | ✅ |
| `execute_uninstall` | Modal.confirm → 直接调 API | ✅ |
| `request_clarification` | 渲染澄清 UI（让用户选） | ✅ |

**新增 ActionType 的门槛极高**：必须确定执行链路、必须不能绕过二次确认、必须在 `action-types.ts` 显式注册。

---

## 3. ActionCard 点击后的执行链路

ActionCard 渲染时 `requiresConfirm: true` 就会自带警示样式（`AlertTriangle` 图标 / danger 色）。

- **简单 mutation**（`execute_push` / `execute_publish` / `execute_uninstall`）：点按钮 → `Modal.confirm` 二次确认 → 调对应老 API
- **复杂 mutation**（`execute_install` / `execute_upgrade`）：点按钮 → 进入 **prepare → conflicts → apply** 三步流程
  - prepare：检查要装的东西、列出可能的 conflict
  - conflicts：让用户对每个 conflict 单独选 push / discard / abort
  - apply：调 `/api/projects/:id/install/apply` 真执行
- **request_clarification**：渲染澄清 UI（让用户从 options 里选 / 填字），选完回发 `clarification_reply` JSON 块

**关键**：ActionCard 点击 → 调的是**老 API**（如 `/api/projects/:id/install/apply`），**AI 不参与执行**。这就是"绝不静默执行"原则的硬保障。

---

## 4. 下一步

- [03-backend-ai-gateway](./03-backend-ai-gateway.md) — 后端的"大脑 + 手脚"：AI Gateway 与 ToolRegistry 怎么实现
- [04-five-figures](./04-five-figures.md) — 五张 Mermaid 图，覆盖整条链路（其中"图 4"ActionCard 链路对应本节内容）
