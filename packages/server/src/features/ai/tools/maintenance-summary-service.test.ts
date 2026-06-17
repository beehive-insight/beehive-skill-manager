// maintenance-summary-service.test.ts — 单元测试
//
// 覆盖：buildGlobalMaintenanceSummary 在不同 fixture 下的输出形态。
// 通过 process.cwd() 间接读 beehive-skill-config.yaml；用 withCwd 隔离测试。

import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SKILL_DECL_FILENAME, SKILL_META_FILENAME } from "@beehive-insight/skills-core";

import { buildGlobalMaintenanceSummary } from "./maintenance-summary-service.js";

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

async function withCwd<T>(fn: (ctx: { baseDir: string; workspaceDir: string }) => Promise<T>): Promise<T> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "maint-test-"));
  await fs.writeFile(
    path.join(baseDir, "beehive-skill-config.yaml"),
    `targets:\n  default: trae\n`,
    "utf-8"
  );
  const prev = process.cwd();
  process.chdir(baseDir);
  try {
    return await fn({ baseDir, workspaceDir: "" });
  } finally {
    process.chdir(prev);
    await fs.rm(baseDir, { recursive: true, force: true });
  }
}

/** 写一个最小的"无 drift" skill：beehive-skill.json + SKILL.md + meta（含 baseline + contentHash） */
async function writeCleanSkill(params: {
  projectDir: string;
  target: string;
  skillId: string;
  version: string;
  declContentHash: string;
}): Promise<void> {
  const skillsRoot = path.join(params.projectDir, ".trae", "skills", params.skillId);
  await fs.mkdir(skillsRoot, { recursive: true });
  // 1) decl
  const decl = {
    id: params.skillId,
    version: params.version,
    targets: [params.target],
    contentHash: params.declContentHash
  };
  await fs.writeFile(path.join(skillsRoot, SKILL_DECL_FILENAME), JSON.stringify(decl), "utf-8");
  // 2) SKILL.md
  await fs.writeFile(path.join(skillsRoot, "SKILL.md"), `# ${params.skillId}`, "utf-8");
  // 3) meta + baseline（hash 与 decl 完全一致 → synced）
  const skillMdSha = sha256Hex(`# ${params.skillId}`);
  const declSha = sha256Hex(JSON.stringify({ id: params.skillId, version: params.version, targets: [params.target] }));
  const meta = {
    id: params.skillId,
    version: params.version,
    target: params.target,
    installedAt: "2026-06-25T00:00:00.000Z",
    source: "workspace",
    baseline: {
      files: [
        { path: SKILL_DECL_FILENAME, sha256: declSha, size: 100 },
        { path: "SKILL.md", sha256: skillMdSha, size: 10 }
      ],
      contentHash: params.declContentHash
    }
  };
  await fs.writeFile(path.join(skillsRoot, SKILL_META_FILENAME), JSON.stringify(meta), "utf-8");
}

/** 写一个"有 drift" 的 skill：baseline 与真实文件不一致（drift=true） */
async function writeDriftedSkill(params: {
  projectDir: string;
  target: string;
  skillId: string;
  version: string;
}): Promise<void> {
  const skillsRoot = path.join(params.projectDir, ".trae", "skills", params.skillId);
  await fs.mkdir(skillsRoot, { recursive: true });
  // decl 写一个"原始版本"
  const decl = { id: params.skillId, version: params.version, targets: [params.target] };
  await fs.writeFile(path.join(skillsRoot, SKILL_DECL_FILENAME), JSON.stringify(decl), "utf-8");
  // SKILL.md 故意写一个不同的内容
  await fs.writeFile(path.join(skillsRoot, "SKILL.md"), "# modified by user", "utf-8");
  // baseline 的 hash 指向"原始版本"
  const originalSkillMdSha = sha256Hex(`# ${params.skillId}`);
  const declSha = sha256Hex(JSON.stringify(decl));
  const meta = {
    id: params.skillId,
    version: params.version,
    target: params.target,
    installedAt: "2026-06-25T00:00:00.000Z",
    source: "workspace",
    baseline: {
      files: [
        { path: SKILL_DECL_FILENAME, sha256: declSha, size: 100 },
        { path: "SKILL.md", sha256: originalSkillMdSha, size: 10 }
      ],
      contentHash: "deadbeef"
    }
  };
  await fs.writeFile(path.join(skillsRoot, SKILL_META_FILENAME), JSON.stringify(meta), "utf-8");
}

/** 注册 project 到 store（projectId 用 hash 12 位） */
function projectId(absProjectDir: string): string {
  return crypto.createHash("sha256").update(absProjectDir).digest("hex").slice(0, 12);
}

async function registerProject(params: { workspaceDir: string; projectDir: string; label?: string }): Promise<string> {
  const id = projectId(params.projectDir);
  // 走 unstorage fs driver 的写入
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

async function withWorkspace<T>(fn: (ctx: { baseDir: string; workspaceDir: string }) => Promise<T>): Promise<T> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "maint-ws-"));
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

// ── tests ───────────────────────────────────────────────

describe("buildGlobalMaintenanceSummary", () => {
  it("returns empty result when workspace.dir is missing", async () => {
    await withCwd(async () => {
      const out = await buildGlobalMaintenanceSummary(undefined);
      expect(out.scope.type).toBe("global");
      expect(out.counts.projectsTotal).toBe(0);
      expect(out.projects).toEqual([]);
      expect(out.workspace.needsPublish).toEqual([]);
      expect(out.truncated).toEqual({ projects: false, needsPush: false, needsPublish: false });
    });
  });

  it("counts needsPush + needsPublish across projects + workspace", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      // 1) 两个 project：p1 有 drift，p2 无 drift
      const p1 = path.join(workspaceDir, "projects", "p1");
      const p2 = path.join(workspaceDir, "projects", "p2");
      await fs.mkdir(p1, { recursive: true });
      await fs.mkdir(p2, { recursive: true });
      // 每个 project 目录都要有 beehive-skill-config.yaml（buildProjectSummary 用 cwd=projectDir 加载），
      // 否则 config.workspace?.dir 缺失 → resolveWorkspaceSyncInfo 走 unknown 分支
      for (const proj of [p1, p2]) {
        await fs.writeFile(
          path.join(proj, "beehive-skill-config.yaml"),
          `workspace:\n  dir: ${workspaceDir}\ntargets:\n  default: trae\n`,
          "utf-8"
        );
      }
      await writeDriftedSkill({ projectDir: p1, target: "trae", skillId: "skill-drift", version: "1.0.0" });
      await writeCleanSkill({
        projectDir: p2,
        target: "trae",
        skillId: "skill-clean",
        version: "2.0.0",
        declContentHash: "abc123"
      });
      // 2) workspace 真源：放一个 clean skill 的 decl（synced），放一个 drift skill 的 decl（contentHash 不同 → project_modified），
      //    再放一个未发布 skill 的 decl（needsPublish）
      const pkgClean = path.join(workspaceDir, "packages", "skill-clean");
      await fs.mkdir(pkgClean, { recursive: true });
      await fs.writeFile(
        path.join(pkgClean, SKILL_DECL_FILENAME),
        JSON.stringify({ id: "skill-clean", version: "2.0.0", targets: ["trae"], contentHash: "abc123" }),
        "utf-8"
      );
      const pkgDrift = path.join(workspaceDir, "packages", "skill-drift");
      await fs.mkdir(pkgDrift, { recursive: true });
      await fs.writeFile(
        path.join(pkgDrift, SKILL_DECL_FILENAME),
        JSON.stringify({ id: "skill-drift", version: "1.0.0", targets: ["trae"], contentHash: "workspace-side-hash" }),
        "utf-8"
      );
      const pkgNeedsPub = path.join(workspaceDir, "packages", "skill-needs-pub");
      await fs.mkdir(pkgNeedsPub, { recursive: true });
      await fs.writeFile(
        path.join(pkgNeedsPub, SKILL_DECL_FILENAME),
        JSON.stringify({ id: "skill-needs-pub", version: "0.1.0", targets: ["trae"] }),
        "utf-8"
      );
      // 3) 注册 project
      await registerProject({ workspaceDir, projectDir: p1, label: "p1" });
      await registerProject({ workspaceDir, projectDir: p2, label: "p2" });

      const out = await buildGlobalMaintenanceSummary(undefined);

      expect(out.scope.type).toBe("global");
      expect(out.counts.projectsTotal).toBe(2);
      expect(out.counts.projectsScanned).toBe(2);
      // p1 有 drift → needsPush 计数 +1；p2 无 drift → 不进 needsPush
      expect(out.counts.needsPushProjects).toBe(1);
      expect(out.counts.needsPushSkills).toBe(1);
      // needsPublish：skill-clean/skill-drift 在 storage 中都无 artifact
      expect(out.counts.needsPublishSkills).toBeGreaterThanOrEqual(1);

      const p1Entry = out.projects.find((p) => p.projectId === projectId(p1));
      expect(p1Entry?.needsPushSkills.length).toBe(1);
      expect(p1Entry?.needsPushSkills[0]?.workspaceSyncStatus).toBe("project_modified");
      expect(p1Entry?.needsPushSkills[0]?.drift).toBe(true);
      expect(p1Entry?.summary.needsPush).toBe(1);
    });
  });

  it("summary.skillsTotal reflects the project's true total (synced + needsPush)", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      // 单个 project：2 个 skill，1 drift + 1 synced。
      // 修复前 skillsTotal = needsPush + workspaceChanged = 1（漏掉 synced 的 1 个）；
      // 修复后 skillsTotal = 真实总数 2。
      const p1 = path.join(workspaceDir, "projects", "p1");
      await fs.mkdir(p1, { recursive: true });
      await fs.writeFile(
        path.join(p1, "beehive-skill-config.yaml"),
        `workspace:\n  dir: ${workspaceDir}\ntargets:\n  default: trae\n`,
        "utf-8"
      );

      // skill-a: drift
      await writeDriftedSkill({ projectDir: p1, target: "trae", skillId: "skill-a", version: "1.0.0" });
      // skill-b: synced（baseline.contentHash 与 decl.contentHash 一致）
      await writeCleanSkill({ projectDir: p1, target: "trae", skillId: "skill-b", version: "1.0.0", declContentHash: "h-b" });

      // workspace 真源：a 的 contentHash 不同 → project_modified；b 的 contentHash 一致 → synced
      const pkgA = path.join(workspaceDir, "packages", "skill-a");
      await fs.mkdir(pkgA, { recursive: true });
      await fs.writeFile(path.join(pkgA, SKILL_DECL_FILENAME), JSON.stringify({ id: "skill-a", version: "1.0.0", targets: ["trae"], contentHash: "ws-a" }), "utf-8");
      const pkgB = path.join(workspaceDir, "packages", "skill-b");
      await fs.mkdir(pkgB, { recursive: true });
      await fs.writeFile(path.join(pkgB, SKILL_DECL_FILENAME), JSON.stringify({ id: "skill-b", version: "1.0.0", targets: ["trae"], contentHash: "h-b" }), "utf-8");

      await registerProject({ workspaceDir, projectDir: p1, label: "p1" });

      const out = await buildGlobalMaintenanceSummary(undefined);
      const entry = out.projects.find((p) => p.projectId === projectId(p1));
      expect(entry).toBeDefined();
      // 关键断言：skillsTotal = 真实总数 2，不是 (needsPush + workspaceChanged) = 1
      expect(entry?.summary.skillsTotal).toBe(2);
      expect(entry?.summary.needsPush).toBe(1);
      expect(entry?.summary.synced).toBe(1);
    });
  });

  it("keeps summary counts consistent even when maxSkillsPerProject caps details", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const p1 = path.join(workspaceDir, "projects", "p1");
      await fs.mkdir(p1, { recursive: true });
      await fs.writeFile(
        path.join(p1, "beehive-skill-config.yaml"),
        `workspace:\n  dir: ${workspaceDir}\ntargets:\n  default: trae\n`,
        "utf-8"
      );

      await writeDriftedSkill({ projectDir: p1, target: "trae", skillId: "skill-a", version: "1.0.0" });
      await writeCleanSkill({ projectDir: p1, target: "trae", skillId: "skill-b", version: "1.0.0", declContentHash: "h-b" });
      await writeCleanSkill({ projectDir: p1, target: "trae", skillId: "skill-c", version: "1.0.0", declContentHash: "h-c" });

      const pkgA = path.join(workspaceDir, "packages", "skill-a");
      await fs.mkdir(pkgA, { recursive: true });
      await fs.writeFile(
        path.join(pkgA, SKILL_DECL_FILENAME),
        JSON.stringify({ id: "skill-a", version: "1.0.0", targets: ["trae"], contentHash: "ws-a" }),
        "utf-8"
      );
      const pkgB = path.join(workspaceDir, "packages", "skill-b");
      await fs.mkdir(pkgB, { recursive: true });
      await fs.writeFile(
        path.join(pkgB, SKILL_DECL_FILENAME),
        JSON.stringify({ id: "skill-b", version: "1.0.0", targets: ["trae"], contentHash: "h-b" }),
        "utf-8"
      );
      const pkgC = path.join(workspaceDir, "packages", "skill-c");
      await fs.mkdir(pkgC, { recursive: true });
      await fs.writeFile(
        path.join(pkgC, SKILL_DECL_FILENAME),
        JSON.stringify({ id: "skill-c", version: "1.0.0", targets: ["trae"], contentHash: "h-c" }),
        "utf-8"
      );

      await registerProject({ workspaceDir, projectDir: p1 });

      const out = await buildGlobalMaintenanceSummary({ limits: { maxSkillsPerProject: 2, maxNeedsPushPerProject: 1 } });
      const entry = out.projects.find((p) => p.projectId === projectId(p1));
      expect(entry).toBeDefined();

      const sum =
        (entry?.summary.needsPush ?? 0) +
        (entry?.summary.workspaceChanged ?? 0) +
        (entry?.summary.synced ?? 0) +
        (entry?.summary.unknown ?? 0);
      expect(sum).toBe(entry?.summary.skillsTotal);
      expect(entry?.summary.skillsTotal).toBe(3);
      expect(entry?.summary.needsPush).toBe(1);
      expect(entry?.summary.synced).toBe(2);
      expect(entry?.needsPushSkills.length).toBeLessThanOrEqual(1);
    });
  });

  it("truncates reason text to maxReasonChars", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const p1 = path.join(workspaceDir, "projects", "p1");
      await fs.mkdir(p1, { recursive: true });
      await fs.writeFile(
        path.join(p1, "beehive-skill-config.yaml"),
        `workspace:\n  dir: ${workspaceDir}\ntargets:\n  default: trae\n`,
        "utf-8"
      );
      await writeDriftedSkill({ projectDir: p1, target: "trae", skillId: "skill-drift", version: "1.0.0" });
      // workspace 真源也要有对应 decl（contentHash 不同 → 触发 project_modified）
      const pkg = path.join(workspaceDir, "packages", "skill-drift");
      await fs.mkdir(pkg, { recursive: true });
      await fs.writeFile(
        path.join(pkg, SKILL_DECL_FILENAME),
        JSON.stringify({ id: "skill-drift", version: "1.0.0", targets: ["trae"], contentHash: "ws-side" }),
        "utf-8"
      );
      await registerProject({ workspaceDir, projectDir: p1 });

      const out = await buildGlobalMaintenanceSummary({ limits: { maxReasonChars: 10 } });
      const reason = out.projects[0]?.needsPushSkills[0]?.reason ?? "";
      // maxReasonChars=10 → 实际长度 ≤ 10（含末尾 "…"）
      expect(reason.length).toBeLessThanOrEqual(10);
      expect(reason.endsWith("…")).toBe(true);
    });
  });

  it("produces nextCursor when projects exceed maxProjects", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      // 注册 3 个 project
      for (let i = 0; i < 3; i++) {
        const p = path.join(workspaceDir, "projects", `p${i}`);
        await fs.mkdir(p, { recursive: true });
        await writeCleanSkill({
          projectDir: p,
          target: "trae",
          skillId: `skill-${i}`,
          version: "1.0.0",
          declContentHash: `h${i}`
        });
        await registerProject({ workspaceDir, projectDir: p });
      }
      const out = await buildGlobalMaintenanceSummary({ limits: { maxProjects: 2 } });
      expect(out.projects.length).toBe(2);
      expect(out.truncated.projects).toBe(true);
      expect(out.nextCursor.projects).toBeTruthy();
    });
  });

  it("puts projectIdContext match first (relevance hint only)", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      // 注册 3 个 project（顺序：a, b, c）
      const ids: string[] = [];
      for (const name of ["a", "b", "c"]) {
        const p = path.join(workspaceDir, "projects", name);
        await fs.mkdir(p, { recursive: true });
        await writeCleanSkill({
          projectDir: p,
          target: "trae",
          skillId: `skill-${name}`,
          version: "1.0.0",
          declContentHash: `h-${name}`
        });
        ids.push(await registerProject({ workspaceDir, projectDir: p }));
      }
      // projectIdContext = ids[2]（c 的 id）→ c 应排在最前
      const out = await buildGlobalMaintenanceSummary({ projectIdContext: ids[2] });
      expect(out.projects[0]?.projectId).toBe(ids[2]);
      // 仍然返回所有 project（不强制收窄）
      expect(out.projects.length).toBe(3);
      // 仍然声明 scope=global
      expect(out.scope.type).toBe("global");
      expect(out.scope.projectIdContext).toBe(ids[2]);
    });
  });
});