import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { ActionItem } from "@/pages/copilot/components";

/**
 * Copilot 模块内部的 AIConfig 形态。
 *
 * v1.x L4 P1：服务端返回的 `apiKey` 遮罩值已从协议移除；改为两个"展示用"字段：
 *   - hasApiKey:     是否已设置真实 apiKey
 *   - apiKeyMasked:  遮罩值（***<last4>），仅展示，**永远不要回填到 PUT 请求**
 *
 * 写入侧：只有在用户显式输入新 key 时才提交 `apiKey` 字段（见 AiConfigModal）。
 */
export type AIConfig = {
  provider: "openai" | "openrouter" | "ollama" | "deepseek";
  baseURL?: string;
  apiKey?: string;
  modelName: string;
  /** 服务端只读字段：是否已配置 apiKey */
  hasApiKey?: boolean;
  /** 服务端只读字段：遮罩后的 apiKey（仅展示） */
  apiKeyMasked?: string;
};

/** Server 端持久化的 conversation 形态（与 `ai-conversations-store.ts` 对齐）。 */
export type ConversationMessage = {
  role: "user" | "assistant" | "system";
  content: string;
};

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ConversationMessage[];
}

/** UI 时间线 item（仅 message + action 两种 type；tool_call / tool_result 不再由 server 暴露）。 */
export type CopilotItem =
  | { id: string; type: "message"; role: "user" | "assistant"; content: string; timestamp: number }
  | { id: string; type: "action"; content: ActionItem; timestamp: number };

/**
 * Copilot "上下文来源"：从 Projects / Workspace 进入 Copilot 时携带的实体引用。
 * session 级有效，不持久化；切会话时保留，仅用户主动清除（X 按钮）或页面刷新时重置。
 */
export type ActiveSource = {
  projectId?: string;
  skillId?: string;
};

interface CopilotState {
  conversations: Conversation[];
  activeId: string | null;
  /** 活动会话的"实时"items（流式增量 + 提取的 action）；流结束后清空、由 server messages 接管。 */
  activeItems: CopilotItem[];
  isLoading: boolean;
  /**
   * 上下文来源：从 URL 跳转或 store 推断写入的 projectId / skillId。
   * 不持久化（不参与 partialize），切 activeId 时保留，仅用户主动清除（X 按钮）或页面刷新时重置。
   */
  activeSource: ActiveSource;

  // Actions
  setLoading: (loading: boolean) => void;
  setActiveId: (id: string | null) => void;
  setConversations: (conversations: Conversation[]) => void;
  upsertConversation: (conversation: Conversation) => void;
  removeConversation: (id: string) => void;
  updateConversationTitle: (id: string, title: string) => void;

  setActiveItems: (items: CopilotItem[]) => void;
  appendActiveItem: (item: CopilotItem) => void;
  updateActiveItem: (itemId: string, updates: Partial<CopilotItem>) => void;
  clearActiveItems: () => void;

  /** 推入上下文来源（session 级，不持久化）；主动清空请传 `{}` */
  setActiveSource: (source: ActiveSource) => void;

  // Helpers
  getActiveConversation: () => Conversation | undefined;
  /** 把 server messages[] 投影为 UI items[]（合成时间戳）。 */
  projectMessagesToItems: (messages: ConversationMessage[], baseTimestamp?: number) => CopilotItem[];
}

function makeItemId(): string {
  return `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 从文本中提取已闭合的 ```json action``` 块为 ActionItem 数组。
 * 用于从历史 assistant 消息重建 ActionCard / clarification 卡片。
 */
function parseActionBlocksFromText(text: string): ActionItem[] {
  const blocks: ActionItem[] = [];
  const jsonBlockRegex = /```json\s*({[\s\S]*?})\s*```/g;
  let match: RegExpExecArray | null;
  const seenIds = new Set<string>();

  while ((match = jsonBlockRegex.exec(text)) !== null) {
    try {
      const parsed = JSON.parse(match[1]) as { type?: string; data?: Record<string, unknown> };
      if (parsed.type === "action" && parsed.data) {
        const id = String(parsed.data.id ?? `reconstructed-${blocks.length}`);
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        blocks.push({
          id,
          label: String(parsed.data.label ?? "未命名操作"),
          actionType: String(parsed.data.actionType ?? ""),
          payload: (parsed.data.payload as Record<string, unknown>) ?? {},
          requiresConfirm: (parsed.data.requiresConfirm as boolean) ?? true,
          options: (parsed.data.options as any) ?? undefined
        });
      }
    } catch {
      // ignore malformed block
    }
  }
  return blocks;
}

export const useCopilotStore = create<CopilotState>()(
  persist(
    (set, get) => ({
      conversations: [],
      activeId: null,
      activeItems: [],
      isLoading: false,
      activeSource: {},

      setLoading: (isLoading) => set({ isLoading }),
      setActiveId: (activeId) => set({ activeId, activeItems: [] }),
      setConversations: (conversations) => set({ conversations }),

      upsertConversation: (conversation) =>
        set((state) => {
          const idx = state.conversations.findIndex((c) => c.id === conversation.id);
          if (idx === -1) {
            return { conversations: [conversation, ...state.conversations] };
          }
          const next = state.conversations.slice();
          next[idx] = conversation;
          return { conversations: next };
        }),

      removeConversation: (id) =>
        set((state) => {
          const newConversations = state.conversations.filter((c) => c.id !== id);
          return {
            conversations: newConversations,
            activeId: state.activeId === id ? (newConversations[0]?.id ?? null) : state.activeId,
            activeItems: state.activeId === id ? [] : state.activeItems
          };
        }),

      updateConversationTitle: (id, title) =>
        set((state) => ({
          conversations: state.conversations.map((c) => (c.id === id ? { ...c, title, updatedAt: new Date().toISOString() } : c))
        })),

      setActiveItems: (items) => set({ activeItems: items }),
      appendActiveItem: (item) => set((state) => ({ activeItems: [...state.activeItems, item] })),
      updateActiveItem: (itemId, updates) =>
        set((state) => ({
          activeItems: state.activeItems.map((i) => (i.id === itemId ? ({ ...i, ...updates } as CopilotItem) : i))
        })),
      clearActiveItems: () => set({ activeItems: [] }),

      setActiveSource: (source) => set({ activeSource: source }),

      getActiveConversation: () => {
        const { conversations, activeId } = get();
        return conversations.find((c) => c.id === activeId);
      },

      projectMessagesToItems: (messages, baseTimestamp) => {
        const base = baseTimestamp ?? Date.now();
        const items: CopilotItem[] = [];
        messages
          .filter((m) => m.role === "user" || m.role === "assistant")
          .forEach((m, idx) => {
            const timestamp = base + idx;
            items.push({
              id: makeItemId(),
              type: "message" as const,
              role: m.role as "user" | "assistant",
              content: m.content,
              timestamp
            });
            // 从历史 assistant 消息重建 ActionCard / clarification 卡片
            if (m.role === "assistant") {
              const actions = parseActionBlocksFromText(m.content);
              for (const action of actions) {
                items.push({
                  id: `action-${action.id}`,
                  type: "action" as const,
                  content: action,
                  timestamp: timestamp + 0.5
                });
              }
            }
          });
        return items;
      }
    }),
    {
      name: "beehive-copilot-storage",
      partialize: (state) => ({
        // 持久化只保留 activeId；conversations 与 activeItems 都以 server 为准
        activeId: state.activeId
      })
    }
  )
);
