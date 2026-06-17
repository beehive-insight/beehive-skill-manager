import { useMemo } from "react";
import { Bubble } from "@ant-design/x";
import XMarkdown from "@ant-design/x-markdown";
import type { BubbleItemType } from "@ant-design/x";
import { Bot, Loader2, UserRound } from "lucide-react";

import type { CopilotItem } from "@/stores/copilotStore";
import { ActionCard } from "../action-card";

function renderSystemItem(
  item: Extract<CopilotItem, { type: "action" }>,
  onExecuteAction: (action: any, value?: string) => void,
  processingActionId: string | null
): React.ReactNode {
  return <ActionCard action={item.content} onExecute={onExecuteAction} processing={processingActionId === item.content.id} />;
}

function formatTimestamp(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit"
  });
}

/**
 * 检测用户消息内容是否为 `clarification_reply` action JSON 块，
 * 如果是则提取结构化信息用于友好展示。
 */
function parseClarificationReply(content: string): { question: string; value: string } | null {
  const match = content.match(/```json\s*({[\s\S]*?})\s*```/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]) as { type?: string; data?: { actionType?: string; payload?: { question?: string; value?: string } } };
    if (parsed.type === "action" && parsed.data?.actionType === "clarification_reply" && parsed.data.payload) {
      return {
        question: parsed.data.payload.question ?? "",
        value: parsed.data.payload.value ?? ""
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

function renderMessageItem(item: Extract<CopilotItem, { type: "message" }>, isLoading: boolean) {
  const isAssistant = item.role === "assistant";
  const icon = isAssistant ? <Bot className="h-4 w-4" /> : <UserRound className="h-4 w-4" />;
  const label = isAssistant ? "Copilot" : "你";
  const hasContent = item.content.trim().length > 0;

  // 检测用户消息中的 clarification_reply 块 → 友好展示
  let displayContent: React.ReactNode = null;
  if (!isAssistant && hasContent) {
    const reply = parseClarificationReply(item.content);
    if (reply) {
      displayContent = (
        <div className="rounded-md border border-sky-500/20 bg-sky-500/5 px-3 py-2 text-sm">
          <div className="text-sky-200/80">{reply.question}</div>
          <div className="mt-1 text-white">
            已选择: <span className="font-mono text-sky-300">{reply.value}</span>
          </div>
        </div>
      );
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-xs text-white/45">
        <span className="flex items-center gap-1.5 text-white/60">
          {icon}
          {label}
        </span>
        <span>{formatTimestamp(item.timestamp)}</span>
      </div>
      {isAssistant ? (
        hasContent ? (
          <XMarkdown>{item.content}</XMarkdown>
        ) : isLoading ? (
          <div className="flex items-center gap-2 text-sm text-white/65">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>正在生成回复...</span>
          </div>
        ) : null
      ) : displayContent !== null ? (
        displayContent
      ) : (
        <div className="whitespace-pre-wrap break-words text-white">{item.content}</div>
      )}
    </div>
  );
}

/**
 * Copilot 时间线渲染器。
 *
 * 协议（2026-06-24 §5.14/§6.0 收敛后）：
 * - items 只有两种 type：`message`（用户/助手文本）与 `action`（嵌入的 ```json action``` 块）。
 * - tool_call / tool_result 不再由 server 暴露（Vercel AI SDK 内部消化），所以不再渲染对应分支。
 */
export function CopilotTimeline(props: {
  items: CopilotItem[];
  isLoading: boolean;
  onExecuteAction: (action: any, value?: string) => void;
  processingActionId: string | null;
}) {
  const bubbleItems = useMemo(() => {
    return props.items
      .filter((item) => item.type === "message" || item.type === "action")
      .map((item) => {
        if (item.type === "message") {
          return {
            key: item.id,
            role: item.role === "assistant" ? "ai" : "user",
            content: renderMessageItem(item, props.isLoading)
          } as BubbleItemType;
        }
        // item.type === "action"
        return {
          key: item.id,
          role: "system",
          content: renderSystemItem(item, props.onExecuteAction, props.processingActionId)
        } as BubbleItemType;
      });
  }, [props.items, props.isLoading, props.onExecuteAction, props.processingActionId]);

  return (
    <Bubble.List
      items={bubbleItems}
      autoScroll
      role={{
        user: {
          placement: "end",
          variant: "filled",
          className: "max-w-[720px]",
          styles: {
            content: {
              backgroundColor: "rgba(59, 130, 246, 0.18)",
              color: "white",
              border: "1px solid rgba(96, 165, 250, 0.18)"
            }
          }
        },
        ai: {
          placement: "start",
          variant: "filled",
          className: "max-w-[720px]",
          styles: {
            content: {
              backgroundColor: "rgba(255, 255, 255, 0.05)",
              color: "white",
              border: "1px solid rgba(255, 255, 255, 0.08)"
            }
          }
        },
        system: {
          placement: "start",
          variant: "outlined",
          className: "max-w-[760px] opacity-95",
          styles: { content: { border: "1px solid rgba(255, 255, 255, 0.08)", backgroundColor: "transparent" } }
        }
      }}
      styles={{
        root: { width: "100%", height: "100%", padding: "16px", overflowY: "auto" }
      }}
    />
  );
}
