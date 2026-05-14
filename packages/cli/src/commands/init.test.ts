import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { describe, expect, it } from "vitest";

import { createProgram } from "../program.js";
import { runProgram } from "../test-utils/cli.js";
import { withTempDir } from "../test-utils/temp.js";

describe("init command", () => {
  it("writes project config by default", async () => {
    await withTempDir(async (projectDir) => {
      const workspaceDir = path.join(projectDir, "workspace");
      await fs.mkdir(workspaceDir, { recursive: true });

      const res = await runProgram({
        program: createProgram(),
        cwd: projectDir,
        args: ["init", "--yes", "--workspace-dir", workspaceDir]
      });
      expect(res.exitCode).toBe(0);

      const cfgPath = path.join(projectDir, "beehive-skill-config.yaml");
      const raw = await fs.readFile(cfgPath, "utf8");
      expect(raw).toContain("workspace:");
    });
  });

  it("writes user config when --user", async () => {
    await withTempDir(async (dir) => {
      const projectDir = path.join(dir, "project");
      const homeDir = path.join(dir, "home");
      const workspaceDir = path.join(dir, "workspace");
      await fs.mkdir(projectDir, { recursive: true });
      await fs.mkdir(homeDir, { recursive: true });
      await fs.mkdir(workspaceDir, { recursive: true });

      const prev = process.env.USERPROFILE;
      process.env.USERPROFILE = homeDir;
      try {
        const res = await runProgram({
          program: createProgram(),
          cwd: projectDir,
          args: ["init", "--yes", "--user", "--workspace-dir", workspaceDir]
        });
        expect(res.exitCode).toBe(0);

        const userCfg = path.join(homeDir, ".beehive-skill-config.yaml");
        const raw = await fs.readFile(userCfg, "utf8");
        expect(raw).toContain("workspace:");
        await expect(fs.access(path.join(projectDir, "beehive-skill-config.yaml"))).rejects.toBeTruthy();
      } finally {
        if (prev === undefined) delete process.env.USERPROFILE;
        else process.env.USERPROFILE = prev;
      }
    });
  });
});

