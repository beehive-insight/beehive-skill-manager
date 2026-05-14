import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { createProgram } from "../program.js";
import { buildBaselineFromSkillDir, readDirSkillDecl, SKILL_META_FILENAME, writeSkillMeta } from "@beehive-insight/skills-core";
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

describe("status command", () => {
  it("prints json status for a skill", async () => {
    await withTempDir(async (projectDir) => {
      await writeProjectConfig(projectDir);
      const workspaceSkillDir = path.join(projectDir, "workspace", "packages", "skill-foo");
      await fs.mkdir(workspaceSkillDir, { recursive: true });
      await fs.writeFile(
        path.join(workspaceSkillDir, "beehive-skill.json"),
        JSON.stringify({ id: "skill-foo", version: "1.2.3", targets: ["trae"] }, null, 2),
        "utf8"
      );
      await fs.writeFile(path.join(workspaceSkillDir, "SKILL.md"), "hello", "utf8");
      const workspaceBaseline = await buildBaselineFromSkillDir({ skillDir: workspaceSkillDir });
      await fs.writeFile(
        path.join(workspaceSkillDir, "beehive-skill.json"),
        JSON.stringify(
          {
            id: "skill-foo",
            version: "1.2.3",
            targets: ["trae"],
            updatedAt: "2026-02-01T00:00:00.000Z",
            contentHash: workspaceBaseline.contentHash
          },
          null,
          2
        ),
        "utf8"
      );

      const skillDir = path.join(projectDir, ".trae", "skills", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "hello", "utf8");
      await fs.writeFile(
        path.join(skillDir, "beehive-skill.json"),
        JSON.stringify(await readDirSkillDecl({ rootDir: path.join(projectDir, "workspace", "packages"), skillId: "skill-foo" }), null, 2),
        "utf8"
      );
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

      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["status", "skill-foo"] });
      expect(res.exitCode).toBe(0);
      const obj = JSON.parse(res.stdout.trim()) as { id: string; drift: boolean; workspaceSyncStatus: string };
      expect(obj.id).toBe("skill-foo");
      expect(obj.drift).toBe(false);
      expect(obj.workspaceSyncStatus).toBe("synced");
    });
  });

  it("returns error when skill not found", async () => {
    await withTempDir(async (projectDir) => {
      await writeProjectConfig(projectDir);
      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["status", "nope"] });
      expect(res.exitCode).toBe(1);
      expect(res.stderr).toMatch(/未找到 skill/);
    });
  });
});
