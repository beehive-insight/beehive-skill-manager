// read-skill-doc-service.test.ts — 单元测试
//
// 覆盖：readSkillDoc 的成功 / 路径越界 / 文件不存在 / limit 截断 / limit=0 跳过读内容。

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { readSkillDoc } from "./read-skill-doc-service.js";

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
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "read-doc-"));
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

async function writeSkillFile(params: {
  workspaceDir: string;
  skillId: string;
  relPath: string;
  content: string;
}): Promise<void> {
  const skillDir = path.join(params.workspaceDir, "packages", params.skillId);
  const abs = path.join(skillDir, ...params.relPath.split("/"));
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, params.content, "utf-8");
}

// ── tests ───────────────────────────────────────────────

describe("readSkillDoc", () => {
  it("reads default SKILL.md when file is omitted", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await writeSkillFile({ workspaceDir, skillId: "skill-x", relPath: "SKILL.md", content: "# Hello" });
      const res = await readSkillDoc({ skillId: "skill-x" });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.path).toBe("SKILL.md");
        expect(res.data.content).toBe("# Hello");
        expect(res.data.totalSize).toBe(7);
        expect(res.data.truncated).toBeUndefined();
      }
    });
  });

  it("reads nested file (e.g. docs/usage.md)", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await writeSkillFile({ workspaceDir, skillId: "skill-x", relPath: "docs/usage.md", content: "## Usage" });
      const res = await readSkillDoc({ skillId: "skill-x", file: "docs/usage.md" });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.path).toBe("docs/usage.md");
        expect(res.data.content).toBe("## Usage");
      }
    });
  });

  it("rejects parent reference", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await writeSkillFile({ workspaceDir, skillId: "skill-x", relPath: "SKILL.md", content: "# x" });
      const res = await readSkillDoc({ skillId: "skill-x", file: "../etc/passwd" });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.kind).toBe("invalid_path");
      }
    });
  });

  it("rejects absolute path", async () => {
    await withWorkspace(async () => {
      const res = await readSkillDoc({ skillId: "skill-x", file: "/etc/passwd" });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.kind).toBe("invalid_path");
      }
    });
  });

  it("rejects windows drive letter", async () => {
    await withWorkspace(async () => {
      const res = await readSkillDoc({ skillId: "skill-x", file: "C:\\Windows\\System32\\drivers\\etc\\hosts" });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.kind).toBe("invalid_path");
      }
    });
  });

  it("returns not_found for missing file", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await writeSkillFile({ workspaceDir, skillId: "skill-x", relPath: "SKILL.md", content: "# x" });
      const res = await readSkillDoc({ skillId: "skill-x", file: "missing.md" });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.kind).toBe("not_found");
      }
    });
  });

  it("truncates content when limit < totalSize", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const long = "x".repeat(1000);
      await writeSkillFile({ workspaceDir, skillId: "skill-x", relPath: "SKILL.md", content: long });
      const res = await readSkillDoc({ skillId: "skill-x", limit: 10 });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.content.length).toBe(10);
        expect(res.data.truncated).toBe(true);
        expect(res.data.totalSize).toBe(1000);
      }
    });
  });

  it("limit=0 skips reading content", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await writeSkillFile({ workspaceDir, skillId: "skill-x", relPath: "SKILL.md", content: "# x" });
      const res = await readSkillDoc({ skillId: "skill-x", limit: 0 });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.content).toBe("");
        expect(res.data.totalSize).toBe(3);
      }
    });
  });

  it("output path is POSIX-relative (no absDir)", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await writeSkillFile({ workspaceDir, skillId: "skill-x", relPath: "docs/usage.md", content: "x" });
      const res = await readSkillDoc({ skillId: "skill-x", file: "docs/usage.md" });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.path).not.toMatch(/^[a-zA-Z]:[\\/]/);
        expect(res.data.path).not.toMatch(/^[\\/]/);
        expect(res.data.path).not.toContain(workspaceDir);
      }
    });
  });
});