import type { AllowedConflictAction } from "@beehive-insight/skills-contracts";

import { api } from "@/services/api";
import type { ActionPayload } from "./action-types";

export interface ActionResult {
  status: "ok" | "error";
  message: string;
  details?: unknown;
}

export interface PrepareResult {
  items: Array<{
    skillId: string;
    status: string;
    conflict?: { kind: string; allowedActions: AllowedConflictAction[]; driftSummary?: unknown };
  }>;
  conflicts: Array<{
    skillId: string;
    kind: "existing" | "drift";
    allowedActions: AllowedConflictAction[];
    driftSummary?: { added: string[]; modified: string[]; deleted: string[] };
  }>;
}

async function handlePush(projectId: string, skillId: string): Promise<ActionResult> {
  try {
    const res = await api.push(projectId, { skillId });
    return { status: "ok", message: `Push ${skillId} 成功`, details: res };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

async function handleUninstall(projectId: string, skillIds: string[]): Promise<ActionResult> {
  try {
    const res = await api.uninstall(projectId, { skillIds, force: false });
    return { status: "ok", message: `Uninstall ${skillIds.join(", ")} 完成`, details: res };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

async function handlePublish(skillId: string): Promise<ActionResult> {
  try {
    const res = await api.publishWorkspaceSkill({ skillId });
    const statusLabel = res.status === "unchanged" ? "内容无变化" : "已创建";
    return { status: "ok", message: `Publish ${skillId}@${res.version} (${statusLabel})`, details: res };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

async function handleInstallPrepare(projectId: string, payload: ActionPayload): Promise<PrepareResult> {
  const skillIds = payload.skillIds ?? (payload.skillId ? [payload.skillId] : []);
  const items = skillIds.map((skillId) => ({
    skillId,
    version: payload.source === "workspace" ? payload.version : undefined
  }));

  const res = await api.installPrepare(projectId, {
    source: payload.source ?? "workspace",
    items
  });

  const conflicts = (res.items ?? [])
    .filter((it) => it.status === "conflict")
    .map((it) => ({
      skillId: it.skillId,
      kind: (it as any).conflict?.kind as "existing" | "drift",
      allowedActions: (it as any).conflict?.allowedActions as AllowedConflictAction[] ?? [],
      driftSummary: (it as any).conflict?.driftSummary as { added: string[]; modified: string[]; deleted: string[] } | undefined
    }));

  return { items: res.items ?? [], conflicts };
}

async function handleInstallApply(
  projectId: string,
  payload: ActionPayload,
  resolutions: Array<{ skillId: string; action: AllowedConflictAction }>
): Promise<ActionResult> {
  try {
    const skillIds = payload.skillIds ?? (payload.skillId ? [payload.skillId] : []);
    const res = await api.installApply(projectId, {
      source: payload.source ?? "workspace",
      items: skillIds.map((skillId) => ({
        skillId,
        version: payload.source === "workspace" ? payload.version : undefined
      })),
      resolutions: resolutions.length > 0 ? resolutions : undefined
    });

    const errors = (res.items ?? []).filter((it) => it.status === "error");
    if (errors.length > 0) {
      return {
        status: "error",
        message: `Install 部分失败: ${errors.map((e) => `${e.skillId}: ${(e as any).error}`).join("; ")}`,
        details: res
      };
    }
    return { status: "ok", message: "Install 完成", details: res };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

async function handleUpgradePrepare(projectId: string, payload: ActionPayload): Promise<PrepareResult> {
  const skillIds = payload.skillIds ?? (payload.skillId ? [payload.skillId] : []);
  const items = skillIds.map((skillId) => ({
    skillId,
    toVersion: payload.source === "workspace" ? payload.version : undefined
  }));

  const res = await api.upgradePrepare(projectId, {
    source: payload.source ?? "workspace",
    items
  });

  const conflicts = (res.items ?? [])
    .filter((it) => it.status === "conflict")
    .map((it) => ({
      skillId: it.skillId,
      kind: (it as any).conflict?.kind as "existing" | "drift",
      allowedActions: (it as any).conflict?.allowedActions as AllowedConflictAction[] ?? [],
      driftSummary: (it as any).conflict?.driftSummary as { added: string[]; modified: string[]; deleted: string[] } | undefined
    }));

  return { items: res.items ?? [], conflicts };
}

async function handleUpgradeApply(
  projectId: string,
  payload: ActionPayload,
  resolutions: Array<{ skillId: string; action: AllowedConflictAction }>
): Promise<ActionResult> {
  try {
    const skillIds = payload.skillIds ?? (payload.skillId ? [payload.skillId] : []);
    const res = await api.upgradeApply(projectId, {
      source: payload.source ?? "workspace",
      items: skillIds.map((skillId) => ({
        skillId,
        toVersion: payload.source === "workspace" ? payload.version : undefined
      })),
      resolutions: resolutions.length > 0 ? resolutions : undefined
    });

    const errors = (res.items ?? []).filter((it) => it.status === "error");
    if (errors.length > 0) {
      return {
        status: "error",
        message: `Upgrade 部分失败: ${errors.map((e) => `${e.skillId}: ${(e as any).error}`).join("; ")}`,
        details: res
      };
    }
    return { status: "ok", message: "Upgrade 完成", details: res };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

export const actionHandlers = {
  execute_push: handlePush,
  execute_uninstall: handleUninstall,
  execute_publish: handlePublish,
  execute_install: { prepare: handleInstallPrepare, apply: handleInstallApply } as const,
  execute_upgrade: { prepare: handleUpgradePrepare, apply: handleUpgradeApply } as const
};