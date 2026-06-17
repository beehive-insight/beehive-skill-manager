// chat/snapshot.test.ts — 单元测试
//
// 覆盖：buildWorkspaceSnapshot / renderWorkspaceSnapshot
// 测试不同形态的 workspace（empty / 有 skills / 有 artifacts / configSummary 缺省）

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Config } from "@beehive-insight/skills-core";

import { buildWorkspaceSnapshot, renderWorkspaceSnapshot } from "./snapshot.js";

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

async function withWorkspace<T>(fn: (ctx: { workspaceDir: string; config: Config }) => Promise<T>): Promise<T> {
  const workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), "snapshot-test-"));
  const config: Config = {
    workspace: { dir: workspaceDir },
    targets: { default: "trae" },
    install: { source: { default: "workspace" } }
  };
  try {
    return await fn({ workspaceDir, config });
  } finally {
    await fs.rm(workspaceDir, { recursive: true, force: true });
  }
}

describe("buildWorkspaceSnapshot", () => {
  it("returns empty arrays when workspace is bare", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      const snap = await buildWorkspaceSnapshot(config);
      expect(snap.workspaceDir).toBe(workspaceDir);
      expect(snap.packages).toEqual([]);
      expect(snap.artifacts).toEqual([]);
      expect(snap.configSummary.targetsDefault).toBe("trae");
      expect(snap.configSummary.installSourceDefault).toBe("workspace");
    });
  });

  it("captures packages from <workspace>/packages/*/beehive-skill.json", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      const skillDir = path.join(workspaceDir, "packages", "skill-a");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(
        path.join(skillDir, "beehive-skill.json"),
        JSON.stringify({ id: "skill-a", version: "1.0.0", files: ["a.txt"], contentHash: "abc123" })
      );

      const snap = await buildWorkspaceSnapshot(config);
      expect(snap.packages).toHaveLength(1);
      expect(snap.packages[0]).toMatchObject({
        id: "skill-a",
        version: "1.0.0",
        contentHash: "abc123"
      });
    });
  });

  it("sorts packages by id", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      for (const id of ["z-skill", "a-skill", "m-skill"]) {
        const dir = path.join(workspaceDir, "packages", id);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, "beehive-skill.json"), JSON.stringify({ id, version: "1.0.0" }));
      }
      const snap = await buildWorkspaceSnapshot(config);
      expect(snap.packages.map((p) => p.id)).toEqual(["a-skill", "m-skill", "z-skill"]);
    });
  });

  it("captures artifacts from <workspace>/storage/<id>/<id>@<ver>.tgz", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      const dir = path.join(workspaceDir, "storage", "skill-foo");
      await fs.mkdir(dir, { recursive: true });
      const content = "hello";
      const expectedSha = crypto.createHash("sha256").update(content).digest("hex");
      const expectedSize = Buffer.byteLength(content, "utf8");
      await fs.writeFile(path.join(dir, "skill-foo@1.0.0.tgz"), content);

      const snap = await buildWorkspaceSnapshot(config);
      expect(snap.artifacts).toHaveLength(1);
      expect(snap.artifacts[0]).toMatchObject({
        skillId: "skill-foo",
        version: "1.0.0",
        sha256: expectedSha,
        size: expectedSize
      });
    });
  });

  it("captures workspaceDir as empty string when config.workspace.dir missing", async () => {
    const snap = await buildWorkspaceSnapshot({ targets: { default: "trae" } });
    expect(snap.workspaceDir).toBe("");
    expect(snap.packages).toEqual([]);
    expect(snap.configSummary.targetsDefault).toBe("trae");
  });

  it("handles broken decl.json gracefully (still lists with version=unknown)", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      const dir = path.join(workspaceDir, "packages", "broken");
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, "beehive-skill.json"), "{not json");

      const snap = await buildWorkspaceSnapshot(config);
      expect(snap.packages).toHaveLength(1);
      expect(snap.packages[0].id).toBe("broken");
      expect(snap.packages[0].version).toBe("unknown");
    });
  });
});

describe("renderWorkspaceSnapshot", () => {
  it("renders header + workspace.dir line", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      const snap = await buildWorkspaceSnapshot(config);
      const text = renderWorkspaceSnapshot(snap);
      expect(text).toContain("# Workspace Snapshot");
      expect(text).toContain(workspaceDir);
      expect(text).toContain("targets.default: trae");
    });
  });

  it("renders package count and entries", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      const dir = path.join(workspaceDir, "packages", "skill-foo");
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, "beehive-skill.json"), JSON.stringify({ id: "skill-foo", version: "1.0.0" }));

      const snap = await buildWorkspaceSnapshot(config);
      const text = renderWorkspaceSnapshot(snap);
      expect(text).toContain("## Packages (1)");
      expect(text).toContain("skill-foo@1.0.0");
    });
  });

  it("folds overflow with '(+N more)' when packages > maxSkills", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      for (let i = 0; i < 5; i++) {
        const dir = path.join(workspaceDir, "packages", `s${i}`);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, "beehive-skill.json"), JSON.stringify({ id: `s${i}`, version: "1.0.0" }));
      }
      const snap = await buildWorkspaceSnapshot(config);
      const text = renderWorkspaceSnapshot(snap, { maxSkills: 2 });
      expect(text).toContain("+3 more");
    });
  });

  it("truncates contentHash to 8 chars in display", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      const dir = path.join(workspaceDir, "packages", "skill-x");
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(
        path.join(dir, "beehive-skill.json"),
        JSON.stringify({ id: "skill-x", version: "1.0.0", contentHash: "0123456789abcdef" })
      );
      const snap = await buildWorkspaceSnapshot(config);
      const text = renderWorkspaceSnapshot(snap);
      expect(text).toContain("[hash:01234567]");
      expect(text).not.toContain("[hash:0123456789abcdef]");
    });
  });
});

// ── v1.x L4 雏形：纯文本过滤 + limit/分页 + 总字符硬上限 + 关键字优先级 ──

describe("renderWorkspaceSnapshot (L4 性能保护)", () => {
  it("truncates artifacts with maxArtifacts + emits Truncated summary", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      // 放 5 个 artifacts
      for (let i = 0; i < 5; i++) {
        const dir = path.join(workspaceDir, "storage", `s${i}`);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, `s${i}@1.0.0.tgz`), "x");
      }
      const snap = await buildWorkspaceSnapshot(config);
      const text = renderWorkspaceSnapshot(snap, { maxArtifacts: 2 });
      expect(text).toMatch(/## Artifacts \(5, shown 2\)/);
      expect(text).toContain("+3 more");
      expect(text).toContain("# Truncated:");
      expect(text).toContain("artifacts 2/5");
    });
  });

  it("keywords puts matching packages first", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      for (const id of ["skill-alpha", "skill-beta", "skill-gamma"]) {
        const dir = path.join(workspaceDir, "packages", id);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, "beehive-skill.json"), JSON.stringify({ id, version: "1.0.0" }));
      }
      const snap = await buildWorkspaceSnapshot(config);
      // maxSkills=3 让三个 skill 都展示；keywords 让 beta 排第一
      const text = renderWorkspaceSnapshot(snap, { maxSkills: 3, keywords: ["BETA"] });
      // case-insensitive 命中 beta，beta 应在第一行（先于 alpha/gamma）
      expect(text.indexOf("skill-beta")).toBeLessThan(text.indexOf("skill-alpha"));
      expect(text.indexOf("skill-beta")).toBeLessThan(text.indexOf("skill-gamma"));
    });
  });

  it("keywords also prioritizes artifacts", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      for (const id of ["s-alpha", "s-beta", "s-gamma"]) {
        const dir = path.join(workspaceDir, "storage", id);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, `${id}@1.0.0.tgz`), "x");
      }
      const snap = await buildWorkspaceSnapshot(config);
      // maxArtifacts=3 让三个 artifact 都展示；keywords 让 beta 排第一
      const text = renderWorkspaceSnapshot(snap, { maxArtifacts: 3, keywords: ["beta"] });
      expect(text.indexOf("s-beta")).toBeLessThan(text.indexOf("s-alpha"));
      expect(text.indexOf("s-beta")).toBeLessThan(text.indexOf("s-gamma"));
    });
  });

  it("enforces maxTotalChars with tail marker", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      // 放很多 packages 让总字符爆掉
      for (let i = 0; i < 50; i++) {
        const dir = path.join(workspaceDir, "packages", `s${i}`);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(
          path.join(dir, "beehive-skill.json"),
          JSON.stringify({ id: `s${i}`, version: "1.0.0", contentHash: "abcdef0123456789" })
        );
      }
      const snap = await buildWorkspaceSnapshot(config);
      const text = renderWorkspaceSnapshot(snap, { maxSkills: 50, maxTotalChars: 500 });
      expect(text.length).toBeLessThanOrEqual(800); // tail marker 占一部分
      expect(text).toContain("# (snapshot truncated for size; maxTotalChars=500)");
    });
  });

  it("empty keywords keeps original order", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      for (const id of ["z-skill", "a-skill", "m-skill"]) {
        const dir = path.join(workspaceDir, "packages", id);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, "beehive-skill.json"), JSON.stringify({ id, version: "1.0.0" }));
      }
      const snap = await buildWorkspaceSnapshot(config);
      const text = renderWorkspaceSnapshot(snap, { maxSkills: 10, keywords: [] });
      expect(text.indexOf("a-skill")).toBeLessThan(text.indexOf("m-skill"));
      expect(text.indexOf("m-skill")).toBeLessThan(text.indexOf("z-skill"));
    });
  });

  it("no truncation summary when nothing is truncated", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      const dir = path.join(workspaceDir, "packages", "skill-only");
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, "beehive-skill.json"), JSON.stringify({ id: "skill-only", version: "1.0.0" }));
      const snap = await buildWorkspaceSnapshot(config);
      const text = renderWorkspaceSnapshot(snap);
      expect(text).not.toContain("# Truncated:");
      expect(text).not.toContain("# (snapshot truncated for size");
    });
  });

  it("filters empty / overlong keywords silently", async () => {
    await withWorkspace(async ({ workspaceDir, config }) => {
      const dir = path.join(workspaceDir, "packages", "skill-x");
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, "beehive-skill.json"), JSON.stringify({ id: "skill-x", version: "1.0.0" }));
      const snap = await buildWorkspaceSnapshot(config);
      // 关键字包含空串 / 超长串 / 正常串；不抛错
      const text = renderWorkspaceSnapshot(snap, { keywords: ["", "   ", "x".repeat(60), "x"] });
      expect(text).toContain("skill-x");
    });
  });
});