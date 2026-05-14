import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { createProgram } from "../program.js";
import { runProgram } from "../test-utils/cli.js";
import { withTempDir } from "../test-utils/temp.js";

describe("doctor command", () => {
  it("prints install source and workspace checks", async () => {
    await withTempDir(async (projectDir) => {
      const workspaceDir = path.join(projectDir, "workspace");
      await fs.mkdir(workspaceDir, { recursive: true });
      const cfgPath = path.join(projectDir, "beehive-skill-config.yaml");
      await fs.writeFile(
        cfgPath,
        ["workspace:", `  dir: '${workspaceDir}'`, "install:", "  source:", '    default: "workspace"', ""].join("\n"),
        "utf8"
      );

      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["doctor"] });
      expect(res.exitCode).toBe(0);
      expect(res.stdout).toMatch(/install\.source\.default: workspace/);
      expect(res.stdout).toMatch(/workspace 可写:/);
      expect(res.stdout).toMatch(/OK/);
    });
  }, 20000);
});
