import { useRef } from "react";
import { message } from "antd";
import { useMemoizedFn } from "ahooks";

import { useCopilotStore } from "@/stores/copilotStore";
import type { CopilotItem } from "@/stores/copilotStore";
import type { ActionItem } from "@/pages/copilot/components";
import { api, getErrorMessage } from "@/services/api";

/**
 * Copilot 流式 chat 客户端。
 *
 * 协议（2026-06-24 §5.14/§6.0 收敛后）：
 * - Server: `POST /api/ai/chat/:conversationId` body `{ message }` → `text/plain` 流
 * - Vercel AI SDK 在服务端消化 tool calls；client 只看到 assistant 文本
 * - 文本中可能嵌入 ```json action``` 块，由本 hook 提取
 * - 流结束后 server 自行 `writeMessages` 落盘；client 不再 saveConversation
 * - 切会话时通过 `getConversation(id)` 拉 messages[] 投影为 items[]
 */
export function useChatService() {
  const {
    activeId,
    setActiveId,
    upsertConversation,
    setConversations,
    appendActiveItem,
    updateActiveItem,
    setActiveItems,
    setLoading,
    isLoading
  } = useCopilotStore();

  const abortControllerRef = useRef<AbortController | null>(null);

  const generateId = useMemoizedFn(() => Math.random().toString(36).slice(2, 11));

  /**
   * 提取 assistant 文本中已闭合的 ```json action``` 块为 ActionItem 数组。
   * 仅返回新出现的（不在 existingIds 中的）动作，避免重复渲染。
   */
  const parseActionBlocks = useMemoizedFn((text: string, existingIds: Set<string>): ActionItem[] => {
    const blocks: ActionItem[] = [];
    const jsonBlockRegex = /```json\s*({[\s\S]*?})\s*```/g;
    let match: RegExpExecArray | null;

    while ((match = jsonBlockRegex.exec(text)) !== null) {
      try {
        const parsed = JSON.parse(match[1]) as { type?: string; data?: Record<string, unknown> };
        if (parsed.type === "action" && parsed.data) {
          const id = String(parsed.data.id ?? generateId());
          if (existingIds.has(id)) continue;

          blocks.push({
            id,
            label: String(parsed.data.label ?? "未命名操作"),
            actionType: String(parsed.data.actionType ?? ""),
            payload: (parsed.data.payload as Record<string, unknown>) ?? {},
            requiresConfirm: (parsed.data.requiresConfirm as boolean) ?? true,
            options: (parsed.data.options as any) ?? undefined
          });
          existingIds.add(id);
        }
      } catch {
        // ignore malformed block
      }
    }
    return blocks;
  });

  /**
   * 发送消息给 AI。上下文注入（projectId / skillId）由 copilotStore.activeSource 自动拼接，
   * 调用方无需再传 options.context；底层 ChatRequest.context 字段保留，模型侧 buildContextHint 也会加强。
   *
   * 设计（2026-06-30）：
   * - activeSource 在 CopilotPage 挂载时从 URL 读取一次写入 store
   * - 切 activeId 时保留（v1.x Phase 3A fix），跨轮次上下文稳定
   * - 用户可点 banner X 按钮或调 clearActiveSource({}) 清空
   */
  const sendMessage = useMemoizedFn(async (value: string) => {
    const text = value.trim();
    if (!text) return;

    let aborted = false;
    // 上下文来源：从 copilotStore.activeSource 读取 projectId / skillId 拼 context。
    // activeSource 在 CopilotPage 挂载时从 URL 写入一次，切 activeId 时保留。
    const activeSource = useCopilotStore.getState().activeSource;
    const context =
      activeSource.projectId || activeSource.skillId
        ? {
            ...(activeSource.projectId ? { projectId: activeSource.projectId } : {}),
            ...(activeSource.skillId ? { skillId: activeSource.skillId } : {})
          }
        : undefined;

    // 发送前确保 activeId 已在 server 存在
    let currentId = activeId;
    if (!currentId) {
      try {
        const conv = await api.createConversation({ title: text.slice(0, 30) });
        upsertConversation(conv);
        setActiveId(conv.id);
        currentId = conv.id;
      } catch (error) {
        message.error(`创建会话失败：${getErrorMessage(error)}`);
        return;
      }
    } else {
      // 自动重命名：仍是默认占位标题时，用首条消息作为标题
      const activeConv = useCopilotStore.getState().getActiveConversation();
      if (activeConv && (activeConv.title === "新会话" || activeConv.title === "新对话" || !activeConv.title.trim())) {
        try {
          const renamed = await api.renameConversation(currentId, text.slice(0, 30));
          upsertConversation(renamed);
        } catch (error) {
          // 失败不阻塞发送
          console.warn("rename conversation failed:", error);
        }
      }
    }

    setLoading(true);

    // 立即把 user 消息 + assistant 占位加入 activeItems
    const userMsgId = `msg-${generateId()}`;
    const assistantMsgId = `msg-${generateId()}`;

    const userItem: CopilotItem = {
      id: userMsgId,
      type: "message",
      role: "user",
      content: text,
      timestamp: Date.now()
    };
    const assistantItem: CopilotItem = {
      id: assistantMsgId,
      type: "message",
      role: "assistant",
      content: "",
      timestamp: Date.now() + 1
    };
    appendActiveItem(userItem);
    appendActiveItem(assistantItem);

    abortControllerRef.current = new AbortController();

    try {
      let fullText = "";
      const actionBlockIds = new Set<string>();

      const stream = api.chatTextStream(currentId, text, {
        signal: abortControllerRef.current.signal,
        context: context && (context.projectId || context.skillId) ? context : undefined
      });

      for await (const chunk of stream) {
        fullText += chunk.delta;
        updateActiveItem(assistantMsgId, { content: fullText });

        const newActions = parseActionBlocks(fullText, actionBlockIds);
        for (const action of newActions) {
          const actionItem: CopilotItem = {
            id: `action-${action.id}`,
            type: "action",
            content: action,
            timestamp: Date.now()
          };
          appendActiveItem(actionItem);
        }
      }
    } catch (error: unknown) {
      const err = error as { name?: string; message?: string };
      if (err?.name === "AbortError") {
        // 用户主动取消：不当作错误
        aborted = true;
        return;
      }
      const errMsg = getErrorMessage(error);
      updateActiveItem(assistantMsgId, { content: `错误: ${errMsg}` });
      if (errMsg.includes("未配置")) {
        message.error("请先配置 AI 模型");
      }
    } finally {
      setLoading(false);
      abortControllerRef.current = null;
      // 流结束：server 已落盘；client 从 server 拉最新 messages 投影到 activeItems
      // 注意：activeItems 当前是流式过程的累积；下一轮 render 时由 index.tsx 的 effect 同步
      // 此处用 setActiveItems 标记为待刷新（index.tsx 监听 activeId 变化拉 getConversation）
      if (currentId && !aborted) {
        try {
          const fresh = await api.getConversation(currentId);
          // projectMessagesToItems 现在会从 assistant 消息中重建 ActionCard / clarification 卡片
          const projected = useCopilotStore.getState().projectMessagesToItems(fresh.messages);
          setActiveItems(projected);
          try {
            const list = await api.listConversations();
            setConversations(list as unknown as ReturnType<typeof useCopilotStore.getState>["conversations"]);
          } catch {
            // ignore
          }
        } catch (error) {
          // 拉取失败时不破坏当前 UI
          console.warn("refresh conversation after stream failed:", error);
        }
      }
    }
  });

  const cancel = useMemoizedFn(() => {
    abortControllerRef.current?.abort();
    setLoading(false);
  });

  return { sendMessage, cancel, isLoading };
}
