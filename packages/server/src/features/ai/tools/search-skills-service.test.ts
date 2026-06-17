// search-skills-service.test.ts — 单元测试
//
// 覆盖：searchSkills 的空 query / case-insensitive 匹配 / workspace + projects 双 scope / scope 隔离。

import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { SKILL_DECL_FILENAME, SKILL_META_FILENAME } from "@beehive-insight/skills-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { searchSkills } from "./search-skills-service.js";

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

function sha256Hex(s: string): string {
  return crypto.createHash("sha256").update(s).digest("hex");
}

async function withWorkspace<T>(fn: (ctx: { baseDir: string; workspaceDir: string }) => Promise<T>): Promise<T> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "search-skills-"));
  const workspaceDir = path.join(baseDir, "workspace");
  await fs.mkdir(workspaceDir, { recursive: true });
  await fs.writeFile(
    path.join(baseDir, "beehive-skill-config.yaml"),
    `workspace:\n  dir: ${workspaceDir}\ntargets:\n  default: trae\n`,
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
  contentHash?: string;
}): Promise<void> {
  const dir = path.join(params.workspaceDir, "packages", params.skillId);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    path.join(dir, SKILL_DECL_FILENAME),
    JSON.stringify({
      id: params.skillId,
      version: params.version,
      targets: ["trae"],
      contentHash: params.contentHash
    }),
    "utf-8"
  );
}

async function writeProjectSkill(params: {
  workspaceDir: string;
  projectDir: string;
  skillId: string;
  version: string;
  drift?: boolean;
}): Promise<void> {
  const skillsRoot = path.join(params.projectDir, ".trae", "skills", params.skillId);
  await fs.mkdir(skillsRoot, { recursive: true });
  const decl = { id: params.skillId, version: params.version, targets: ["trae"] };
  await fs.writeFile(path.join(skillsRoot, SKILL_DECL_FILENAME), JSON.stringify(decl), "utf-8");
  await fs.writeFile(path.join(skillsRoot, "SKILL.md"), params.drift ? "# modified" : `# ${params.skillId}`, "utf-8");
  // meta + baseline（hash 与 decl 一致 → synced），drift 时让 SKILL.md 与 baseline 不同
  const skillMdSha = sha256Hex(params.drift ? `# ${params.skillId}` : params.drift ? "# modified" : `# ${params.skillId}`);
  const declSha = sha256Hex(JSON.stringify(decl));
  const baselineHash = params.drift ? "deadbeef" : sha256Hex(JSON.stringify({ id: params.skillId, version: params.version, targets: ["trae"] }));
  const meta = {
    id: params.skillId,
    version: params.version,
    target: "trae",
    installedAt: "2026-06-25T00:00:00.000Z",
    source: "workspace",
    baseline: {
      files: [
        { path: SKILL_DECL_FILENAME, sha256: declSha, size: 100 },
        { path: "SKILL.md", sha256: skillMdSha, size: 10 }
      ],
      contentHash: baselineHash
    }
  };
  await fs.writeFile(path.join(skillsRoot, SKILL_META_FILENAME), JSON.stringify(meta), "utf-8");
}

function projectId(absProjectDir: string): string {
  return crypto.createHash("sha256").update(absProjectDir).digest("hex").slice(0, 12);
}

async function registerProject(params: { workspaceDir: string; projectDir: string; label?: string }): Promise<string> {
  const id = projectId(params.projectDir);
  const { getWorkspaceStorage } = await import("../../../shared/store/storage.js");
  const storage = await getWorkspaceStorage({ workspaceDir: params.workspaceDir });
  const key = "projects/list.json";
  const raw = await storage.getItemRaw(key);
  const jsonVal = raw ? JSON.parse(String(raw)) : { projects: [] };
  jsonVal.projects = jsonVal.projects.filter((p: { id: string }) => p.id !== id);
  jsonVal.projects.push({
    id,
    projectDir: params.projectDir,
    label: params.label,
    addedAt: "2026-06-25T00:00:00.000Z"
  });
  await storage.setItemRaw(key, `${JSON.stringify(jsonVal, null, 2)}\n`);
  return id;
}

// ── tests ───────────────────────────────────────────────

describe("searchSkills", () => {
  it("returns empty when query is empty", async () => {
    await withWorkspace(async () => {
      const out = await searchSkills({ query: "" });
      expect(out.workspace.matches).toEqual([]);
      expect(out.projects.matches).toEqual([]);
    });
  });

  it("returns empty when query exceeds max length", async () => {
    await withWorkspace(async () => {
      const out = await searchSkills({ query: "x".repeat(201) });
      expect(out.workspace.matches).toEqual([]);
      expect(out.projects.matches).toEqual([]);
    });
  });

  it("matches case-insensitive substring in workspace scope", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await writeWorkspaceSkill({ workspaceDir, skillId: "skill-alpha", version: "1.0.0" });
      await writeWorkspaceSkill({ workspaceDir, skillId: "skill-beta", version: "1.0.0" });
      await writeWorkspaceSkill({ workspaceDir, skillId: "skill-gamma", version: "1.0.0" });

      // 大写 "ALPHA" 应命中 skill-alpha
      const out = await searchSkills({ query: "ALPHA", scope: "workspace" });
      expect(out.workspace.total).toBe(1);
      expect(out.workspace.matches[0]?.skillId).toBe("skill-alpha");

      // 模糊 "l" 应命中 alpha + beta + gamma（都含 l）
      const out2 = await searchSkills({ query: "l", scope: "workspace" });
      expect(out2.workspace.total).toBe(3);
      expect(out2.workspace.matches.map((m) => m.skillId).sort()).toEqual(["skill-alpha", "skill-beta", "skill-gamma"]);
    });
  });

  it("matches in projects scope with sync status", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const p = path.join(workspaceDir, "projects", "p1");
      await fs.mkdir(p, { recursive: true });
      // project 也要写自己的 config（buildProjectSummary 加载 cwd=projectDir）
      await fs.writeFile(
        path.join(p, "beehive-skill-config.yaml"),
        `workspace:\n  dir: ${workspaceDir}\ntargets:\n  default: trae\n`,
        "utf-8"
      );
      await writeProjectSkill({ workspaceDir, projectDir: p, skillId: "skill-alpha", version: "1.0.0" });
      await writeProjectSkill({ workspaceDir, projectDir: p, skillId: "skill-beta", version: "1.0.0", drift: true });
      // 给 p1 的 skill-alpha 配一个 workspace decl（synced）
      const pkgA = path.join(workspaceDir, "packages", "skill-alpha");
      await fs.mkdir(pkgA, { recursive: true });
      await fs.writeFile(
        path.join(pkgA, SKILL_DECL_FILENAME),
        JSON.stringify({ id: "skill-alpha", version: "1.0.0", targets: ["trae"], contentHash: "x" }),
        "utf-8"
      );
      await registerProject({ workspaceDir, projectDir: p, label: "p1" });

      const out = await searchSkills({ query: "alpha", scope: "projects" });
      expect(out.projects.matches.length).toBe(1);
      const hit = out.projects.matches[0];
      expect(hit?.projectId).toBe(projectId(p));
      expect(hit?.matches[0]?.skillId).toBe("skill-alpha");
    });
  });

  it("scope=workspace ignores projects; scope=projects ignores workspace", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await writeWorkspaceSkill({ workspaceDir, skillId: "skill-only-ws", version: "1.0.0" });
      const p = path.join(workspaceDir, "projects", "p1");
      await fs.mkdir(p, { recursive: true });
      await fs.writeFile(
        path.join(p, "beehive-skill-config.yaml"),
        `workspace:\n  dir: ${workspaceDir}\ntargets:\n  default: trae\n`,
        "utf-8"
      );
      await writeProjectSkill({ workspaceDir, projectDir: p, skillId: "skill-only-proj", version: "1.0.0" });
      await registerProject({ workspaceDir, projectDir: p });

      const wsOut = await searchSkills({ query: "proj", scope: "workspace" });
      expect(wsOut.workspace.total).toBe(0);
      expect(wsOut.workspace.matches).toEqual([]);

      const projOut = await searchSkills({ query: "ws", scope: "projects" });
      expect(projOut.projects.matches).toEqual([]);
    });
  });

  it("output has no absDir / projectDir", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const p = path.join(workspaceDir, "projects", "p1");
      await fs.mkdir(p, { recursive: true });
      await fs.writeFile(
        path.join(p, "beehive-skill-config.yaml"),
        `workspace:\n  dir: ${workspaceDir}\ntargets:\n  default: trae\n`,
        "utf-8"
      );
      await writeProjectSkill({ workspaceDir, projectDir: p, skillId: "skill-x", version: "1.0.0" });
      await writeWorkspaceSkill({ workspaceDir, skillId: "skill-x", version: "1.0.0" });
      await registerProject({ workspaceDir, projectDir: p });

      const out = await searchSkills({ query: "skill-x" });
      expect(JSON.stringify(out)).not.toContain(workspaceDir);
      expect(JSON.stringify(out)).not.toContain(p);
      // projectId 只是 hash，不含 absDir
      expect(out.projects.matches[0]?.projectId).toBe(projectId(p));
    });
  });
});