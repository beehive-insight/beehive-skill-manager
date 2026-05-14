import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { createProgram } from "../program.js";
import { runProgram } from "../test-utils/cli.js";
import { withTempDir } from "../test-utils/temp.js";

async function writeProjectConfig(projectDir: string, workspaceDir: string): Promise<void> {
  const p = path.join(projectDir, "beehive-skill-config.yaml");
  const raw = ["workspace:", `  dir: '${workspaceDir}'`, "install:", "  source:", '    default: "workspace"', ""].join("\n");
  await fs.writeFile(p, raw, "utf8");
}

describe("create command", () => {
  it("creates skill under workspace/packages by default", async () => {
    await withTempDir(async (dir) => {
      const projectDir = path.join(dir, "project");
      const workspaceDir = path.join(dir, "workspace");
      await fs.mkdir(projectDir, { recursive: true });
      await fs.mkdir(workspaceDir, { recursive: true });
      await writeProjectConfig(projectDir, workspaceDir);

      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["create", "skill-foo", "--version", "1.0.0"] });
      expect(res.exitCode).toBe(0);

      const outDir = path.join(workspaceDir, "packages", "skill-foo");
      await expect(fs.readFile(path.join(outDir, "beehive-skill.json"), "utf8")).resolves.toContain('"id": "skill-foo"');
      await expect(fs.readFile(path.join(outDir, "SKILL.md"), "utf8")).resolves.toContain("# skill-foo");
    });
  });

  it("creates skill under --dir/<skillId>", async () => {
    await withTempDir(async (dir) => {
      const projectDir = path.join(dir, "project");
      const outBase = path.join(dir, "out");
      await fs.mkdir(projectDir, { recursive: true });
      await fs.mkdir(outBase, { recursive: true });

      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["create", "skill-bar", "--dir", outBase] });
      expect(res.exitCode).toBe(0);

      const outDir = path.join(outBase, "skill-bar");
      await expect(fs.readFile(path.join(outDir, "beehive-skill.json"), "utf8")).resolves.toContain('"id": "skill-bar"');
    });
  });
});
