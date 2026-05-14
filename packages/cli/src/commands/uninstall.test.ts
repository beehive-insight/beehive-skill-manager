import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { createProgram } from "../program.js";
import { buildBaselineFromSkillDir, SKILL_META_FILENAME, writeSkillMeta } from "@beehive-insight/skills-core";
import { runProgram } from "../test-utils/cli.js";
import { withTempDir } from "../test-utils/temp.js";
import type { BeehiveSkillMeta } from "@beehive-insight/skills-core";

async function writeProjectConfig(projectDir: string, extra?: string[]): Promise<void> {
  const p = path.join(projectDir, "beehive-skill-config.yaml");
  const workspaceDir = path.join(projectDir, "workspace");
  await fs.mkdir(workspaceDir, { recursive: true });
  const raw = ["workspace:", `  dir: '${workspaceDir}'`, "install:", "  source:", '    default: "workspace"', ...(extra ?? []), ""].join("\n");
  await fs.writeFile(p, raw, "utf8");
}

describe("uninstall command", () => {
  it("removes managed+tool files and deletes dir when no unmanaged", async () => {
    await withTempDir(async (projectDir) => {
      await writeProjectConfig(projectDir);
      const skillDir = path.join(projectDir, ".trae", "skills", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "managed", "utf8");

      const baseline = await buildBaselineFromSkillDir({ skillDir });
      const meta: BeehiveSkillMeta = {
        id: "skill-foo",
        packageName: "@beehive/skill-foo",
        version: "1.0.0",
        target: "trae",
        installedAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
        source: "workspace",
        baseline
      };
      await writeSkillMeta(path.join(skillDir, SKILL_META_FILENAME), meta);
      await fs.writeFile(path.join(skillDir, "SKILL.local.md"), "tool", "utf8");

      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["uninstall", "skill-foo"] });
      expect(res.exitCode).toBe(0);
      await expect(fs.access(skillDir)).rejects.toBeTruthy();
    });
  }, 20000);

  it("refuses when unmanaged exists unless --force", async () => {
    await withTempDir(async (projectDir) => {
      await writeProjectConfig(projectDir);
      const skillDir = path.join(projectDir, ".trae", "skills", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "managed", "utf8");

      const baseline = await buildBaselineFromSkillDir({ skillDir });
      const meta: BeehiveSkillMeta = {
        id: "skill-foo",
        packageName: "@beehive/skill-foo",
        version: "1.0.0",
        target: "trae",
        installedAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
        source: "workspace",
        baseline
      };
      await writeSkillMeta(path.join(skillDir, SKILL_META_FILENAME), meta);
      await fs.writeFile(path.join(skillDir, "notes.txt"), "unmanaged", "utf8");

      const res1 = await runProgram({ program: createProgram(), cwd: projectDir, args: ["uninstall", "skill-foo"] });
      expect(res1.exitCode).toBe(1);
      await expect(fs.readFile(path.join(skillDir, "SKILL.md"), "utf8")).resolves.toBe("managed");

      const res2 = await runProgram({ program: createProgram(), cwd: projectDir, args: ["uninstall", "skill-foo", "--force"] });
      expect(res2.exitCode).toBe(0);
      await expect(fs.access(path.join(skillDir, "notes.txt"))).resolves.toBeUndefined();
      await expect(fs.access(path.join(skillDir, "SKILL.md"))).rejects.toBeTruthy();
      await expect(fs.access(path.join(skillDir, SKILL_META_FILENAME))).rejects.toBeTruthy();
    });
  }, 20000);

  it("is idempotent when skill dir missing", async () => {
    await withTempDir(async (projectDir) => {
      await writeProjectConfig(projectDir);
      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["uninstall", "skill-foo"] });
      expect(res.exitCode).toBe(0);
    });
  }, 20000);
});
