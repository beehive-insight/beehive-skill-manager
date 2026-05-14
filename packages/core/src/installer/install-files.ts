import path from "node:path";

import type { BeehiveSkillMeta, BeehiveSkillSource, Config, SkillArtifact } from "../types.js";
import { buildBaselineFromSkillDir } from "../skills/baseline.js";
import { getSkillDir, getSkillIdFromPackageName, SKILL_META_FILENAME } from "../skills/layout.js";
import { writeSkillMeta } from "../skills/meta.js";
import { copyDir, ensureDir, fileExists } from "../utils/fs.js";

export async function installFilesFromExtractedDir(params: {
  extractedDir: string;
  projectDir: string;
  target: string;
  config: Config;
  skillId?: string;
  packageName?: string;
  version: string;
  source: BeehiveSkillSource;
  artifact?: SkillArtifact;
}): Promise<{ skillDir: string; meta: BeehiveSkillMeta }> {
  const skillId = params.skillId ?? (params.packageName ? getSkillIdFromPackageName(params.packageName) : undefined);
  if (!skillId) throw new Error("skillId 缺失");
  const skillDir = getSkillDir({ projectDir: params.projectDir, target: params.target, config: params.config, skillId });

  if (await fileExists(skillDir)) throw new Error(`目标目录已存在: ${skillDir}`);

  await ensureDir(skillDir);
  await copyDir(params.extractedDir, skillDir, { overwrite: true });

  const baseline = await buildBaselineFromSkillDir({ skillDir });
  const meta: BeehiveSkillMeta = {
    id: skillId,
    ...(params.packageName ? { packageName: params.packageName } : {}),
    version: params.version,
    target: params.target,
    installedAt: new Date().toISOString(),
    source: params.source,
    ...(params.artifact ? { artifact: params.artifact } : {}),
    baseline
  };

  const metaPath = path.join(skillDir, SKILL_META_FILENAME);
  await writeSkillMeta(metaPath, meta);

  return { skillDir, meta };
}
