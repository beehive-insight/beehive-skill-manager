// projects-service.test.ts — 单元测试
//
// 覆盖：buildProjectSummary / runDoctor
// 不依赖 store（直接传 project 对象）；scan / doctor 走真实 core 函数。

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ProjectRef } from "@beehive-insight/skills-contracts";

import { buildProjectSummary, runDoctor } from "./projects-service.js";

let envBackup: Record<string, string | undefined> = {};
beforeEach(() => {
  envBackup = {
    HOME: process.env.HOME,
    USERPROFILE: process.env.USERPROFILE
  };
  process.env.HOME = "/tmp/empty-home-no-config";
  process.env.USERPROFILE = "/tmp/empty-home-no-config";
});
afterEach(() => {
  for (const [k, v] of Object.entries(envBackup)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

async function withProject<T>(fn: (ctx: { projectDir: string; project: ProjectRef }) => Promise<T>): Promise<T> {
  const projectDir = await fs.mkdtemp(path.join(os.tmpdir(), "project-svc-test-"));
  await fs.writeFile(
    path.join(projectDir, "beehive-skill-config.yaml"),
    `targets:\n  default: trae\n`,
    "utf-8"
  );
  const project: ProjectRef = {
    id: "testproject01",
    projectDir,
    label: "test",
    addedAt: new Date().toISOString()
  };
  try {
    return await fn({ projectDir, project });
  } finally {
    await fs.rm(projectDir, { recursive: true, force: true });
  }
}

describe("buildProjectSummary", () => {
  it("returns empty skills array when no skills installed", async () => {
    await withProject(async ({ project }) => {
      const { summary } = await buildProjectSummary(project);
      expect(summary.project).toEqual(project);
      expect(summary.skills).toEqual([]);
      expect(summary.manifestFound).toBe(false);
      expect(summary.stateFound).toBe(false);
      expect(Array.isArray(summary.errors)).toBe(true);
    });
  });

  it("includes skills under .trae/skills/ with meta", async () => {
    await withProject(async ({ project, projectDir }) => {
      const skillDir = path.join(projectDir, ".trae", "skills", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(path.join(skillDir, "beehive-skill.meta.json"), JSON.stringify({
        id: "skill-foo",
        version: "1.0.0",
        target: "trae",
        installedAt: new Date().toISOString(),
        source: "workspace"
      }));

      const { summary } = await buildProjectSummary(project);
      expect(summary.skills).toHaveLength(1);
      expect(summary.skills[0].id).toBe("skill-foo");
      expect(summary.skills[0].version).toBe("1.0.0");
    });
  });

  it("returns configEntries array", async () => {
    await withProject(async ({ project }) => {
      const { configEntries } = await buildProjectSummary(project);
      expect(Array.isArray(configEntries)).toBe(true);
    });
  });
});

describe("runDoctor", () => {
  it("returns a doctor report for valid config", async () => {
    await withProject(async ({ projectDir }) => {
      const result = await runDoctor(projectDir);
      expect(result).toBeDefined();
    });
  });

  it("does not throw on minimal empty config", async () => {
    await withProject(async ({ projectDir }) => {
      await fs.writeFile(path.join(projectDir, "beehive-skill-config.yaml"), "", "utf-8");
      const result = await runDoctor(projectDir);
      expect(result).toBeDefined();
    });
  });
});
