import fs from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { buildBaselineFromSkillDir, SKILL_DECL_FILENAME, SKILL_META_FILENAME, writeSkillMeta } from "@beehive-insight/skills-core";
import { runProgram } from "../test-utils/cli.js";
import { withTempDir } from "../test-utils/temp.js";
import type { BeehiveSkillMeta } from "@beehive-insight/skills-core";

async function writeProjectConfig(projectDir: string, workspaceDir: string, extra?: string[]): Promise<void> {
  const p = path.join(projectDir, "beehive-skill-config.yaml");
  const raw = ["workspace:", `  dir: '${workspaceDir}'`, "install:", "  source:", '    default: "workspace"', ...(extra ?? []), ""].join("\n");
  await fs.writeFile(p, raw, "utf8");
}

async function writeWorkspacePackage(params: { workspaceDir: string; skillId: string; version: string; content: string }): Promise<void> {
  const pkgDir = path.join(params.workspaceDir, "packages", params.skillId);
  await fs.mkdir(pkgDir, { recursive: true });
  await fs.writeFile(path.join(pkgDir, "SKILL.md"), params.content, "utf8");
  await fs.writeFile(
    path.join(pkgDir, SKILL_DECL_FILENAME),
    JSON.stringify({ id: params.skillId, version: params.version, targets: ["trae"] }, null, 2),
    "utf8"
  );
}

describe("install command", () => {
  it("installs into .trae/skills/<id> and writes meta", async () => {
    await withTempDir(async (projectDir) => {
      const workspaceDir = path.join(projectDir, "workspace");
      await fs.mkdir(workspaceDir, { recursive: true });
      await writeWorkspacePackage({ workspaceDir, skillId: "skill-foo", version: "1.2.3", content: "hello" });

      await writeProjectConfig(projectDir, workspaceDir);
      const { createProgram } = await import("../program.js");

      const pub = await runProgram({ program: createProgram(), cwd: projectDir, args: ["publish", "skill-foo"] });
      expect(pub.exitCode).toBe(0);

      const res = await runProgram({
        program: createProgram(),
        cwd: projectDir,
        args: ["install", "@beehive/skill-foo@1.2.3"]
      });

      expect(res.exitCode).toBe(0);
      const skillDir = path.join(projectDir, ".trae", "skills", "skill-foo");
      await expect(fs.readFile(path.join(skillDir, "SKILL.md"), "utf8")).resolves.toBe("hello");
      const declRaw = await fs.readFile(path.join(skillDir, SKILL_DECL_FILENAME), "utf8");
      expect(declRaw).not.toContain("installedAt");

      const metaRaw = await fs.readFile(path.join(skillDir, SKILL_META_FILENAME), "utf8");
      const meta = JSON.parse(metaRaw) as { id: string; version: string; baseline?: { files?: Array<{ path: string }> } };
      expect(meta.id).toBe("skill-foo");
      expect(meta.version).toBe("1.2.3");
      expect(meta.baseline?.files?.map((f) => f.path)).toEqual([SKILL_DECL_FILENAME, "SKILL.md"]);
    });
  }, 20000);

  it("fails when storage artifact missing", async () => {
    await withTempDir(async (projectDir) => {
      const workspaceDir = path.join(projectDir, "workspace");
      await fs.mkdir(workspaceDir, { recursive: true });
      await writeWorkspacePackage({ workspaceDir, skillId: "skill-foo", version: "1.2.3", content: "hello" });

      await writeProjectConfig(projectDir, workspaceDir);
      const { createProgram } = await import("../program.js");

      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["install", "@beehive/skill-foo@1.2.3"] });
      expect(res.exitCode).toBe(1);
      expect(res.stderr).toContain("workspace storage 产物不存在");
    });
  }, 20000);

  it("fails on drift when onDrift=fail", async () => {
    await withTempDir(async (projectDir) => {
      const workspaceDir = path.join(projectDir, "workspace");
      await fs.mkdir(workspaceDir, { recursive: true });
      await writeWorkspacePackage({ workspaceDir, skillId: "skill-foo", version: "1.2.3", content: "hello" });

      await writeProjectConfig(projectDir, workspaceDir, ["  strategy:", '    onDrift: "fail"']);
      const { createProgram } = await import("../program.js");

      const pub = await runProgram({ program: createProgram(), cwd: projectDir, args: ["publish", "skill-foo"] });
      expect(pub.exitCode).toBe(0);

      const skillDir = path.join(projectDir, ".trae", "skills", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "hello", "utf8");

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

      const res = await runProgram({
        program: createProgram(),
        cwd: projectDir,
        args: ["install", "@beehive/skill-foo@1.2.3"]
      });

      expect(res.exitCode).toBe(1);
      await expect(fs.readFile(path.join(skillDir, "SKILL.md"), "utf8")).resolves.toBe("changed");
    });
  }, 20000);
});
