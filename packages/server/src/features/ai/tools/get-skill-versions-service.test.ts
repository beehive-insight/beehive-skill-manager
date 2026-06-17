// get-skill-versions-service.test.ts — 单元测试
//
// 覆盖：getSkillVersions 的空目录 / 正常排序 / 倒序 / maxVersions 截断 / 不匹配文件忽略。

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getSkillVersions } from "./get-skill-versions-service.js";

// ── helpers ─────────────────────────────────────────────

let envBackup: Record<string, string | undefined> = {};
beforeEach(() => {
  envBackup = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  process.env.HOME = "/tmp/empty-home-no-config";
  process.env.USERPROFILE = "/tmp/empty-home-no-config";
});
afterEach(() => {
  for (const [k, v] of Object.entries(envBackup)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

async function withWorkspace<T>(fn: (ctx: { baseDir: string; workspaceDir: string }) => Promise<T>): Promise<T> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "get-versions-"));
  const workspaceDir = path.join(baseDir, "workspace");
  await fs.mkdir(workspaceDir, { recursive: true });
  await fs.writeFile(
    path.join(baseDir, "beehive-skill-config.yaml"),
    `workspace:\n  dir: ${workspaceDir}\n`,
    "utf-8"
  );
  const prev = process.cwd();
  process.chdir(baseDir);
  try {
    return await fn({ baseDir, workspaceDir });
  } finally {
    process.chdir(prev);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
}

async function writeArtifact(params: { workspaceDir: string; skillId: string; version: string; content?: Buffer }): Promise<void> {
  const dir = path.join(params.workspaceDir, "storage", params.skillId);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${params.skillId}@${params.version}.tgz`), params.content ?? Buffer.from(`fake-${params.version}`));
}

// ── tests ───────────────────────────────────────────────

describe("getSkillVersions", () => {
  it("returns empty when storage skill dir does not exist", async () => {
    await withWorkspace(async () => {
      const res = await getSkillVersions({ skillId: "missing-skill" });
      expect(res.skillId).toBe("missing-skill");
      expect(res.versions).toEqual([]);
      expect(res.total).toBe(0);
    });
  });

  it("lists versions sorted descending", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await writeArtifact({ workspaceDir, skillId: "skill-x", version: "1.0.0" });
      await writeArtifact({ workspaceDir, skillId: "skill-x", version: "2.1.0" });
      await writeArtifact({ workspaceDir, skillId: "skill-x", version: "1.2.3" });
      await writeArtifact({ workspaceDir, skillId: "skill-x", version: "0.9.0" });

      const res = await getSkillVersions({ skillId: "skill-x" });
      expect(res.total).toBe(4);
      expect(res.versions.map((v) => v.version)).toEqual(["2.1.0", "1.2.3", "1.0.0", "0.9.0"]);
      // sha256 + size 必填
      for (const v of res.versions) {
        expect(typeof v.sha256).toBe("string");
        expect(v.sha256.length).toBe(64);
        expect(typeof v.size).toBe("number");
        expect(typeof v.modifiedAt).toBe("string");
      }
    });
  });

  it("respects maxVersions", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await writeArtifact({ workspaceDir, skillId: "skill-x", version: "1.0.0" });
      await writeArtifact({ workspaceDir, skillId: "skill-x", version: "2.0.0" });
      await writeArtifact({ workspaceDir, skillId: "skill-x", version: "3.0.0" });

      const res = await getSkillVersions({ skillId: "skill-x", maxVersions: 2 });
      expect(res.total).toBe(3);
      expect(res.versions.length).toBe(2);
      expect(res.versions.map((v) => v.version)).toEqual(["3.0.0", "2.0.0"]);
    });
  });

  it("ignores non-matching files in storage", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await writeArtifact({ workspaceDir, skillId: "skill-x", version: "1.0.0" });
      // 放一个不匹配 skillId 的 tgz 和一个 README
      const dir = path.join(workspaceDir, "storage", "skill-x");
      await fs.writeFile(path.join(dir, "skill-other@1.0.0.tgz"), "no");
      await fs.writeFile(path.join(dir, "README.md"), "ignore me");
      await fs.writeFile(path.join(dir, "skill-x@1.0.0.sha256"), "ignore me");

      const res = await getSkillVersions({ skillId: "skill-x" });
      expect(res.total).toBe(1);
      expect(res.versions[0]?.version).toBe("1.0.0");
    });
  });

  it("output has no absDir (only skillId + version + sha256 + size + modifiedAt)", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await writeArtifact({ workspaceDir, skillId: "skill-x", version: "1.0.0" });
      const res = await getSkillVersions({ skillId: "skill-x" });
      const v = res.versions[0];
      expect(v).toBeDefined();
      if (v) {
        // 只允许这 5 个字段
        const keys = Object.keys(v).sort();
        expect(keys).toEqual(["modifiedAt", "sha256", "size", "version"]);
      }
    });
  });
});