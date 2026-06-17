// list-workspace-skills-service.test.ts — 单元测试
//
// 覆盖：listWorkspaceSkills 的空 workspace / 正常返回 / limit 截断 / 不输出 absDir。

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { SKILL_DECL_FILENAME } from "@beehive-insight/skills-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { listWorkspaceSkills } from "./list-workspace-skills-service.js";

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
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "list-ws-"));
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

async function writeWorkspaceSkill(params: {
  workspaceDir: string;
  skillId: string;
  version: string;
  files?: string[];
  contentHash?: string;
  updatedAt?: string;
  hasDoc?: boolean;
}): Promise<void> {
  const dir = path.join(params.workspaceDir, "packages", params.skillId);
  await fs.mkdir(dir, { recursive: true });
  const decl: Record<string, unknown> = {
    id: params.skillId,
    version: params.version,
    targets: ["trae"],
    files: params.files,
    contentHash: params.contentHash,
    updatedAt: params.updatedAt
  };
  // 去掉 undefined 字段，避免 JSON 序列化差异
  for (const k of Object.keys(decl)) {
    if (decl[k] === undefined) delete decl[k];
  }
  await fs.writeFile(path.join(dir, SKILL_DECL_FILENAME), JSON.stringify(decl), "utf-8");
  if (params.hasDoc !== false) {
    await fs.writeFile(path.join(dir, "SKILL.md"), `# ${params.skillId}`, "utf-8");
  }
}

// ── tests ───────────────────────────────────────────────

describe("listWorkspaceSkills", () => {
  it("returns empty when packages dir does not exist", async () => {
    await withWorkspace(async () => {
      const out = await listWorkspaceSkills(undefined);
      expect(out.skills).toEqual([]);
      expect(out.total).toBe(0);
      expect(out.truncated).toBe(false);
      expect(out.nextCursor).toBeUndefined();
    });
  });

  it("lists skills with structured fields (no absDir)", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await writeWorkspaceSkill({
        workspaceDir,
        skillId: "skill-a",
        version: "1.0.0",
        files: ["SKILL.md", "docs/usage.md"],
        contentHash: "abc",
        updatedAt: "2026-06-25T00:00:00.000Z"
      });
      await writeWorkspaceSkill({ workspaceDir, skillId: "skill-b", version: "2.0.0" });

      const out = await listWorkspaceSkills(undefined);
      expect(out.total).toBe(2);
      expect(out.skills.length).toBe(2);
      // 排序按 id
      expect(out.skills[0]?.id).toBe("skill-a");
      expect(out.skills[0]?.version).toBe("1.0.0");
      expect(out.skills[0]?.contentHash).toBe("abc");
      expect(out.skills[0]?.hasDoc).toBe(true);
      expect(out.skills[1]?.id).toBe("skill-b");
    });
  });

  it("output has no absDir / dir field", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await writeWorkspaceSkill({ workspaceDir, skillId: "skill-x", version: "1.0.0" });
      const out = await listWorkspaceSkills(undefined);
      for (const s of out.skills) {
        // 必须不包含 absDir 相关字段
        expect((s as Record<string, unknown>).dir).toBeUndefined();
        expect((s as Record<string, unknown>).projectDir).toBeUndefined();
        expect(JSON.stringify(s)).not.toContain(workspaceDir);
      }
    });
  });

  it("respects limit and produces nextCursor", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      for (let i = 0; i < 5; i++) {
        await writeWorkspaceSkill({ workspaceDir, skillId: `skill-${i}`, version: "1.0.0" });
      }
      const out = await listWorkspaceSkills({ limit: 2 });
      expect(out.skills.length).toBe(2);
      expect(out.total).toBe(5);
      expect(out.truncated).toBe(true);
      expect(out.nextCursor).toBeTruthy();

      // 用 nextCursor 取下一页
      const page2 = await listWorkspaceSkills({ limit: 2, cursor: out.nextCursor });
      expect(page2.skills.length).toBe(2);
      expect(page2.truncated).toBe(true);
    });
  });

  it("clamps limit to [1, 500]", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await writeWorkspaceSkill({ workspaceDir, skillId: "skill-x", version: "1.0.0" });
      // limit=0 → clamp 到 1
      const out1 = await listWorkspaceSkills({ limit: 0 });
      expect(out1.skills.length).toBe(1);
      // limit=100000 → clamp 到 500（实际只有 1 个）
      const out2 = await listWorkspaceSkills({ limit: 100000 });
      expect(out2.skills.length).toBe(1);
    });
  });
});