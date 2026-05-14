import type { AllowedConflictAction, PrepareItemResult } from "@beehive-insight/skills-contracts";

export type ConflictRow = {
  skillId: string;
  kind: "existing" | "drift";
  allowedActions: AllowedConflictAction[];
  driftSummary?: { added: string[]; modified: string[]; deleted: string[] };
};

export function collectConflicts(items: PrepareItemResult[]): ConflictRow[] {
  const out: ConflictRow[] = [];
  for (const it of items) {
    if (it.status !== "conflict") continue;
    out.push({
      skillId: it.skillId,
      kind: it.conflict.kind,
      allowedActions: it.conflict.allowedActions,
      driftSummary: it.conflict.driftSummary
    });
  }
  out.sort((a, b) => a.skillId.localeCompare(b.skillId));
  return out;
}
