import fs from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { buildBaselineFromSkillDir, SKILL_DECL_FILENAME, SKILL_META_FILENAME, writeSkillMeta } from "@beehive-insight/skills-core";
import { runProgram } from "../test-utils/cli.js";
import { withTempDir } from "../test-utils/temp.js";
import type { BeehiveSkillMeta } from "@beehive-insight/skills-core";

async function writeProjectConfig(projectDir: string, extra?: string[]): Promise<string> {
  const workspaceDir = path.join(projectDir, "workspace");
  await fs.mkdir(workspaceDir, { recursive: true });
  const p = path.join(projectDir, "beehive-skill-config.yaml");
  const raw = ["workspace:", `  dir: '${workspaceDir}'`, "install:", "  source:", '    default: "workspace"', ...(extra ?? []), ""].join("\n");
  await fs.writeFile(p, raw, "utf8");
  return workspaceDir;
}

async function writeWorkspacePackage(params: {
  workspaceDir: string;
  skillId: string;
  version: string;
  content: string;
}): Promise<void> {
  const pkgDir = path.join(params.workspaceDir, "packages", params.skillId);
  await fs.mkdir(pkgDir, { recursive: true });
  await fs.writeFile(path.join(pkgDir, "SKILL.md"), params.content, "utf8");
  await fs.writeFile(
    path.join(pkgDir, SKILL_DECL_FILENAME),
    JSON.stringify({ id: params.skillId, version: params.version, targets: ["trae"] }, null, 2),
    "utf8"
  );
}

describe("upgrade command", () => {
  it("upgrades a non-drift skill to target version", async () => {
    await withTempDir(async (projectDir) => {
      const workspaceDir = await writeProjectConfig(projectDir);
      const { createProgram } = await import("../program.js");

      await writeWorkspacePackage({ workspaceDir, skillId: "skill-foo", version: "2.0.0", content: "v=2.0.0" });
      const pub = await runProgram({ program: createProgram(), cwd: projectDir, args: ["publish", "skill-foo"] });
      expect(pub.exitCode).toBe(0);

      const skillDir = path.join(projectDir, ".trae", "skills", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "v=1.0.0", "utf8");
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

      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["upgrade", "skill-foo", "--to", "2.0.0"] });
      expect(res.exitCode).toBe(0);
      await expect(fs.readFile(path.join(skillDir, "SKILL.md"), "utf8")).resolves.toBe("v=2.0.0");
      const meta2 = JSON.parse(await fs.readFile(path.join(skillDir, SKILL_META_FILENAME), "utf8")) as { version: string };
      expect(meta2.version).toBe("2.0.0");
    });
  }, 20000);

  it("fails on drift when onDrift=fail", async () => {
    await withTempDir(async (projectDir) => {
      const workspaceDir = await writeProjectConfig(projectDir, ["  strategy:", '    onDrift: "fail"']);
      const { createProgram } = await import("../program.js");

      await writeWorkspacePackage({ workspaceDir, skillId: "skill-foo", version: "2.0.0", content: "v=2.0.0" });
      const pub = await runProgram({ program: createProgram(), cwd: projectDir, args: ["publish", "skill-foo"] });
      expect(pub.exitCode).toBe(0);

      const skillDir = path.join(projectDir, ".trae", "skills", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "v=1.0.0", "utf8");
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
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "changed", "utf8");

      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["upgrade", "skill-foo", "--to", "2.0.0"] });
      expect(res.exitCode).toBe(1);
      await expect(fs.readFile(path.join(skillDir, "SKILL.md"), "utf8")).resolves.toBe("changed");
    });
  }, 20000);

  it("upgrades all skills with --all", async () => {
    await withTempDir(async (projectDir) => {
      const workspaceDir = await writeProjectConfig(projectDir);
      const { createProgram } = await import("../program.js");

      for (const id of ["skill-a", "skill-b"]) {
        await writeWorkspacePackage({ workspaceDir, skillId: id, version: "2.0.0", content: "v=2.0.0" });
      }
      const pub = await runProgram({ program: createProgram(), cwd: projectDir, args: ["publish", "skill-a", "skill-b"] });
      expect(pub.exitCode).toBe(0);

      for (const id of ["skill-a", "skill-b"]) {
        const dir = path.join(projectDir, ".trae", "skills", id);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, "SKILL.md"), `v=1.0.0`, "utf8");
        const baseline = await buildBaselineFromSkillDir({ skillDir: dir });
        const meta: BeehiveSkillMeta = {
          id,
          packageName: `@beehive/${id}`,
          version: "1.0.0",
          target: "trae",
          installedAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
          source: "workspace",
          baseline
        };
        await writeSkillMeta(path.join(dir, SKILL_META_FILENAME), meta);
      }

      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["upgrade", "--all", "--to", "2.0.0"] });
      expect(res.exitCode).toBe(0);
      await expect(fs.readFile(path.join(projectDir, ".trae", "skills", "skill-a", "SKILL.md"), "utf8")).resolves.toBe("v=2.0.0");
      await expect(fs.readFile(path.join(projectDir, ".trae", "skills", "skill-b", "SKILL.md"), "utf8")).resolves.toBe("v=2.0.0");
    });
  }, 20000);
});
