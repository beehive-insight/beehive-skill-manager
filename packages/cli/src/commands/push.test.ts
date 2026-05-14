import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { createProgram } from "../program.js";
import { buildBaselineFromSkillDir, readDirSkillDecl, SKILL_DECL_FILENAME, SKILL_META_FILENAME, writeSkillMeta } from "@beehive-insight/skills-core";
import { runProgram } from "../test-utils/cli.js";
import { withTempDir } from "../test-utils/temp.js";
import type { BeehiveSkillMeta } from "@beehive-insight/skills-core";
import { getWorkspacePackageSkillDir } from "@beehive-insight/skills-core";

async function writeProjectConfig(projectDir: string, workspaceDir: string): Promise<void> {
  const p = path.join(projectDir, "beehive-skill-config.yaml");
  const raw = ["workspace:", `  dir: '${workspaceDir}'`, "install:", "  source:", '    default: "workspace"', ""].join("\n");
  await fs.writeFile(p, raw, "utf8");
}

describe("push command", () => {
  it("pushes managed files to workspace and excludes tool/unmanaged (backward compat, no files field)", async () => {
    await withTempDir(async (dir) => {
      const projectDir = path.join(dir, "project");
      const workspaceDir = path.join(dir, "workspace");
      await fs.mkdir(projectDir, { recursive: true });
      await fs.mkdir(workspaceDir, { recursive: true });
      await writeProjectConfig(projectDir, workspaceDir);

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
      await fs.writeFile(path.join(skillDir, "notes.txt"), "unmanaged", "utf8");

      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["push", "skill-foo", "--yes"] });
      if (res.exitCode !== 0) throw new Error(res.stderr || res.stdout);

      const targetDir = getWorkspacePackageSkillDir({ workspaceDir, skillId: "skill-foo" });
      await expect(fs.readFile(path.join(targetDir, "SKILL.md"), "utf8")).resolves.toBe("managed");
      await expect(fs.access(path.join(targetDir, "SKILL.local.md"))).rejects.toBeTruthy();
      await expect(fs.access(path.join(targetDir, "notes.txt"))).rejects.toBeTruthy();
    });
  });

  it("pushes only forced + declared files when beehive-skill.json has files field", async () => {
    await withTempDir(async (dir) => {
      const projectDir = path.join(dir, "project");
      const workspaceDir = path.join(dir, "workspace");
      await fs.mkdir(projectDir, { recursive: true });
      await fs.mkdir(workspaceDir, { recursive: true });
      await writeProjectConfig(projectDir, workspaceDir);

      const skillDir = path.join(projectDir, ".trae", "skills", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "managed", "utf8");
      await fs.writeFile(path.join(skillDir, "notes.txt"), "should be pushed", "utf8");
      await fs.writeFile(path.join(skillDir, "extra.txt"), "should NOT be pushed", "utf8");
      await fs.writeFile(path.join(skillDir, SKILL_DECL_FILENAME), JSON.stringify({ id: "skill-foo", version: "1.0.0", targets: ["trae"], files: ["notes.txt"] }), "utf8");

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

      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["push", "skill-foo", "--yes"] });
      if (res.exitCode !== 0) throw new Error(res.stderr || res.stdout);

      const targetDir = getWorkspacePackageSkillDir({ workspaceDir, skillId: "skill-foo" });
      await expect(fs.readFile(path.join(targetDir, "SKILL.md"), "utf8")).resolves.toBe("managed");
      await expect(fs.readFile(path.join(targetDir, "notes.txt"), "utf8")).resolves.toBe("should be pushed");
      await expect(fs.readFile(path.join(targetDir, SKILL_DECL_FILENAME), "utf8")).resolves.toContain("skill-foo");
      await expect(fs.access(path.join(targetDir, "extra.txt"))).rejects.toBeTruthy();

      const decl = await readDirSkillDecl({ rootDir: path.join(workspaceDir, "packages"), skillId: "skill-foo" });
      expect(typeof decl.updatedAt).toBe("string");
      expect(decl.contentHash).toBe(meta.baseline?.contentHash);
    });
  });

  it("pushes only forced files when files field is empty array", async () => {
    await withTempDir(async (dir) => {
      const projectDir = path.join(dir, "project");
      const workspaceDir = path.join(dir, "workspace");
      await fs.mkdir(projectDir, { recursive: true });
      await fs.mkdir(workspaceDir, { recursive: true });
      await writeProjectConfig(projectDir, workspaceDir);

      const skillDir = path.join(projectDir, ".trae", "skills", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "managed", "utf8");
      await fs.writeFile(path.join(skillDir, "extra.txt"), "should NOT be pushed", "utf8");
      await fs.writeFile(path.join(skillDir, SKILL_DECL_FILENAME), JSON.stringify({ id: "skill-foo", version: "1.0.0", targets: ["trae"], files: [] }), "utf8");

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

      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["push", "skill-foo", "--yes"] });
      if (res.exitCode !== 0) throw new Error(res.stderr || res.stdout);

      const targetDir = getWorkspacePackageSkillDir({ workspaceDir, skillId: "skill-foo" });
      await expect(fs.readFile(path.join(targetDir, "SKILL.md"), "utf8")).resolves.toBe("managed");
      await expect(fs.readFile(path.join(targetDir, SKILL_DECL_FILENAME), "utf8")).resolves.toContain("skill-foo");
      await expect(fs.access(path.join(targetDir, "extra.txt"))).rejects.toBeTruthy();
    });
  });
});
