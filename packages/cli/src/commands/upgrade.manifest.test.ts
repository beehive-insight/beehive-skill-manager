import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import { describe, expect, it } from "vitest";

import { buildBaselineFromSkillDir, packDirToTgzFile, SKILL_DECL_FILENAME, SKILL_META_FILENAME, writeSkillMeta } from "@beehive-insight/skills-core";
import { runProgram } from "../test-utils/cli.js";
import { withTempDir } from "../test-utils/temp.js";
import type { BeehiveSkillMeta } from "@beehive-insight/skills-core";

describe("upgrade command (manifest)", () => {
  it("upgrades to manifest version when no args and no --to", async () => {
    await withTempDir(async (dir) => {
      const projectDir = path.join(dir, "project");
      const workspaceDir = path.join(dir, "workspace");
      await fs.mkdir(projectDir, { recursive: true });
      await fs.mkdir(workspaceDir, { recursive: true });

      const pkgDir = path.join(workspaceDir, "packages", "skill-foo");
      await fs.mkdir(pkgDir, { recursive: true });
      await fs.writeFile(path.join(pkgDir, "SKILL.md"), "v=2.0.0", "utf8");
      await fs.writeFile(path.join(pkgDir, SKILL_DECL_FILENAME), JSON.stringify({ id: "skill-foo", version: "2.0.0", targets: ["trae"] }), "utf8");
      await packDirToTgzFile({ sourceDir: pkgDir, outFile: path.join(workspaceDir, "storage", "skill-foo", "skill-foo@2.0.0.tgz") });

      await fs.writeFile(
        path.join(projectDir, "beehive-manifest.yaml"),
        ['skills:', '  - "skill-foo@2.0.0"', ""].join("\n"),
        "utf8"
      );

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

      const prev = process.env.BEEHIVESKILLS_WORKSPACE_DIR;
      process.env.BEEHIVESKILLS_WORKSPACE_DIR = workspaceDir;
      try {
        const { createProgram } = await import("../program.js");
        const subDir = path.join(projectDir, "src");
        await fs.mkdir(subDir, { recursive: true });

        const res = await runProgram({ program: createProgram(), cwd: subDir, args: ["upgrade"] });
        expect(res.exitCode).toBe(0);
        await expect(fs.readFile(path.join(skillDir, "SKILL.md"), "utf8")).resolves.toBe("v=2.0.0");
      } finally {
        if (prev === undefined) delete process.env.BEEHIVESKILLS_WORKSPACE_DIR;
        else process.env.BEEHIVESKILLS_WORKSPACE_DIR = prev;
      }
    });
  }, 20000);
});
