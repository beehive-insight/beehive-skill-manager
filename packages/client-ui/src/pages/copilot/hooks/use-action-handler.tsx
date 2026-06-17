import { useState } from "react";
import { Modal, Select, Space, Typography, message, notification } from "antd";
import { useMemoizedFn } from "ahooks";

import type { AllowedConflictAction } from "@beehive-insight/skills-contracts";
import { getErrorMessage } from "@/services/api";
import { actionHandlers } from "../utils/action-handlers";
import type { ActionPayload, ActionType } from "../utils/action-types";
import type { ActionItem } from "../components";

export interface UseActionHandlerOptions {
  onSuccess?: () => void;
  onClarify?: (value: string) => void;
}

/**
 * 把 `request_clarification` 的用户选项回复包装为 `clarification_reply` action 块。
 *
 * 协议（v1.x Phase 3A 验收收口，2026-06-30）：
 * - 输出格式为 ```json { type: "action", data: { actionType: "clarification_reply", ... } } ```，
 *   与 assistant 侧的 action JSON 块同一条解析路径。
 * - 模型收到该块后理解这是对其前一条 clarification 的答复，
 *   根据 payload.value 补全缺失字段，继续推进原 task。
 */
export function buildClarificationReply(action: ActionItem, selectedValue: string): string {
  const payload: Record<string, unknown> = {
    question: action.label,
    value: selectedValue
  };
  if (action.options && action.options.length > 0) {
    payload.options = action.options.map((opt) => (typeof opt === "string" ? opt : opt.value));
  }
  // 保留原 payload 中的字段（如 projectId / skillId）以辅助模型理解上下文
  Object.assign(payload, action.payload);
  const block = JSON.stringify({
    type: "action",
    data: {
      id: `clarify-reply-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      actionType: "clarification_reply",
      label: "Clarification Reply",
      payload
    }
  });
  return "```json\n" + block + "\n```";
}

export function useActionHandler(options?: UseActionHandlerOptions) {
  const [processingActionId, setProcessingActionId] = useState<string | null>(null);

  const executeAction = useMemoizedFn(async (action: ActionItem, value?: string) => {
    setProcessingActionId(action.id);

    try {
      const { actionType, payload, requiresConfirm, label } = action;
      const projectId = String(payload.projectId ?? "");
      const skillId = String(payload.skillId ?? "");
      const skillIds = (payload.skillIds as string[]) ?? (skillId ? [skillId] : []);

      if (actionType === "request_clarification") {
        if (value) {
          // v1.x Phase 3A 验收收口（2026-06-30）：不再传纯文本，
          // 改为「clarification_reply」action JSON 块，让模型理解上下文。
          const structuredBlock = buildClarificationReply(action, value);
          options?.onClarify?.(structuredBlock);
        } else {
          message.info("请选择一个选项以继续");
        }
        return;
      }

      if (requiresConfirm && ["execute_push", "execute_uninstall", "execute_publish"].includes(actionType)) {
        const confirmed = await new Promise<boolean>((resolve) => {
          Modal.confirm({
            title: `确认执行: ${label}`,
            content: `操作类型: ${actionType}\n${projectId ? `项目: ${projectId}` : ""}${skillId ? `\nSkill: ${skillId}` : ""}`,
            okText: "确认执行",
            cancelText: "取消",
            onOk: () => resolve(true),
            onCancel: () => resolve(false)
          });
        });

        if (!confirmed) {
          setProcessingActionId(null);
          return;
        }
      }

      if (actionType === "execute_push") {
        const result = await actionHandlers.execute_push(projectId, skillId);
        handleResult(result, label);
        options?.onSuccess?.();
      } else if (actionType === "execute_uninstall") {
        const result = await actionHandlers.execute_uninstall(projectId, skillIds);
        handleResult(result, label);
        options?.onSuccess?.();
      } else if (actionType === "execute_publish") {
        const result = await actionHandlers.execute_publish(skillId);
        handleResult(result, label);
        options?.onSuccess?.();
      } else if (actionType === "execute_install" || actionType === "execute_upgrade") {
        await handlePrepareApplyFlow(action, projectId, payload, actionType);
      } else {
        message.info(`暂不支持的操作: ${actionType}`);
      }
    } catch (e) {
      message.error(getErrorMessage(e));
    } finally {
      setProcessingActionId(null);
    }
  });

  return { executeAction, processingActionId };
}

function handleResult(result: { status: string; message: string; details?: unknown }, label: string) {
  if (result.status === "ok") {
    message.success(result.message);
  } else {
    notification.error({
      message: `${label} 失败`,
      description: result.message
    });
  }
}

function actionLabel(action: AllowedConflictAction) {
  if (action === "abort") return "abort (skip this skill)";
  if (action === "discard") return "discard (remove project copy)";
  if (action === "push") return "push (overwrite workspace)";
  return action;
}

function buildConflictResolutionContent(args: {
  conflicts: Array<{
    skillId: string;
    kind: string;
    allowedActions: AllowedConflictAction[];
    driftSummary?: { added: string[]; modified: string[]; deleted: string[] };
  }>;
  resolutions: Record<string, AllowedConflictAction | undefined>;
  onChange: (skillId: string, action: AllowedConflictAction) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-3">
      <Typography.Text type="secondary">为每个冲突选择处理方式</Typography.Text>
      <div className="grid grid-cols-1 gap-2">
        {args.conflicts.map((c) => (
          <div key={c.skillId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 px-3 py-2">
            <Space size={8} className="min-w-0">
              <Typography.Text ellipsis title={c.skillId}>
                {c.skillId}
              </Typography.Text>
              <Typography.Text type="secondary">({c.kind})</Typography.Text>
              {c.driftSummary ? (
                <Typography.Text type="secondary">
                  added:{c.driftSummary.added.length}, modified:{c.driftSummary.modified.length}, deleted:{c.driftSummary.deleted.length}
                </Typography.Text>
              ) : null}
            </Space>
            <Select
              style={{ minWidth: 240 }}
              defaultValue={args.resolutions[c.skillId]}
              onChange={(v) => args.onChange(c.skillId, v)}
              options={c.allowedActions.map((a) => ({ value: a, label: actionLabel(a) }))}
              placeholder="Select action..."
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function buildConfirmContent(action: ActionItem): string {
  const lines: string[] = [`操作类型: ${action.actionType}`];
  if (action.payload.projectId) {
    lines.push(`项目: ${String(action.payload.projectId)}`);
  }
  if (action.payload.skillId) {
    lines.push(`Skill: ${String(action.payload.skillId)}`);
  }
  if (action.payload.skillIds) {
    lines.push(`Skills: ${(action.payload.skillIds as string[]).join(", ")}`);
  }
  return lines.join("\n");
}

export function showActionConfirm(action: ActionItem): Promise<boolean> {
  return new Promise((resolve) => {
    Modal.confirm({
      title: `确认执行: ${action.label}`,
      content: buildConfirmContent(action),
      okText: "确认执行",
      okButtonProps: { danger: action.requiresConfirm },
      cancelText: "取消",
      onOk: () => resolve(true),
      onCancel: () => resolve(false)
    });
  });
}

async function handlePrepareApplyFlow(
  action: ActionItem,
  projectId: string,
  payload: ActionPayload,
  actionType: ActionType
) {
  const handler = actionHandlers[actionType] as { prepare: any; apply: any };
  if (!handler || !handler.prepare) {
    message.error(`不支持的操作: ${actionType}`);
    return;
  }

  const prepareResult = await handler.prepare(projectId, payload);

  let resolutions: Array<{ skillId: string; action: AllowedConflictAction }> = [];

  const conflicts = (prepareResult.conflicts ?? []) as Array<{
    skillId: string;
    kind: string;
    allowedActions: AllowedConflictAction[];
    driftSummary?: { added: string[]; modified: string[]; deleted: string[] };
  }>;

  if (conflicts.length > 0) {
    const resolved = await new Promise<Array<{ skillId: string; action: AllowedConflictAction }> | null>((resolve) => {
      const picked: Record<string, AllowedConflictAction | undefined> = {};

      const allResolved = () => conflicts.every((c) => Boolean(picked[c.skillId]));

      const modal = Modal.confirm({
        title: `存在 ${conflicts.length} 个冲突`,
        content: buildConflictResolutionContent({
          conflicts,
          resolutions: picked,
          onChange: (skillId, next) => {
            picked[skillId] = next;
            modal.update({ okButtonProps: { disabled: !allResolved() } });
          }
        }),
        okText: "确认",
        cancelText: "取消",
        width: 820,
        okButtonProps: { disabled: true },
        onOk: async () => {
          const missing = conflicts.filter((c) => !picked[c.skillId]).map((c) => c.skillId);
          if (missing.length > 0) {
            message.error(`请先为冲突选择 action: ${missing.join(", ")}`);
            return Promise.reject(new Error("missing conflict resolution"));
          }
          resolve(conflicts.map((c) => ({ skillId: c.skillId, action: picked[c.skillId]! })));
        },
        onCancel: () => resolve(null)
      });
    });

    if (!resolved) {
      message.warning("已取消操作");
      return;
    }
    resolutions = resolved;
  }

  const applyResult = await handler.apply(projectId, payload, resolutions);
  handleResult(applyResult, action.label);
}
