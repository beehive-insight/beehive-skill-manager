/**
 * projects 特性 push 操作（applyPush）。
 *
 * 来源：原 src/ops/push.ts。
 */
import path from "node:path";

import { getSkillDir, pushManagedFilesToWorkspace, readSkillMeta, SKILL_META_FILENAME } from "@beehive-insight/skills-core";
import type { ApplyResponse, ApplyItemResult, PushRequest } from "@beehive-insight/skills-contracts";

import { loadConfigForProject } from "./common.js";

/** POST /api/projects/:id/push */
export async function applyPush(params: { projectDir: string; req: PushRequest }): Promise<ApplyResponse> {
  const { config, target } = await loadConfigForProject({ projectDir: params.projectDir });
  const workspaceDir = config.workspace?.dir;

  const skillId = typeof params.req.skillId === "string" ? params.req.skillId.trim() : "";
  const items: ApplyItemResult[] = [];
  if (!skillId) return { items: [{ status: "error", skillId: "", error: "skillId 缺失" }] };
  if (!workspaceDir) return { items: [{ status: "error", skillId, error: "workspace.dir 缺失，无法 push" }] };

  try {
    const skillDir = getSkillDir({ projectDir: params.projectDir, target, config, skillId });
    const meta = await readSkillMeta(path.join(skillDir, SKILL_META_FILENAME));
    if (!meta) throw new Error(`缺少 ${SKILL_META_FILENAME}: ${skillDir}`);
    const res = await pushManagedFilesToWorkspace({ workspaceDir, skillDir, meta, overwrite: true });
    items.push({ status: "ok", skillId, message: `files: ${res.copied.length}` });
  } catch (e) {
    items.push({ status: "error", skillId, error: String((e as Error | undefined)?.message ?? e) });
  }

  return { items };
}
