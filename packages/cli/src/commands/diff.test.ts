import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { createProgram } from "../program.js";
import { buildBaselineFromSkillDir, SKILL_META_FILENAME, writeSkillMeta } from "@beehive-insight/skills-core";
import { runProgram } from "../test-utils/cli.js";
import { withTempDir } from "../test-utils/temp.js";
import type { BeehiveSkillMeta } from "@beehive-insight/skills-core";

async function writeProjectConfig(projectDir: string): Promise<void> {
  const p = path.join(projectDir, "beehive-skill-config.yaml");
  const workspaceDir = path.join(projectDir, "workspace");
  await fs.mkdir(workspaceDir, { recursive: true });
  const raw = ["workspace:", `  dir: '${workspaceDir}'`, "install:", "  source:", '    default: "workspace"', ""].join("\n");
  await fs.writeFile(p, raw, "utf8");
}

describe("diff command", () => {
  it("prints file-level diff summary", async () => {
    await withTempDir(async (projectDir) => {
      await writeProjectConfig(projectDir);
      const skillDir = path.join(projectDir, ".trae", "skills", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "hello", "utf8");
      await fs.writeFile(path.join(skillDir, "README.md"), "readme", "utf8");

      const baseline = await buildBaselineFromSkillDir({ skillDir });
      const meta: BeehiveSkillMeta = {
        id: "skill-foo",
        packageName: "@beehive/skill-foo",
        version: "1.2.3",
        target: "trae",
        installedAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
        source: "workspace",
        baseline
      };
      await writeSkillMeta(path.join(skillDir, SKILL_META_FILENAME), meta);

      await fs.writeFile(path.join(skillDir, "SKILL.md"), "changed", "utf8");
      await fs.unlink(path.join(skillDir, "README.md"));
      await fs.writeFile(path.join(skillDir, "notes.txt"), "extra", "utf8");

      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["diff", "skill-foo"] });
      expect(res.exitCode).toBe(0);
      const obj = JSON.parse(res.stdout.trim()) as { drift: boolean; diff?: { added: string[]; modified: string[]; deleted: string[] } };
      expect(obj.drift).toBe(true);
      expect(obj.diff?.modified).toEqual(["SKILL.md"]);
      expect(obj.diff?.deleted).toEqual(["README.md"]);
      expect(obj.diff?.added).toEqual(["notes.txt"]);
    });
  });
});
