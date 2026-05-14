import fs from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { runProgram } from "../test-utils/cli.js";
import { withTempDir } from "../test-utils/temp.js";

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
  await fs.writeFile(
    path.join(pkgDir, "beehive-skill.json"),
    JSON.stringify({ id: params.skillId, version: params.version, targets: ["trae"] }, null, 2),
    "utf8"
  );
}

describe("publish command", () => {
  it("publishes tgz into <workspace>/storage/<id>/<id>@<version>.tgz", async () => {
    await withTempDir(async (dir) => {
      const projectDir = path.join(dir, "project");
      const workspaceDir = path.join(dir, "workspace");
      await fs.mkdir(projectDir, { recursive: true });
      await fs.mkdir(workspaceDir, { recursive: true });
      await writeProjectConfig(projectDir, workspaceDir);
      await writeWorkspacePackage({ workspaceDir, skillId: "skill-foo", version: "1.0.0", content: "v1" });

      const { createProgram } = await import("../program.js");
      const res = await runProgram({ program: createProgram(), cwd: projectDir, args: ["publish", "skill-foo"] });
      expect(res.exitCode).toBe(0);

      const outFile = path.join(workspaceDir, "storage", "skill-foo", "skill-foo@1.0.0.tgz");
      const stat = await fs.stat(outFile);
      expect(stat.size).toBeGreaterThan(0);
      const declRaw = await fs.readFile(path.join(workspaceDir, "packages", "skill-foo", "beehive-skill.json"), "utf8");
      const decl = JSON.parse(declRaw) as { contentHash?: string };
      expect(typeof decl.contentHash).toBe("string");
    });
  }, 20000);

  it("fails when publishing same version with different content", async () => {
    await withTempDir(async (dir) => {
      const projectDir = path.join(dir, "project");
      const workspaceDir = path.join(dir, "workspace");
      await fs.mkdir(projectDir, { recursive: true });
      await fs.mkdir(workspaceDir, { recursive: true });
      await writeProjectConfig(projectDir, workspaceDir);
      await writeWorkspacePackage({ workspaceDir, skillId: "skill-foo", version: "1.0.0", content: "v1" });

      const { createProgram } = await import("../program.js");
      const r1 = await runProgram({ program: createProgram(), cwd: projectDir, args: ["publish", "skill-foo"] });
      expect(r1.exitCode).toBe(0);

      await writeWorkspacePackage({ workspaceDir, skillId: "skill-foo", version: "1.0.0", content: "changed" });
      const r2 = await runProgram({ program: createProgram(), cwd: projectDir, args: ["publish", "skill-foo"] });
      expect(r2.exitCode).toBe(1);
      expect(r2.stderr).toContain("版本不可变");
    });
  }, 20000);
});
