import fs from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { createProgram } from "../program.js";
import { runProgram } from "../test-utils/cli.js";
import { withTempDir } from "../test-utils/temp.js";
import { readProjectState } from "./state.js";

async function writeProjectConfig(projectDir: string, workspaceDir: string): Promise<void> {
  const p = path.join(projectDir, "beehive-skill-config.yaml");
  const raw = ["workspace:", `  dir: '${workspaceDir}'`, "install:", "  source:", '    default: "workspace"', ""].join("\n");
  await fs.writeFile(p, raw, "utf8");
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
  await fs.writeFile(path.join(pkgDir, "beehive-skill.json"), JSON.stringify({ id: params.skillId, version: params.version, targets: ["trae"] }), "utf8");
}

describe("project state", () => {
  it("writes beehive-manifest.state after install and updates after uninstall", async () => {
    await withTempDir(async (dir) => {
      const projectDir = path.join(dir, "project");
      const workspaceDir = path.join(dir, "workspace");
      await fs.mkdir(projectDir, { recursive: true });
      await fs.mkdir(workspaceDir, { recursive: true });
      await writeProjectConfig(projectDir, workspaceDir);
      await writeWorkspacePackage({ workspaceDir, skillId: "skill-foo", version: "1.2.3", content: "hello" });

      const pub = await runProgram({ program: createProgram(), cwd: projectDir, args: ["publish", "skill-foo"] });
      expect(pub.exitCode).toBe(0);

      const ins = await runProgram({ program: createProgram(), cwd: projectDir, args: ["install", "skill-foo@1.2.3"] });
      expect(ins.exitCode).toBe(0);

      const s1 = await readProjectState({ projectDir });
      expect(s1?.skills.map((x) => x.id)).toEqual(["skill-foo"]);

      const un = await runProgram({ program: createProgram(), cwd: projectDir, args: ["uninstall", "skill-foo"] });
      expect(un.exitCode).toBe(0);

      const s2 = await readProjectState({ projectDir });
      expect(s2?.skills ?? []).toEqual([]);
    });
  }, 20000);
});

