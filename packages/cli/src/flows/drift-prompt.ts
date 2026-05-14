import process from "node:process";

import { isCancel, select } from "@clack/prompts";

import type { DriftDiff, DriftResult } from "@beehive-insight/skills-core";

export type DriftPromptAction = "abort" | "discard" | "backup" | "push";

export type PromptTarget = "existing" | "drift";

function summarizeDiff(diff: DriftDiff | undefined): string {
  if (!diff) return "";
  const parts: string[] = [];
  if (diff.added.length) parts.push(`added=${diff.added.length}`);
  if (diff.modified.length) parts.push(`modified=${diff.modified.length}`);
  if (diff.deleted.length) parts.push(`deleted=${diff.deleted.length}`);
  return parts.join(", ");
}

export async function promptDriftAction(params: {
  skillId: string;
  skillDir: string;
  target: PromptTarget;
  drift: DriftResult;
  allowBackup: boolean;
  allowDiscard: boolean;
  allowPush: boolean;
  ask?: (question: string) => Promise<string>;
}): Promise<DriftPromptAction> {
  const diffSummary = summarizeDiff(params.drift.diff);
  const header =
    params.target === "drift"
      ? `检测到 drift: ${params.skillId} (${params.skillDir})${diffSummary ? ` ${diffSummary}` : ""}`
      : `目录已存在: ${params.skillId} (${params.skillDir})`;

  const lines: string[] = [header, "请选择操作："];
  lines.push("  a) Abort");
  if (params.allowDiscard) lines.push("  d) Discard (删除目录后重新安装)");
  if (params.allowBackup) lines.push("  b) Backup (备份目录后重新安装)");
  if (params.allowPush) lines.push("  p) Push (同步到 workspace 真源)");

  const question = `${lines.join("\n")}\n> `;

  if (params.ask) {
    const raw = (await params.ask(question)).trim().toLowerCase();
    return parseAction(raw, params);
  }

  if (!process.stdin.isTTY) throw new Error("当前环境非交互终端，无法选择 drift 操作。请使用 onDrift=fail 或通过命令行参数跳过交互。");

  const options: Array<{ label: string; value: DriftPromptAction }> = [{ label: "Abort", value: "abort" }];
  if (params.allowDiscard) options.push({ label: "Discard (删除目录后重新安装)", value: "discard" });
  if (params.allowBackup) options.push({ label: "Backup (备份目录后重新安装)", value: "backup" });
  if (params.allowPush) options.push({ label: "Push (同步到 workspace 真源)", value: "push" });

  const res = await select({ message: header, options });
  if (isCancel(res)) return "abort";
  return res;
}

function parseAction(raw: string, params: { allowBackup: boolean; allowDiscard: boolean; allowPush: boolean }): DriftPromptAction {
  if (raw === "a" || raw === "abort") return "abort";
  if ((raw === "d" || raw === "discard") && params.allowDiscard) return "discard";
  if ((raw === "b" || raw === "backup") && params.allowBackup) return "backup";
  if ((raw === "p" || raw === "push") && params.allowPush) return "push";
  throw new Error("无效选择");
}
