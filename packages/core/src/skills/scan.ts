import fs from "node:fs/promises";
import path from "node:path";

import type { InstalledSkill } from "../types.js";
import { fileExists } from "../utils/fs.js";
import { SKILL_META_FILENAME } from "./layout.js";
import { readSkillMeta } from "./meta.js";

export type ScanInstalledSkillsError = { skillDir: string; error: unknown };

export async function scanInstalledSkills(
  skillsRootDir: string
): Promise<{ skills: InstalledSkill[]; errors: ScanInstalledSkillsError[] }> {
  if (!(await fileExists(skillsRootDir))) return { skills: [], errors: [] };

  const entries = await fs.readdir(skillsRootDir, { withFileTypes: true });
  const skills: InstalledSkill[] = [];
  const errors: ScanInstalledSkillsError[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(skillsRootDir, entry.name);
    const metaPath = path.join(dir, SKILL_META_FILENAME);
    try {
      const meta = await readSkillMeta(metaPath);
      if (!meta) continue;
      skills.push({ dir, meta });
    } catch (e) {
      errors.push({ skillDir: dir, error: e });
    }
  }

  skills.sort((a, b) => a.meta.id.localeCompare(b.meta.id));
  return { skills, errors };
}
