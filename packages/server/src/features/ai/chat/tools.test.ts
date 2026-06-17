// chat/tools.test.ts — 单元测试
//
// 覆盖：buildTools 返回的 tool map（执行 / description / zod 参数校验）
// 来源：原 src/ai/tools.test.ts（已从 LangChain DynamicStructuredTool 改为 Vercel AI SDK tool()）。

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { buildTools, listTools } from "./tools.js";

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

async function withProjectDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "tools-test-"));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

describe("buildTools", () => {
  it("returns listInstalledSkills tool", () => {
    const tools = buildTools({ workspaceDir: "/anywhere" });
    expect(tools.listInstalledSkills).toBeDefined();
    expect(typeof tools.listInstalledSkills).toBe("object");
  });

  it("listInstalledSkills.execute returns '(无已安装 skill)' when no skills", async () => {
    await withProjectDir(async (workspaceDir) => {
      const tools = buildTools({ workspaceDir });
      const out = await (tools.listInstalledSkills as any).execute({});
      expect(out).toContain("无");
    });
  });

  it("listInstalledSkills.execute lists installed skill ids and versions", async () => {
    await withProjectDir(async (workspaceDir) => {
      // 在 <workspaceDir>/packages/<id>/beehive-skill.json 放 decl
      const skillDir = path.join(workspaceDir, "packages", "skill-x");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(
        path.join(skillDir, "beehive-skill.json"),
        JSON.stringify({ id: "skill-x", version: "1.2.3" })
      );

      const tools = buildTools({ workspaceDir });
      const out = await (tools.listInstalledSkills as any).execute({});
      expect(out).toContain("skill-x@1.2.3");
    });
  });

  // v1.x L2 P0：getGlobalMaintenanceSummary 已注册到 tool map
  it("returns getGlobalMaintenanceSummary tool", () => {
    const tools = buildTools({ workspaceDir: "/anywhere" });
    expect(tools.getGlobalMaintenanceSummary).toBeDefined();
    expect(typeof tools.getGlobalMaintenanceSummary).toBe("object");
  });

  it("getGlobalMaintenanceSummary.execute returns valid JSON with §14.7.1 schema", async () => {
    await withProjectDir(async (workspaceDir) => {
      // 准备一个最小 workspace：packages/<id>/beehive-skill.json 让 storage 检测通过
      const skillDir = path.join(workspaceDir, "packages", "skill-x");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(
        path.join(skillDir, "beehive-skill.json"),
        JSON.stringify({ id: "skill-x", version: "1.0.0", targets: ["trae"] })
      );

      const tools = buildTools({ workspaceDir });
      const out = await (tools.getGlobalMaintenanceSummary as any).execute({ limits: { maxProjects: 1 } });
      const json = JSON.parse(out);
      // schema 必填字段
      expect(json.scope).toBeDefined();
      expect(json.scope.type).toBe("global");
      expect(json.counts).toBeDefined();
      expect(Array.isArray(json.projects)).toBe(true);
      expect(json.workspace).toBeDefined();
      expect(Array.isArray(json.workspace.needsPublish)).toBe(true);
      expect(json.truncated).toBeDefined();
    });
  });

  // v1.x L2 其余：read_skill_doc
  it("returns read_skill_doc tool", () => {
    const tools = buildTools({ workspaceDir: "/anywhere" });
    expect(tools.read_skill_doc).toBeDefined();
    expect(typeof tools.read_skill_doc).toBe("object");
  });

  it("read_skill_doc.execute returns JSON with ok flag (workspace.dir missing)", async () => {
    const tools = buildTools({ workspaceDir: "/anywhere" });
    const out = await (tools.read_skill_doc as any).execute({ skillId: "x" });
    // workspace.dir 缺失 → service 抛错；execute catch 后返回 { ok: false, error: { kind: "internal", message } }
    const json = JSON.parse(out);
    expect(json.ok).toBe(false);
    expect(json.error?.kind).toBe("internal");
  });

  // v1.x L2 其余：get_skill_versions
  it("returns get_skill_versions tool", () => {
    const tools = buildTools({ workspaceDir: "/anywhere" });
    expect(tools.get_skill_versions).toBeDefined();
    expect(typeof tools.get_skill_versions).toBe("object");
  });

  it("get_skill_versions.execute returns JSON for missing storage dir", async () => {
    const tools = buildTools({ workspaceDir: "/anywhere" });
    const out = await (tools.get_skill_versions as any).execute({ skillId: "missing" });
    const json = JSON.parse(out);
    // workspace.dir 缺失 → execute catch 后返回 { skillId, versions: [], total: 0, error }
    expect(json.skillId).toBe("missing");
    expect(Array.isArray(json.versions)).toBe(true);
    expect(json.total).toBe(0);
    expect(typeof json.error).toBe("string");
  });

  // v1.x L2 余下：list_workspace_skills
  it("returns list_workspace_skills tool", () => {
    const tools = buildTools({ workspaceDir: "/anywhere" });
    expect(tools.list_workspace_skills).toBeDefined();
    expect(typeof tools.list_workspace_skills).toBe("object");
  });

  it("list_workspace_skills.execute returns JSON with skills/total/truncated", async () => {
    const tools = buildTools({ workspaceDir: "/anywhere" });
    const out = await (tools.list_workspace_skills as any).execute({ limit: 10 });
    const json = JSON.parse(out);
    // workspace.dir 缺失 → execute catch 后返回 { skills: [], total: 0, truncated: false, error }
    expect(Array.isArray(json.skills)).toBe(true);
    expect(json.total).toBe(0);
    expect(json.truncated).toBe(false);
    expect(typeof json.error).toBe("string");
  });

  // v1.x L2 余下：search_skills
  it("returns search_skills tool", () => {
    const tools = buildTools({ workspaceDir: "/anywhere" });
    expect(tools.search_skills).toBeDefined();
    expect(typeof tools.search_skills).toBe("object");
  });

  it("search_skills.execute returns JSON for empty query", async () => {
    const tools = buildTools({ workspaceDir: "/anywhere" });
    const out = await (tools.search_skills as any).execute({ query: "" });
    const json = JSON.parse(out);
    // query 为空 → service 返回空结构
    expect(json.workspace.matches).toEqual([]);
    expect(json.projects.matches).toEqual([]);
  });
});

describe("listTools", () => {
  it("returns 6 tools: listInstalledSkills + getGlobalMaintenanceSummary + read_skill_doc + get_skill_versions + list_workspace_skills + search_skills", () => {
    const names = listTools();
    expect(names).toContain("listInstalledSkills");
    expect(names).toContain("getGlobalMaintenanceSummary");
    expect(names).toContain("read_skill_doc");
    expect(names).toContain("get_skill_versions");
    expect(names).toContain("list_workspace_skills");
    expect(names).toContain("search_skills");
  });
});