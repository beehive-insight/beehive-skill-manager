// copilotStore.test.ts — 单元测试
//
// 覆盖 v1.x Phase 3A 验收收口的两个回归点：
//   1) `setActiveId` 不再清空 `activeSource`（切换 / 新建会话后上下文保留）。
//   2) `projectMessagesToItems` 从历史 assistant 消息中的 ```json action``` 块
//      重建 ActionCard / clarification 卡片（含 requiresConfirm / options）。
//
// 本文件刻意不依赖 React / dom，只覆盖 store 的纯行为。
// zustand `persist` 中间件默认用 localStorage，Node 环境未提供，因此：
//   - 用 (globalThis as any).localStorage 注入最小 shim 让中间件不抛错；
//   - beforeEach 重置 store + 清 shim，避免 case 间相互污染。

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useCopilotStore } from "./copilotStore";
import type { ConversationMessage } from "./copilotStore";

// 必须在 import useCopilotStore 之前注入 localStorage shim + window 桩，
// 否则 zustand persist 在模块初始化阶段（无 window）会把 storage 标为
// "unavailable"，后续 setItem 走 console.warn 分支。
//
// 关于 stderr 中的 "[zustand persist middleware] Unable to update item" 警告：
// zustand v5 的 persist 中间件在 setItem 失败时只走 console.warn，不抛错。
// vitest 4 默认 environment=node；happy-dom/jsdom 才能让 storage 在初始化阶段就可用。
// 本仓库约束"新增 npm dep 立刻停"，因此这里不引入 happy-dom，保留 best-effort warning。
// 测试断言仍然 100% 通过；若日后引入 happy-dom，可去掉这两个 shim。
installLocalStorageShim();
installWindowStub();

/**
 * Node 环境无 localStorage；为 zustand persist 提供最小可写 shim。
 * 必须保证：
 *   - 引用稳定（zustand 会在初始化时读 length；返回 undefined 会触发 fallback）
 *   - getItem 返回 string | null（与 Web Storage 接口对齐）
 *   - setItem 不抛错（persist 把 setItem 失败当作不可用）
 *
 * 同时每次 beforeEach 重新挂一次 shim，避免上一次的 Map 残留状态。
 */
function installLocalStorageShim(): void {
  if (typeof (globalThis as { localStorage?: unknown }).localStorage === "object") {
    // 已挂过（顶层已注入）就跳过
    return;
  }
  const store = new Map<string, string>();
  const shim = {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    }
  };
  (globalThis as unknown as { localStorage: unknown }).localStorage = shim;
}

/**
 * 注入 window 桩（指向 globalThis），避免 zustand persist 走 SSR 兜底分支。
 */
function installWindowStub(): void {
  if (typeof (globalThis as { window?: unknown }).window !== "undefined") return;
  (globalThis as unknown as { window: unknown }).window = globalThis;
}

function resetStore() {
  useCopilotStore.setState({
    conversations: [],
    activeId: null,
    activeItems: [],
    isLoading: false,
    activeSource: {}
  });
  try {
    (useCopilotStore as unknown as { persist: { clearStorage: () => void } }).persist.clearStorage();
  } catch {
    /* ignore */
  }
}

beforeEach(() => {
  installLocalStorageShim();
  resetStore();
});
afterEach(() => {
  resetStore();
});

describe("copilotStore.setActiveId (v1.x Phase 3A 验收收口)", () => {
  it("切换会话时不应清空 activeSource（核心回归点）", () => {
    useCopilotStore.getState().setActiveSource({ projectId: "proj-a", skillId: "skill-x" });

    useCopilotStore.getState().setActiveId("conv-b");

    const source = useCopilotStore.getState().activeSource;
    expect(source).toEqual({ projectId: "proj-a", skillId: "skill-x" });
  });

  it("setActiveId(null) 时同样保留 activeSource", () => {
    useCopilotStore.getState().setActiveSource({ projectId: "proj-a" });
    useCopilotStore.getState().setActiveId("conv-b");
    useCopilotStore.getState().setActiveId(null);

    expect(useCopilotStore.getState().activeSource).toEqual({ projectId: "proj-a" });
  });

  it("切换会话时确实清空 activeItems（不污染 UI 时间线）", () => {
    useCopilotStore.setState({
      activeItems: [
        { id: "i1", type: "message", role: "user", content: "hi", timestamp: 1 },
        { id: "a1", type: "action", content: { id: "x", label: "lbl", actionType: "execute_push", payload: {}, requiresConfirm: true }, timestamp: 2 }
      ]
    });
    useCopilotStore.getState().setActiveId("conv-b");

    expect(useCopilotStore.getState().activeItems).toEqual([]);
  });

  it("连续切换 activeId 后 activeSource 始终保留", () => {
    useCopilotStore.getState().setActiveSource({ projectId: "proj-a", skillId: "skill-x" });
    useCopilotStore.getState().setActiveId("conv-1");
    useCopilotStore.getState().setActiveId("conv-2");
    useCopilotStore.getState().setActiveId("conv-3");

    expect(useCopilotStore.getState().activeSource).toEqual({ projectId: "proj-a", skillId: "skill-x" });
  });
});

describe("copilotStore.projectMessagesToItems (v1.x Phase 3A 验收收口)", () => {
  it("从 assistant 文本中的 ```json action``` 块重建 ActionCard / clarification 卡片", () => {
    const text = [
      "好的，我看一下这个 skill。",
      "```json",
      JSON.stringify({
        type: "action",
        data: {
          id: "act-1",
          label: "请选择项目",
          actionType: "request_clarification",
          payload: { skillId: "skill-foo" },
          requiresConfirm: false,
          options: ["proj-a", "proj-b"]
        }
      }),
      "```"
    ].join("\n");

    const messages: ConversationMessage[] = [
      { role: "user", content: "帮我看看 skill-foo" },
      { role: "assistant", content: text }
    ];

    const items = useCopilotStore.getState().projectMessagesToItems(messages, 1000);

    // 期望：1 message (user) + 1 message (assistant) + 1 action = 3
    expect(items).toHaveLength(3);
    const actionItem = items.find((i) => i.type === "action");
    expect(actionItem).toBeDefined();
    if (actionItem && actionItem.type === "action") {
      expect(actionItem.content.id).toBe("act-1");
      expect(actionItem.content.actionType).toBe("request_clarification");
      expect(actionItem.content.options).toEqual(["proj-a", "proj-b"]);
      expect(actionItem.content.requiresConfirm).toBe(false);
    }
  });

  it("malformed JSON 块被忽略、不抛出", () => {
    const messages: ConversationMessage[] = [
      { role: "assistant", content: "```json\n{ not json }\n```\n正常文本" }
    ];
    const items = useCopilotStore.getState().projectMessagesToItems(messages, 1);

    // 仅生成 1 条 message item，不应因坏块抛出
    expect(items).toHaveLength(1);
    expect(items[0].type).toBe("message");
  });

  it("type !== 'action' 的 JSON 块被忽略", () => {
    const messages: ConversationMessage[] = [
      {
        role: "assistant",
        content: "```json\n" + JSON.stringify({ type: "comment", data: {} }) + "\n```"
      }
    ];
    const items = useCopilotStore.getState().projectMessagesToItems(messages, 1);
    expect(items).toHaveLength(1);
    expect(items[0].type).toBe("message");
  });

  it("同一 assistant 消息中重复 id 的 action 只保留一份（防重复渲染）", () => {
    const block = JSON.stringify({
      type: "action",
      data: {
        id: "dup-id",
        label: "重复操作",
        actionType: "execute_install",
        payload: { projectId: "p", skillId: "s" },
        requiresConfirm: true
      }
    });
    const messages: ConversationMessage[] = [
      { role: "assistant", content: "```json\n" + block + "\n```\n```json\n" + block + "\n```" }
    ];
    const items = useCopilotStore.getState().projectMessagesToItems(messages, 1);
    const actions = items.filter((i) => i.type === "action");
    expect(actions).toHaveLength(1);
  });

  it("action item 的 timestamp 排在对应 message 之后（视觉顺序稳定）", () => {
    const messages: ConversationMessage[] = [
      { role: "assistant", content: "```json\n" + JSON.stringify({ type: "action", data: { id: "a", label: "lbl", actionType: "execute_push", payload: {}, requiresConfirm: true } }) + "\n```" }
    ];
    const items = useCopilotStore.getState().projectMessagesToItems(messages, 2000);

    const msgItem = items.find((i) => i.type === "message");
    const actionItem = items.find((i) => i.type === "action");
    expect(msgItem).toBeDefined();
    expect(actionItem).toBeDefined();
    if (msgItem && actionItem) {
      expect(actionItem.timestamp).toBeGreaterThan(msgItem.timestamp);
    }
  });

  it("role=system 的消息被忽略（不进入 UI 时间线）", () => {
    const messages: ConversationMessage[] = [
      { role: "system", content: "system prompt" },
      { role: "user", content: "hi" },
      { role: "assistant", content: "hello" }
    ];
    const items = useCopilotStore.getState().projectMessagesToItems(messages, 1);
    expect(items).toHaveLength(2);
    expect(items.every((i) => i.type === "message")).toBe(true);
  });
});