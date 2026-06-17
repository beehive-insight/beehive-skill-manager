/**
 * projects 特性 uninstall 操作（applyUninstall）。
 *
 * 来源：原 src/ops/uninstall.ts。
 */
import path from "node:path";

import { getSkillDir, readSkillMeta, SKILL_META_FILENAME, uninstallSkillDir, updateProjectStateFromDisk } from "@beehive-insight/skills-core";
import type { ApplyItemResult, ApplyResponse, UninstallRequest } from "@beehive-insight/skills-contracts";

import { loadConfigForProject } from "./common.js";

/** POST /api/projects/:id/uninstall */
export async function applyUninstall(params: { projectDir: string; req: UninstallRequest }): Promise<ApplyResponse> {
  const { config, target } = await loadConfigForProject({ projectDir: params.projectDir });
  const force = Boolean(params.req.force);

  const items: ApplyItemResult[] = [];
  for (const raw of params.req.skillIds ?? []) {
    const skillId = typeof raw === "string" ? raw.trim() : "";
    if (!skillId) {
      items.push({ status: "error", skillId: "", error: "skillId 缺失" });
      continue;
    }
    try {
      const skillDir = getSkillDir({ projectDir: params.projectDir, target, config, skillId });
      const meta = await readSkillMeta(path.join(skillDir, SKILL_META_FILENAME));
      if (!meta) throw new Error(`缺少 ${SKILL_META_FILENAME}: ${skillDir}`);

      const res = await uninstallSkillDir({ skillDir, meta, force });
      const stateRes = await updateProjectStateFromDisk({ projectDir: params.projectDir, target, config });
      if (stateRes.errors.length) throw new Error("state 写入时无法读取部分 meta");

      items.push({ status: "ok", skillId, message: res.unmanaged.length ? `发现 unmanaged files: ${res.unmanaged.length}` : undefined });
    } catch (e) {
      items.push({ status: "error", skillId, error: String((e as Error | undefined)?.message ?? e) });
    }
  }
  return { items };
}
