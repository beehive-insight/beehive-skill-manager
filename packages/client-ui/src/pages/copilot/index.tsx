import { useEffect, useMemo, useRef } from "react";
import { Button, Input, message, Modal, Tooltip } from "antd";
import { useMemoizedFn, useRequest, useSetState } from "ahooks";
import { Pencil, Check, X, Menu, Settings, Link2, XCircle } from "lucide-react";
import { XProvider } from "@ant-design/x";

import { ChatInput, CopilotDrawer, CopilotTimeline, NotConfigured, AiConfigModal } from "./components";
import { useChatService, useActionHandler } from "./hooks";
import { useCopilotStore } from "@/stores/copilotStore";
import { api, getErrorMessage } from "@/services/api";

const DRAWER_OPEN_KEY = "beehive-copilot-drawer-open";

function readDrawerOpen(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(DRAWER_OPEN_KEY) === "true";
  } catch {
    return false;
  }
}

export function CopilotPage() {
  const {
    conversations,
    activeId,
    setActiveId,
    setConversations,
    upsertConversation,
    removeConversation,
    updateConversationTitle,
    isLoading,
    activeItems,
    setActiveItems,
    projectMessagesToItems
  } = useCopilotStore();

  const [state, setState] = useSetState<{
    inputValue: string;
    isConfigModalOpen: boolean;
    isEditingTitle: boolean;
    draftTitle: string;
    drawerOpen: boolean;
  }>({
    inputValue: "",
    isConfigModalOpen: false,
    isEditingTitle: false,
    draftTitle: "",
    drawerOpen: readDrawerOpen()
  });

  // 上下文来源（Phase 3A 末态，2026-06-30）：
  // URL effect 已移除（曾写在 mount 时把 ?projectId&skillId 写入 activeSource 后清 URL）。
  // 现在 activeSource 默认空，所有写入由后续 Phase 4 入口设计接管（详见 handoff §Phase 4 启动）。
  // useChatService.sendMessage 在无源时走 context=undefined 路径（已单测覆盖）。
  const { setActiveSource, activeSource } = useCopilotStore();

  const hasContext = Boolean(activeSource.projectId || activeSource.skillId);

  const clearContext = useMemoizedFn(() => {
    setActiveSource({});
  });
  const titleInputRef = useRef<any>(null);

  const { sendMessage, cancel } = useChatService();
  const { executeAction, processingActionId } = useActionHandler({
    onClarify: (val) => sendMessage(val)
  });

  // Load AI config
  const { data: aiConfig, refresh: refreshConfig } = useRequest(() => api.getAIConfig());

  // Load conversations from server on mount（按 updatedAt 倒序，与 server 排序一致）
  useRequest(() => api.listConversations(), {
    onSuccess: (data) => {
      const next = (data ?? []) as unknown as ReturnType<typeof useCopilotStore.getState>["conversations"];
      setConversations(next);
      if (!activeId || !next.some((c) => c.id === activeId)) {
        setActiveId(next[0]?.id ?? null);
      }
    }
  });

  // Mount / activeId 变化时：拉取该会话的 messages 并投影为 activeItems
  useEffect(() => {
    let cancelled = false;
    async function sync() {
      if (!activeId) {
        setActiveItems([]);
        return;
      }
      // 修复（2026-06-29）：首次发送消息后聊天窗空白的根因
      // 时序：
      //   1. sendMessage 内 createConversation → setActiveId(newId) 触发本 effect
      //   2. effect 发起 getConversation（async，还没 resolve）
      //   3. sendMessage 同步 appendActiveItem(user) + appendActiveItem(assistant)
      //   4. effect 的 getConversation 拿到**空 messages**（消息还没发到 server）
      //   5. 若不检查：setActiveItems([]) 会覆盖刚 append 的 user + assistant 占位
      //      → 流开始 chunk 写入 assistant 时 id 已不在 activeItems → 聊天窗空白
      // 守卫：sync 前后两次检查 activeItems.length。已被 useChatService 占位的，
      // 由 useChatService.finally 块主动拉 server 合并刷新；本 effect 不覆盖。
      if (useCopilotStore.getState().activeItems.length > 0) {
        return;
      }
      try {
        const conv = await api.getConversation(activeId);
        if (cancelled) return;
        // 再次守卫：await 期间可能被 useChatService 占位
        if (useCopilotStore.getState().activeItems.length > 0) {
          return;
        }
        upsertConversation(conv);
        const projected = projectMessagesToItems(conv.messages);
        setActiveItems(projected);
      } catch (error) {
        if (cancelled) return;
        // 拉取失败时不破坏 UI；显示一个提示
        message.error(`加载会话失败：${getErrorMessage(error)}`);
        setActiveItems([]);
      }
    }
    void sync();
    return () => {
      cancelled = true;
    };
  }, [activeId, projectMessagesToItems, setActiveItems, upsertConversation]);

  // Persist drawer open/closed preference
  useEffect(() => {
    try {
      localStorage.setItem(DRAWER_OPEN_KEY, String(state.drawerOpen));
    } catch {
      /* ignore */
    }
  }, [state.drawerOpen, setState]);

  // Esc to close the drawer
  useEffect(() => {
    if (!state.drawerOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setState({ drawerOpen: false });
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [state.drawerOpen, setState]);

  // Focus the title input when entering edit mode
  useEffect(() => {
    if (state.isEditingTitle) {
      titleInputRef.current?.focus?.({ cursor: "all" });
    }
  }, [state.isEditingTitle]);

  const handleSend = async (value: string) => {
    setState({ inputValue: "" });
    // 上下文注入：useChatService.sendMessage 内部从 copilotStore.activeSource 读取，
    // 不再通过 handleSend 透传。
    await sendMessage(value);
    // 发送后保留 activeSource，让后续轮次也能看到；如需清除可点 banner 上的 X 按钮。
  };

  const handleNewConversation = useMemoizedFn(async () => {
    try {
      const conv = await api.createConversation({ title: "新对话" });
      upsertConversation(conv);
      setActiveId(conv.id);
      setState({ drawerOpen: false });
    } catch (error) {
      message.error(`新建对话失败：${getErrorMessage(error)}`);
    }
  });

  const handleDeleteConversation = useMemoizedFn((id: string) => {
    Modal.confirm({
      title: "确认删除",
      content: "确定要删除这段对话吗？此操作不可撤销。",
      onOk: async () => {
        try {
          await api.deleteConversation(id);
          removeConversation(id);
          message.success("对话已删除");
        } catch (error) {
          message.error(`删除失败：${getErrorMessage(error)}`);
        }
      }
    });
  });

  const handleExecuteAction = (action: any, value?: string) => {
    executeAction(action, value);
  };

  const activeConversation = useMemo(() => conversations.find((conversation) => conversation.id === activeId), [activeId, conversations]);

  const toggleDrawer = useMemoizedFn(() => setState({ drawerOpen: !state.drawerOpen }));
  const closeDrawer = useMemoizedFn(() => setState({ drawerOpen: false }));

  const handleSelectConversation = useMemoizedFn((key: string) => {
    setState({ isEditingTitle: false });
    setActiveId(key);
    setState({ drawerOpen: false });
  });

  const handleRenameFromDrawer = useMemoizedFn((id: string) => {
    setState({ isEditingTitle: false });
    setActiveId(id);
    setState({ drawerOpen: false });
    // Wait for the drawer to finish its slide-out animation before entering edit mode
    setTimeout(() => {
      const conv = conversations.find((c) => c.id === id);
      if (conv) {
        setState({ draftTitle: conv.title, isEditingTitle: true });
      }
    }, 320);
  });

  const startEditTitle = useMemoizedFn(() => {
    if (!activeConversation) return;
    setState({ draftTitle: activeConversation.title, isEditingTitle: true });
  });

  const cancelEditTitle = useMemoizedFn(() => {
    setState({ draftTitle: activeConversation?.title || "", isEditingTitle: false });
  });

  const commitEditTitle = useMemoizedFn(async () => {
    if (!activeConversation) return;
    const prevTitle = activeConversation.title;
    const next = state.draftTitle.trim();
    if (!next) {
      message.warning("标题不能为空");
      return;
    }
    if (next === activeConversation.title) {
      setState({ isEditingTitle: false });
      return;
    }
    updateConversationTitle(activeConversation.id, next);
    setState({ isEditingTitle: false });
    try {
      const updated = await api.renameConversation(activeConversation.id, next);
      upsertConversation(updated);
    } catch (error) {
      updateConversationTitle(activeConversation.id, prevTitle);
      message.error(`标题已更新，但保存失败：${getErrorMessage(error)}`);
    }
  });

  return (
    <XProvider>
      <AiConfigModal
        open={state.isConfigModalOpen}
        onCancel={() => setState({ isConfigModalOpen: false })}
        onSave={async (config) => {
          await api.saveAIConfig(config);
          await refreshConfig();
          setState({ isConfigModalOpen: false });
          message.success("AI 配置已保存");
        }}
      />

      {aiConfig?.hasApiKey && aiConfig?.baseURL ? (
        <div className="relative flex h-full flex-col overflow-hidden bg-transparent">
          <CopilotDrawer
            open={state.drawerOpen}
            conversations={conversations}
            activeId={activeId}
            onClose={closeDrawer}
            onNewConversation={handleNewConversation}
            onSelectConversation={handleSelectConversation}
            onRenameConversation={handleRenameFromDrawer}
            onDeleteConversation={handleDeleteConversation}
            onOpenSettings={() => setState({ isConfigModalOpen: true, drawerOpen: false })}
          />

          {/* Main content layer */}
          <div className="relative z-10 flex h-full flex-col">
            {/* Header: menu button + editable title */}
            <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-4 sm:px-6">
              <Tooltip title={state.drawerOpen ? "关闭对话列表" : "打开对话列表"}>
                <Button
                  type="text"
                  icon={<Menu className="h-5 w-5" />}
                  onClick={toggleDrawer}
                  className={`!flex !h-9 !w-9 !items-center !justify-center !rounded-md !text-white/70 hover:!bg-white/10 hover:!text-white ${
                    state.drawerOpen ? "!bg-white/10 !text-white" : ""
                  }`}
                />
              </Tooltip>

              <div className="min-w-0 flex-1">
                {state.isEditingTitle ? (
                  <div className="flex items-center gap-2">
                    <Input
                      ref={titleInputRef}
                      value={state.draftTitle}
                      onChange={(e) => setState({ draftTitle: e.target.value })}
                      onPressEnter={commitEditTitle}
                      maxLength={60}
                      className="!text-xl !font-bold !text-white"
                    />
                    <Tooltip title="保存">
                      <Button type="text" icon={<Check className="h-4 w-4 text-emerald-400" />} onClick={commitEditTitle} />
                    </Tooltip>
                    <Tooltip title="取消">
                      <Button type="text" icon={<X className="h-4 w-4 text-white/60" />} onClick={cancelEditTitle} />
                    </Tooltip>
                  </div>
                ) : (
                  <div className="group flex items-center gap-2">
                    <h1 className="truncate text-xl font-bold text-white">{activeConversation?.title || "Copilot"}</h1>
                    {activeConversation && (
                      <Tooltip title="重命名">
                        <Button
                          type="text"
                          size="small"
                          icon={<Pencil className="h-3.5 w-3.5" />}
                          onClick={startEditTitle}
                          className="!flex !h-7 !w-7 !items-center !justify-center !rounded-md !text-white/40 opacity-0 transition-opacity hover:!bg-white/10 hover:!text-white group-hover:opacity-100"
                        />
                      </Tooltip>
                    )}
                  </div>
                )}
                <p className="mt-0.5 text-xs text-white/50">智能助手 · 对话式工作流编排</p>
              </div>
            </div>

            <div className="flex-1 min-h-0">
              <CopilotTimeline
                items={activeItems}
                isLoading={isLoading}
                processingActionId={processingActionId}
                onExecuteAction={handleExecuteAction}
              />
            </div>

            <div className="p-4 pt-0">
              {hasContext ? (
                <div
                  data-testid="copilot-context-banner"
                  className="mb-2 flex items-center justify-between gap-2 rounded-md border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-100"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Link2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="shrink-0 text-white/70">已携带上下文：</span>
                    {activeSource.projectId ? <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono">project:{activeSource.projectId}</span> : null}
                    {activeSource.skillId ? <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono">skill:{activeSource.skillId}</span> : null}
                    <span className="truncate text-white/50">— 对话内容会自动附带该引用，无需在 prompt 里重复说明。</span>
                  </div>
                  <Tooltip title="清除上下文">
                    <Button
                      type="text"
                      size="small"
                      icon={<XCircle className="h-3.5 w-3.5" />}
                      onClick={clearContext}
                      className="!text-white/60 hover:!text-white"
                    />
                  </Tooltip>
                </div>
              ) : null}
              <ChatInput
                value={state.inputValue}
                onChange={(v) => setState({ inputValue: v })}
                onSubmit={handleSend}
                onCancel={cancel}
                loading={isLoading}
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-6 py-4">
            <div>
              <h1 className="text-2xl font-bold text-white">Copilot</h1>
              <p className="text-sm text-white/50">智能助手 · 对话式工作流编排</p>
            </div>
            <Button
              type="text"
              icon={<Settings className="h-5 w-5" />}
              onClick={() => setState({ isConfigModalOpen: true })}
              className="text-white/70 hover:text-white"
            />
          </div>
          <div className="flex-1 overflow-hidden">
            <NotConfigured onOpenConfig={() => setState({ isConfigModalOpen: true })} />
          </div>
        </div>
      )}
    </XProvider>
  );
}
