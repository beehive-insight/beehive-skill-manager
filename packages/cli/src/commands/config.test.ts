import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { createProgram } from "../program.js";
import { runProgram } from "../test-utils/cli.js";
import { withTempDir } from "../test-utils/temp.js";
import process from "node:process";

describe("config command", () => {
  it("config list includes source=cli for --source override", async () => {
    await withTempDir(async (projectDir) => {
      const cfgPath = path.join(projectDir, "beehive-skill-config.yaml");
      await fs.writeFile(cfgPath, "", "utf8");

      const res = await runProgram({
        program: createProgram(),
        cwd: projectDir,
        args: ["config", "list", "--source", "dir"]
      });

      expect(res.exitCode).toBe(0);
      const lines = res.stdout.trim().split("\n").filter(Boolean);
      const entries = lines.map((l) => JSON.parse(l) as { key: string; source: string; value: unknown; raw: unknown });
      const item = entries.find((e) => e.key === "install.source.default");
      expect(item?.source).toBe("cli");
      expect(item?.value).toBe("dir");
      expect(item?.raw).toBe("dir");
    });
  });

  it("config get returns error for missing key", async () => {
    await withTempDir(async (projectDir) => {
      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["config", "get", "nope.key"] });
      expect(res.exitCode).toBe(1);
    });
  });

  it("config paths prints user/project paths", async () => {
    await withTempDir(async (dir) => {
      const projectDir = path.join(dir, "project");
      const homeDir = path.join(dir, "home");
      await fs.mkdir(projectDir, { recursive: true });
      await fs.mkdir(homeDir, { recursive: true });

      const prev = process.env.USERPROFILE;
      process.env.USERPROFILE = homeDir;
      try {
        const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["config", "paths"] });
        expect(res.exitCode).toBe(0);
        const obj = JSON.parse(res.stdout.trim()) as { userConfigPath: string; projectConfigPath: string };
        expect(obj.userConfigPath).toContain(".beehive-skill-config.yaml");
        expect(obj.projectConfigPath).toContain("beehive-skill-config.yaml");
      } finally {
        if (prev === undefined) delete process.env.USERPROFILE;
        else process.env.USERPROFILE = prev;
      }
    });
  });
});
