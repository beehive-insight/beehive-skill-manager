import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { createProgram } from "../program.js";
import { buildBaselineFromSkillDir, SKILL_META_FILENAME, writeSkillMeta } from "@beehive-insight/skills-core";
import { withTempDir } from "../test-utils/temp.js";
import { runProgram } from "../test-utils/cli.js";
import type { BeehiveSkillMeta } from "@beehive-insight/skills-core";

async function writeProjectConfig(projectDir: string, workspaceDir: string): Promise<void> {
  const p = path.join(projectDir, "beehive-skill-config.yaml");
  const raw = [
    "workspace:",
    `  dir: '${workspaceDir}'`,
    "install:",
    "  source:",
    '    default: "workspace"',
    ""
  ].join("\n");
  await fs.writeFile(p, raw, "utf8");
}

describe("list command", () => {
  it("prints nothing when no skills installed", async () => {
    await withTempDir(async (projectDir) => {
      const workspaceDir = path.join(projectDir, "workspace");
      await fs.mkdir(workspaceDir, { recursive: true });
      await writeProjectConfig(projectDir, workspaceDir);
      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["list"] });
      expect(res.exitCode).toBe(0);
      expect(res.stdout.trim()).toBe("");
    });
  });

  it("lists skills with drift and reports invalid meta as error", async () => {
    await withTempDir(async (projectDir) => {
      const workspaceDir = path.join(projectDir, "workspace");
      await fs.mkdir(workspaceDir, { recursive: true });
      await writeProjectConfig(projectDir, workspaceDir);
      const skillsRoot = path.join(projectDir, ".trae", "skills");

      const fooDir = path.join(skillsRoot, "skill-foo");
      await fs.mkdir(fooDir, { recursive: true });
      await fs.writeFile(path.join(fooDir, "SKILL.md"), "hello", "utf8");
      const fooBaseline = await buildBaselineFromSkillDir({ skillDir: fooDir });
      const fooMeta: BeehiveSkillMeta = {
        id: "skill-foo",
        packageName: "@beehive/skill-foo",
        version: "1.2.3",
        target: "trae",
        installedAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
        source: "workspace",
        baseline: fooBaseline
      };
      await writeSkillMeta(path.join(fooDir, SKILL_META_FILENAME), fooMeta);
      await fs.writeFile(path.join(fooDir, "SKILL.md"), "changed", "utf8");

      const barDir = path.join(skillsRoot, "skill-bar");
      await fs.mkdir(barDir, { recursive: true });
      await fs.writeFile(path.join(barDir, "SKILL.md"), "ok", "utf8");
      const barBaseline = await buildBaselineFromSkillDir({ skillDir: barDir });
      const barMeta: BeehiveSkillMeta = {
        id: "skill-bar",
        packageName: "@beehive/skill-bar",
        version: "1.2.3",
        target: "trae",
        installedAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
        source: "unknown",
        baseline: barBaseline
      };
      await writeSkillMeta(path.join(barDir, SKILL_META_FILENAME), barMeta);

      const badDir = path.join(skillsRoot, "skill-bad");
      await fs.mkdir(badDir, { recursive: true });
      await fs.writeFile(path.join(badDir, SKILL_META_FILENAME), "{", "utf8");

      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["list"] });
      expect(res.exitCode).toBe(1);
      expect(res.stderr).toMatch(/无法读取 meta/);

      const lines = res.stdout.trim().split("\n");
      expect(lines).toEqual(["skill-bar\t1.2.3\ttrae\tfalse", "skill-foo\t1.2.3\ttrae\ttrue"]);
    });
  });
});
