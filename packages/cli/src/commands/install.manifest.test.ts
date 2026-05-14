import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import { describe, expect, it } from "vitest";

import { packDirToTgzFile, SKILL_DECL_FILENAME } from "@beehive-insight/skills-core";
import { runProgram } from "../test-utils/cli.js";
import { withTempDir } from "../test-utils/temp.js";

describe("install command (manifest)", () => {
  it("installs from beehive-manifest when no args provided", async () => {
    await withTempDir(async (dir) => {
      const projectDir = path.join(dir, "project");
      const workspaceDir = path.join(dir, "workspace");
      await fs.mkdir(projectDir, { recursive: true });
      await fs.mkdir(workspaceDir, { recursive: true });

      const pkgDir = path.join(workspaceDir, "packages", "skill-foo");
      await fs.mkdir(pkgDir, { recursive: true });
      await fs.writeFile(path.join(pkgDir, "SKILL.md"), "hello", "utf8");
      await fs.writeFile(path.join(pkgDir, SKILL_DECL_FILENAME), JSON.stringify({ id: "skill-foo", version: "1.2.3", targets: ["trae"] }), "utf8");
      await packDirToTgzFile({ sourceDir: pkgDir, outFile: path.join(workspaceDir, "storage", "skill-foo", "skill-foo@1.2.3.tgz") });

      await fs.writeFile(
        path.join(projectDir, "beehive-manifest.yaml"),
        ['skills:', '  - "skill-foo@1.2.3"', ""].join("\n"),
        "utf8"
      );

      const prev = process.env.BEEHIVESKILLS_WORKSPACE_DIR;
      process.env.BEEHIVESKILLS_WORKSPACE_DIR = workspaceDir;
      try {
        const { createProgram } = await import("../program.js");
        const subDir = path.join(projectDir, "src");
        await fs.mkdir(subDir, { recursive: true });

        const res = await runProgram({ program: createProgram(), cwd: subDir, args: ["install"] });
        expect(res.exitCode).toBe(0);

        const skillDir = path.join(projectDir, ".trae", "skills", "skill-foo");
        await expect(fs.readFile(path.join(skillDir, "SKILL.md"), "utf8")).resolves.toBe("hello");
      } finally {
        if (prev === undefined) delete process.env.BEEHIVESKILLS_WORKSPACE_DIR;
        else process.env.BEEHIVESKILLS_WORKSPACE_DIR = prev;
      }
    });
  }, 20000);
});
