import { Button } from "antd";
import { Conversations } from "@ant-design/x";
import { MessageSquare, Pencil, Plus, Settings, Trash2 } from "lucide-react";

import type { Conversation } from "@/stores/copilotStore";

export interface CopilotDrawerProps {
  open: boolean;
  conversations: Conversation[];
  activeId: string | null;
  onClose: () => void;
  onNewConversation: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onOpenSettings: () => void;
}

/**
 * Left-edge sliding overlay used by the Copilot page.
 *
 * Renders both the drawer panel and its backdrop as a single overlay pair,
 * so the parent only needs to place it once alongside the main content area.
 */
export function CopilotDrawer({
  open,
  conversations,
  activeId,
  onClose,
  onNewConversation,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onOpenSettings
}: CopilotDrawerProps) {
  return (
    <>
      <aside
        className={`absolute inset-y-0 left-0 z-30 flex w-72 flex-col border-r border-white/[0.06] bg-[#0d0d10]/95 shadow-2xl backdrop-blur-xl transition-transform duration-300 ease-in-out ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Drawer top: new conversation */}
        <div className="border-b border-white/[0.06] px-3 py-3">
          <Button
            type="primary"
            block
            icon={<Plus className="h-4 w-4" />}
            onClick={onNewConversation}
            className="!h-9 !rounded-lg !bg-indigo-600 hover:!bg-indigo-500 !border-none !shadow-none"
          >
            新建对话
          </Button>
        </div>

        {/* Drawer middle: conversation list */}
        <div className="flex-1 overflow-auto px-2 py-2">
          <div className="flex items-center justify-between px-2 py-2">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-white/40">
              <MessageSquare className="h-3 w-3" />
              <span>对话列表</span>
            </div>
            <span className="text-[10px] text-white/30">{conversations.length}</span>
          </div>
          {conversations.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-white/30">暂无对话</div>
          ) : (
            <Conversations
              items={conversations.map((conversation) => ({
                key: conversation.id,
                label: conversation.title,
                timestamp: conversation.updatedAt
              }))}
              activeKey={activeId || undefined}
              onActiveChange={(key) => onSelectConversation(key as string)}
              className="bg-transparent"
              menu={(item) => ({
                items: [
                  {
                    label: "重命名",
                    key: "rename",
                    icon: <Pencil className="h-4 w-4" />,
                    onClick: () => onRenameConversation(item.key as string)
                  },
                  { type: "divider" as const },
                  {
                    label: "删除",
                    key: "delete",
                    icon: <Trash2 className="h-4 w-4" />,
                    danger: true,
                    onClick: () => onDeleteConversation(item.key as string)
                  }
                ]
              })}
            />
          )}
        </div>

        {/* Drawer bottom: settings */}
        <div className="border-t border-white/[0.06] p-3">
          <Button
            type="text"
            block
            icon={<Settings className="h-4 w-4" />}
            onClick={onOpenSettings}
            className="!flex !items-center !justify-start !gap-2 !h-9 !text-white/70 hover:!bg-white/10 hover:!text-white"
          >
            设置
          </Button>
        </div>
      </aside>

      {/* Backdrop (dims the chat area when drawer is open) */}
      <div
        className={`absolute inset-0 z-20 bg-black/50 transition-opacity duration-300 ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={onClose}
      />
    </>
  );
}