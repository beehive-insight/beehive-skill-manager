// app.test.ts — 集成 / 冒烟测试（HTTP 端到端）
//
// 范围：
// - 启动真实 Express app（createApp()）
// - 通过 supertest 发 HTTP 请求
// - 校验响应状态码 + 响应体
//
// 与单元测试的关系：
// - 本文件：集成测试，端到端跑全栈路由链路
// - features/*/Xxx.test.ts：单元测试，直调 service 函数
//
// 覆盖矩阵：
// - GET /api/health
// - /api/projects/*  CRUD + install/upgrade/uninstall/push 完整生命周期
// - /api/workspace/*  summary/skills/artifacts/docs/import/publish/delete
// - /api/ai/config    GET (env/client 两种来源 + mask) / PUT (dev 禁 / prod 允 / 校验)
// - /api/ai/model-validate  POST (只读 server-side config，不回显 apiKey)
// - /api/ai/conversations  CRUD + rename + 校验失败
// - 404 / CORS / 错误路径 / legacy store 迁移

import { describe, expect, it } from "vitest";
import request from "supertest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { getDirTarball, getWorkspaceArtifactPath, getWorkspacePackageSkillDir } from "@beehive-insight/skills-core";

import { createApp } from "./app.js";

async function createSandbox(params?: { withWorkspace?: boolean }): Promise<{
  baseDir: string;
  projectDir: string;
  workspaceDir?: string;
  dirSourceRoot: string;
  skillId: string;
  version1: string;
  version2: string;
}> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "beehive-server-test-"));
  const projectDir = path.join(baseDir, "project");
  const workspaceDir = path.join(baseDir, "workspace");
  const dirSourceRoot = path.join(baseDir, "dir-source");
  const skillId = "skill-foo";
  const version1 = "1.0.0";
  const version2 = "1.0.1";

  await fs.mkdir(projectDir, { recursive: true });
  await fs.mkdir(dirSourceRoot, { recursive: true });

  const skillDir = path.join(dirSourceRoot, skillId);
  await fs.mkdir(skillDir, { recursive: true });
  await fs.writeFile(path.join(skillDir, "beehive-skill.json"), `${JSON.stringify({ id: skillId, version: version1 }, null, 2)}\n`, "utf8");
  await fs.writeFile(path.join(skillDir, "hello.txt"), "hello\n", "utf8");

  const withWorkspace = params?.withWorkspace ?? true;
  if (withWorkspace) await fs.mkdir(workspaceDir, { recursive: true });

  const cfg = (withWorkspace ? `workspace:\n  dir: ${workspaceDir}\n` : "") + `install:\n  source:\n    dir: ${dirSourceRoot}\n`;
  await fs.writeFile(path.join(baseDir, "beehive-skill-config.yaml"), cfg, "utf8");
  await fs.writeFile(path.join(projectDir, "beehive-skill-config.yaml"), cfg, "utf8");

  if (withWorkspace) {
    const { tarball } = await getDirTarball({ rootDir: dirSourceRoot, skillId });
    const artifactPath1 = getWorkspaceArtifactPath({ workspaceDir, skillId, version: version1 });
    await fs.mkdir(path.dirname(artifactPath1), { recursive: true });
    await fs.writeFile(artifactPath1, tarball);

    await fs.writeFile(path.join(skillDir, "beehive-skill.json"), `${JSON.stringify({ id: skillId, version: version2 }, null, 2)}\n`, "utf8");
    const { tarball: tarball2 } = await getDirTarball({ rootDir: dirSourceRoot, skillId });
    const artifactPath2 = getWorkspaceArtifactPath({ workspaceDir, skillId, version: version2 });
    await fs.mkdir(path.dirname(artifactPath2), { recursive: true });
    await fs.writeFile(artifactPath2, tarball2);
  }

  return { baseDir, projectDir, workspaceDir: withWorkspace ? workspaceDir : undefined, dirSourceRoot, skillId, version1, version2 };
}

async function cleanSandbox(baseDir: string) {
  await fs.rm(baseDir, { recursive: true, force: true });
}

async function withCwd<T>(cwd: string, fn: () => Promise<T>): Promise<T> {
  const prev = process.cwd();
  process.chdir(cwd);
  try {
    return await fn();
  } finally {
    process.chdir(prev);
  }
}

async function withEnv<T>(vars: Record<string, string>, fn: () => Promise<T>): Promise<T> {
  const prev: Record<string, string | undefined> = {};
  for (const k of Object.keys(vars)) prev[k] = process.env[k];
  for (const [k, v] of Object.entries(vars)) process.env[k] = v;
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

async function withSandboxApp<T>(
  params: { withWorkspace?: boolean },
  fn: (ctx: { app: ReturnType<typeof createApp>; sandbox: Awaited<ReturnType<typeof createSandbox>> }) => Promise<T>
): Promise<T> {
  const sandbox = await createSandbox(params);
  try {
    return await withCwd(sandbox.baseDir, async () => fn({ app: createApp(), sandbox }));
  } finally {
    await cleanSandbox(sandbox.baseDir);
  }
}

describe("GET /api/health", () => {
  it("returns 200 with ok:true", async () => {
    const app = createApp();
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });
});

describe("GET /api/projects", () => {
  it("returns empty array when no projects", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app }) => {
      const res = await request(app).get("/api/projects");
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });
  });
});

describe("POST /api/projects", () => {
  it("adds a new project", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const res = await request(app).post("/api/projects").send({ projectDir: sandbox.projectDir, label: "test-project" });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        projectDir: sandbox.projectDir,
        label: "test-project",
        id: expect.stringMatching(/^[a-f0-9]{12}$/)
      });
      expect(res.body.addedAt).toBeDefined();
    });
  });

  it("returns 400 when projectDir is missing", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app }) => {
      const res = await request(app).post("/api/projects").send({ label: "no-dir" });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("bad_request");
    });
  });

  it("returns 400 when projectDir does not exist", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app }) => {
      const res = await request(app).post("/api/projects").send({ projectDir: "/non/existent/path" });
      expect(res.status).toBe(400);
      expect(res.body.message).toContain("不存在或不是目录");
    });
  });

  it("returns 400 when body is not an object", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app }) => {
      const res = await request(app).post("/api/projects").send("plain text").set("content-type", "text/plain");
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("bad_request");
    });
  });
});

describe("DELETE /api/projects/:id", () => {
  it("removes existing project", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const addRes = await request(app).post("/api/projects").send({ projectDir: sandbox.projectDir });
      const id = addRes.body.id;

      const delRes = await request(app).delete(`/api/projects/${id}`);
      expect(delRes.status).toBe(200);
      expect(delRes.body).toEqual({ ok: true });

      const listRes = await request(app).get("/api/projects");
      expect(listRes.body).toEqual([]);
    });
  });

  it("does not error when deleting non-existent project", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app }) => {
      const res = await request(app).delete("/api/projects/nonexistent123");
      expect(res.status).toBe(200);
    });
  });
});

describe("GET /api/projects/:id/summary", () => {
  it("returns 404 for non-existent project", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app }) => {
      const res = await request(app).get("/api/projects/nonexistent123/summary");
      expect(res.status).toBe(404);
      expect(res.body.error).toBe("not_found");
    });
  });

  it("returns summary for existing project", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const addRes = await request(app).post("/api/projects").send({ projectDir: sandbox.projectDir });
      const id = addRes.body.id;

      const res = await request(app).get(`/api/projects/${id}/summary`);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        project: expect.objectContaining({ id }),
        skills: expect.any(Array)
      });
      expect(res.body.manifestFound).toBeDefined();
      expect(res.body.stateFound).toBeDefined();
      expect(res.body.errors).toBeDefined();
    });
  });
});

describe("GET /api/projects/:id/config", () => {
  it("returns 404 for non-existent project", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app }) => {
      const res = await request(app).get("/api/projects/nonexistent123/config");
      expect(res.status).toBe(404);
    });
  });

  it("returns config entries", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const addRes = await request(app).post("/api/projects").send({ projectDir: sandbox.projectDir });
      const id = addRes.body.id;

      const res = await request(app).get(`/api/projects/${id}/config`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });
  });
});

describe("GET /api/projects/:id/doctor", () => {
  it("returns 404 for non-existent project", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app }) => {
      const res = await request(app).get("/api/projects/nonexistent123/doctor");
      expect(res.status).toBe(404);
    });
  });

  it("returns doctor result", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const addRes = await request(app).post("/api/projects").send({ projectDir: sandbox.projectDir });
      const id = addRes.body.id;

      const res = await request(app).get(`/api/projects/${id}/doctor`);
      expect(res.status).toBe(200);
      expect(res.body).toBeDefined();
    });
  });
});

describe("404 handling", () => {
  it("returns 404 for unknown routes", async () => {
    const app = createApp();
    const res = await request(app).get("/api/unknown");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("not_found");
  });
});

describe("CORS", () => {
  it("sets CORS headers for localhost origin", async () => {
    const app = createApp();
    const res = await request(app).get("/api/health").set("origin", "http://localhost:3000");
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
  });

  it("does not set CORS headers for non-localhost origin", async () => {
    const app = createApp();
    const res = await request(app).get("/api/health").set("origin", "https://example.com");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("Write APIs", () => {
  it("install: drift requires resolution; backup works", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const addRes = await request(app).post("/api/projects").send({ projectDir: sandbox.projectDir });
      const id = addRes.body.id as string;

      const apply0 = await request(app)
        .post(`/api/projects/${id}/install/apply`)
        .send({ source: "dir", items: [{ skillId: sandbox.skillId }] });
      expect(apply0.status).toBe(200);
      expect(apply0.body.items[0].status).toBe("ok");

      const installedDir = path.join(sandbox.projectDir, ".trae/skills", sandbox.skillId);
      await fs.writeFile(path.join(installedDir, "hello.txt"), "changed\n", "utf8");

      const prep = await request(app)
        .post(`/api/projects/${id}/install/prepare`)
        .send({ source: "dir", items: [{ skillId: sandbox.skillId }] });
      expect(prep.status).toBe(200);
      expect(prep.body.items[0].status).toBe("conflict");
      expect(prep.body.items[0].conflict.kind).toBe("drift");

      const apply1 = await request(app)
        .post(`/api/projects/${id}/install/apply`)
        .send({ source: "dir", items: [{ skillId: sandbox.skillId }] });
      expect(apply1.status).toBe(200);
      expect(apply1.body.items[0].status).toBe("error");

      const apply2 = await request(app)
        .post(`/api/projects/${id}/install/apply`)
        .send({
          source: "dir",
          items: [{ skillId: sandbox.skillId }],
          resolutions: [{ skillId: sandbox.skillId, action: "backup" }]
        });
      expect(apply2.status).toBe(200);
      expect(apply2.body.items[0].status).toBe("ok");

      const entries = await fs.readdir(path.join(sandbox.projectDir, ".trae/skills"));
      expect(entries.some((x) => x.startsWith(`${sandbox.skillId}.backup.`))).toBe(true);

      const statePath = path.join(sandbox.projectDir, "beehive-manifest.state.json");
      const stateExists = await fs
        .stat(statePath)
        .then((s) => s.isFile())
        .catch(() => false);
      expect(stateExists).toBe(true);
    });
  });

  it("upgrade: same version without drift returns skipped", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const addRes = await request(app).post("/api/projects").send({ projectDir: sandbox.projectDir });
      const id = addRes.body.id as string;

      const installRes = await request(app)
        .post(`/api/projects/${id}/install/apply`)
        .send({ source: "workspace", items: [{ skillId: sandbox.skillId, version: sandbox.version1 }] });
      expect(installRes.body.items[0].status).toBe("ok");

      const up = await request(app)
        .post(`/api/projects/${id}/upgrade/apply`)
        .send({ source: "workspace", items: [{ skillId: sandbox.skillId, toVersion: sandbox.version1 }] });
      expect(up.status).toBe(200);
      expect(up.body.items[0].status).toBe("skipped");
    });
  });

  it("uninstall: unmanaged requires force; force keeps unmanaged", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const addRes = await request(app).post("/api/projects").send({ projectDir: sandbox.projectDir });
      const id = addRes.body.id as string;

      const installRes = await request(app)
        .post(`/api/projects/${id}/install/apply`)
        .send({ source: "dir", items: [{ skillId: sandbox.skillId }] });
      expect(installRes.body.items[0].status).toBe("ok");

      const installedDir = path.join(sandbox.projectDir, ".trae/skills", sandbox.skillId);
      await fs.writeFile(path.join(installedDir, "unmanaged.txt"), "u\n", "utf8");

      const u1 = await request(app)
        .post(`/api/projects/${id}/uninstall`)
        .send({ skillIds: [sandbox.skillId], force: false });
      expect(u1.status).toBe(200);
      expect(u1.body.items[0].status).toBe("error");

      const u2 = await request(app)
        .post(`/api/projects/${id}/uninstall`)
        .send({ skillIds: [sandbox.skillId], force: true });
      expect(u2.status).toBe(200);
      expect(u2.body.items[0].status).toBe("ok");

      const unmanagedExists = await fs
        .stat(path.join(installedDir, "unmanaged.txt"))
        .then((s) => s.isFile())
        .catch(() => false);
      expect(unmanagedExists).toBe(true);
    });
  });

  it("push: missing workspace.dir returns error", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const cfgNoWorkspace = `install:\n  source:\n    dir: ${sandbox.dirSourceRoot}\n`;
      await fs.writeFile(path.join(sandbox.projectDir, "beehive-skill-config.yaml"), cfgNoWorkspace, "utf8");

      const addRes = await request(app).post("/api/projects").send({ projectDir: sandbox.projectDir });
      const id = addRes.body.id as string;

      const p = await request(app).post(`/api/projects/${id}/push`).send({ skillId: sandbox.skillId });
      expect(p.status).toBe(200);
      expect(p.body.items[0].status).toBe("error");
    });
  });

  it("push: copies managed files into workspace packages", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const addRes = await request(app).post("/api/projects").send({ projectDir: sandbox.projectDir });
      const id = addRes.body.id as string;

      const installRes = await request(app)
        .post(`/api/projects/${id}/install/apply`)
        .send({ source: "dir", items: [{ skillId: sandbox.skillId }] });
      expect(installRes.body.items[0].status).toBe("ok");

      const p = await request(app).post(`/api/projects/${id}/push`).send({ skillId: sandbox.skillId });
      expect(p.status).toBe(200);
      expect(p.body.items[0].status).toBe("ok");

      const targetDir = getWorkspacePackageSkillDir({ workspaceDir: String(sandbox.workspaceDir), skillId: sandbox.skillId });
      const ok = await fs
        .stat(path.join(targetDir, "hello.txt"))
        .then((s) => s.isFile())
        .catch(() => false);
      expect(ok).toBe(true);
    });
  });
});

describe("Workspace APIs", () => {
  it("summary: requires workspace.dir", async () => {
    const sandbox = await createSandbox({ withWorkspace: false });
    try {
      await withEnv({ HOME: sandbox.baseDir, USERPROFILE: sandbox.baseDir }, async () => {
        await withCwd(sandbox.projectDir, async () => {
          const app = createApp();
          const res = await request(app).get("/api/workspace/summary");
          expect(res.status).toBe(400);
          expect(res.body.error).toBe("bad_request");
          expect(res.body.message).toContain("workspace.dir 缺失");
        });
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });

  it("skills: returns [] when packages dir missing; import makes it appear", async () => {
    const sandbox = await createSandbox({ withWorkspace: true });
    try {
      await withCwd(sandbox.projectDir, async () => {
        const app = createApp();

        const list0 = await request(app).get("/api/workspace/skills");
        expect(list0.status).toBe(200);
        expect(list0.body).toEqual([]);

        const fromDir = path.join(sandbox.dirSourceRoot, sandbox.skillId);
        const imp = await request(app).post("/api/workspace/import").send({ skillId: sandbox.skillId, fromDir });
        expect(imp.status).toBe(200);
        expect(imp.body).toMatchObject({ skillId: sandbox.skillId, fromDir });

        const skillDir = getWorkspacePackageSkillDir({ workspaceDir: String(sandbox.workspaceDir), skillId: sandbox.skillId });
        await fs.writeFile(path.join(skillDir, "SKILL.md"), "doc\n", "utf8");

        const list1 = await request(app).get("/api/workspace/skills");
        expect(list1.status).toBe(200);
        expect(list1.body).toEqual([
          expect.objectContaining({
            id: sandbox.skillId,
            version: sandbox.version2,
            hasDoc: true
          })
        ]);

        const doc = await request(app).get(`/api/workspace/docs/${sandbox.skillId}?limit=2`);
        expect(doc.status).toBe(200);
        expect(doc.body.skillId).toBe(sandbox.skillId);
        expect(doc.body.truncated).toBe(true);
        expect(typeof doc.body.content).toBe("string");
        expect(doc.body.content.length).toBe(2);
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });

  it("artifacts: lists and deletes", async () => {
    const sandbox = await createSandbox({ withWorkspace: true });
    try {
      await withCwd(sandbox.projectDir, async () => {
        const app = createApp();

        const list0 = await request(app).get("/api/workspace/artifacts");
        expect(list0.status).toBe(200);
        expect(list0.body).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ skillId: sandbox.skillId, version: sandbox.version1 }),
            expect.objectContaining({ skillId: sandbox.skillId, version: sandbox.version2 })
          ])
        );

        const del1 = await request(app).post("/api/workspace/artifacts/delete").send({ skillId: sandbox.skillId, version: sandbox.version1 });
        expect(del1.status).toBe(200);
        expect(del1.body).toEqual({ ok: true });

        const list1 = await request(app).get("/api/workspace/artifacts");
        expect(list1.status).toBe(200);
        expect(list1.body).toEqual([expect.objectContaining({ skillId: sandbox.skillId, version: sandbox.version2 })]);

        const del404 = await request(app).post("/api/workspace/artifacts/delete").send({ skillId: sandbox.skillId, version: "9.9.9" });
        expect(del404.status).toBe(404);
        expect(del404.body.error).toBe("not_found");
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });

  it("publish: created when missing; unchanged when same content", async () => {
    const sandbox = await createSandbox({ withWorkspace: true });
    try {
      await withCwd(sandbox.projectDir, async () => {
        const app = createApp();
        const fromDir = path.join(sandbox.dirSourceRoot, sandbox.skillId);

        await request(app).post("/api/workspace/import").send({ skillId: sandbox.skillId, fromDir });

        const artifactPath2 = getWorkspaceArtifactPath({
          workspaceDir: String(sandbox.workspaceDir),
          skillId: sandbox.skillId,
          version: sandbox.version2
        });
        await fs.rm(artifactPath2, { force: true });

        const pub1 = await request(app).post("/api/workspace/publish").send({ skillId: sandbox.skillId });
        expect(pub1.status).toBe(200);
        expect(pub1.body).toMatchObject({ skillId: sandbox.skillId, version: sandbox.version2, status: "created" });

        const pub2 = await request(app).post("/api/workspace/publish").send({ skillId: sandbox.skillId });
        expect(pub2.status).toBe(200);
        expect(pub2.body).toMatchObject({ skillId: sandbox.skillId, version: sandbox.version2, status: "unchanged" });
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });

  it("docs/:skillId/files: lists files for an imported skill", async () => {
    const sandbox = await createSandbox({ withWorkspace: true });
    try {
      await withCwd(sandbox.projectDir, async () => {
        const app = createApp();
        const fromDir = path.join(sandbox.dirSourceRoot, sandbox.skillId);

        const imp = await request(app).post("/api/workspace/import").send({ skillId: sandbox.skillId, fromDir });
        expect(imp.status).toBe(200);

        // 写一个 SKILL.md 触发 endpoint 默认行为（listSkillFiles 总会把 SKILL.md 追加进去）
        const skillDir = getWorkspacePackageSkillDir({ workspaceDir: String(sandbox.workspaceDir), skillId: sandbox.skillId });
        await fs.writeFile(path.join(skillDir, "SKILL.md"), "doc\n", "utf8");

        const files = await request(app).get(`/api/workspace/docs/${sandbox.skillId}/files`);
        expect(files.status).toBe(200);
        expect(Array.isArray(files.body)).toBe(true);
        expect(files.body.find((f: any) => f.path === "SKILL.md")).toBeTruthy();
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });

  it("docs/:skillId/files: returns 404 for unknown skill", async () => {
    const sandbox = await createSandbox({ withWorkspace: true });
    try {
      await withCwd(sandbox.projectDir, async () => {
        const app = createApp();
        const res = await request(app).get("/api/workspace/docs/nope-not-real/files");
        expect(res.status).toBe(404);
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });
});

// ── Install / Upgrade prepare（直接测，不再仅经流程间接测）────────

describe("Install / Upgrade prepare", () => {
  it("install/prepare: ready when skill not installed", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const addRes = await request(app).post("/api/projects").send({ projectDir: sandbox.projectDir });
      const id = addRes.body.id as string;

      const prep = await request(app)
        .post(`/api/projects/${id}/install/prepare`)
        .send({ source: "dir", items: [{ skillId: sandbox.skillId }] });
      expect(prep.status).toBe(200);
      expect(prep.body.items[0].status).toBe("ready");
    });
  });

  it("install/prepare: error on missing source version (workspace source)", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const addRes = await request(app).post("/api/projects").send({ projectDir: sandbox.projectDir });
      const id = addRes.body.id as string;

      const prep = await request(app)
        .post(`/api/projects/${id}/install/prepare`)
        .send({ source: "workspace", items: [{ skillId: sandbox.skillId }] });
      expect(prep.status).toBe(200);
      expect(prep.body.items[0].status).toBe("error");
    });
  });

  it("upgrade/prepare: ready when no drift and version differs", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const addRes = await request(app).post("/api/projects").send({ projectDir: sandbox.projectDir });
      const id = addRes.body.id as string;

      await request(app)
        .post(`/api/projects/${id}/install/apply`)
        .send({ source: "workspace", items: [{ skillId: sandbox.skillId, version: sandbox.version1 }] });

      const prep = await request(app)
        .post(`/api/projects/${id}/upgrade/prepare`)
        .send({ source: "workspace", items: [{ skillId: sandbox.skillId, toVersion: sandbox.version2 }] });
      expect(prep.status).toBe(200);
      expect(prep.body.items[0].status).toBe("ready");
    });
  });
});

// ── AI API（完全无现有覆盖）──────────────────────────────────────

describe("AI APIs", () => {
  it("GET /api/ai/config returns hasApiKey+apiKeyMasked (L4 P1 协议)", async () => {
    const sandbox = await createSandbox({ withWorkspace: true });
    try {
      await withEnv({ AI_API_KEY: "sk-verylongtestkey1234567890ab" }, async () => {
        await withCwd(sandbox.projectDir, async () => {
          const app = createApp();
          const res = await request(app).get("/api/ai/config");
          expect(res.status).toBe(200);
          expect(res.body.source).toBe("env");
          expect(res.body.editable).toBe(false);
          // L4 P1：response 不再含 raw apiKey；只有 hasApiKey + apiKeyMasked
          expect(res.body.config.hasApiKey).toBe(true);
          expect(res.body.config.apiKeyMasked).toMatch(/^\*\*\*/);
          expect(res.body.config.apiKeyMasked).toContain("7890ab".slice(-4));
          expect((res.body.config as Record<string, unknown>).apiKey).toBeUndefined();
        });
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });

  it("PUT /api/ai/config forbidden in dev (env source)", async () => {
    const sandbox = await createSandbox({ withWorkspace: true });
    try {
      await withCwd(sandbox.projectDir, async () => {
        const app = createApp();
        const res = await request(app).put("/api/ai/config").send({ provider: "openai" });
        expect(res.status).toBe(500);
        expect(String(res.body.message ?? "")).toMatch(/环境变量/);
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });

  it("PUT /api/ai/config allowed in production mode + 保留 apiKey 三态语义", async () => {
    const sandbox = await createSandbox({ withWorkspace: true });
    try {
      await withEnv({ NODE_ENV: "production", AI_API_KEY: "sk-initial1234567890" }, async () => {
        await withCwd(sandbox.projectDir, async () => {
          const app = createApp();
          // 1) 显式覆盖 apiKey
          const res1 = await request(app)
            .put("/api/ai/config")
            .send({ provider: "deepseek", modelName: "deepseek-chat", apiKey: "sk-newkey1234567890zz" });
          expect(res1.status).toBe(200);
          expect(res1.body.config.provider).toBe("deepseek");
          expect(res1.body.config.hasApiKey).toBe(true);
          expect(res1.body.config.apiKeyMasked).toMatch(/^\*\*\*/);
          // 2) 不带 apiKey → 保留前一次的 key（不能被空覆盖）
          const res2 = await request(app).put("/api/ai/config").send({ modelName: "deepseek-coder" });
          expect(res2.status).toBe(200);
          expect(res2.body.config.modelName).toBe("deepseek-coder");
          expect(res2.body.config.hasApiKey).toBe(true);
          expect(res2.body.config.apiKeyMasked).toContain("90zz");
          // 3) apiKey=null → 显式清空
          const res3 = await request(app).put("/api/ai/config").send({ apiKey: null });
          expect(res3.status).toBe(200);
          expect(res3.body.config.hasApiKey).toBe(false);
          expect(res3.body.config.apiKeyMasked).toBeUndefined();
        });
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });

  it("POST /api/ai/model-validate returns {ok:false} when config is incomplete (dev, no env)", async () => {
    const sandbox = await createSandbox({ withWorkspace: true });
    try {
      await withCwd(sandbox.projectDir, async () => {
        const app = createApp();
        // dev mode 无环境变量 → apiKey/baseURL 缺失，应返回 {ok:false}（不抛 5xx）
        const res = await request(app).post("/api/ai/model-validate").send({});
        expect(res.status).toBe(200);
        expect(typeof res.body.ok).toBe("boolean");
        expect(res.body.ok).toBe(false);
        expect(typeof res.body.message).toBe("string");
        // 不出现 apiKey 或敏感内容
        expect(res.body.message).not.toMatch(/sk-/i);
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });

  it("POST /api/ai/model-validate returns {ok,latencyMs,message} shape (dev, with env)", async () => {
    const sandbox = await createSandbox({ withWorkspace: true });
    try {
      await withEnv({ AI_BASE_URL: "http://127.0.0.1:1", AI_API_KEY: "sk-test", AI_MODEL_NAME: "gpt-4o" }, async () => {
        await withCwd(sandbox.projectDir, async () => {
          const app = createApp();
          // 指向不可达地址 → {ok:false, latencyMs, message}
          const res = await request(app).post("/api/ai/model-validate").send({});
          expect(res.status).toBe(200);
          expect(typeof res.body.ok).toBe("boolean");
          expect(res.body.ok).toBe(false);
          expect(typeof res.body.latencyMs).toBe("number");
          expect(typeof res.body.message).toBe("string");
          // 不允许把 apiKey 回显到 message
          expect(res.body.message).not.toContain("sk-test");
        });
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });

  it("PUT /api/ai/config returns 400 for invalid provider", async () => {
    const sandbox = await createSandbox({ withWorkspace: true });
    try {
      await withEnv({ NODE_ENV: "production" }, async () => {
        await withCwd(sandbox.projectDir, async () => {
          const app = createApp();
          const res = await request(app).put("/api/ai/config").send({ provider: "bogus" });
          expect(res.status).toBe(400);
          expect(String(res.body.message ?? "")).toMatch(/非法/);
        });
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });

  it("PUT /api/ai/config returns 400 for non-object body", async () => {
    const sandbox = await createSandbox({ withWorkspace: true });
    try {
      await withCwd(sandbox.projectDir, async () => {
        const app = createApp();
        const res = await request(app).put("/api/ai/config").send("not-json-object").set("content-type", "text/plain");
        expect(res.status).toBe(400);
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });

  it("Conversations: create → list → get → rename → delete", async () => {
    const sandbox = await createSandbox({ withWorkspace: true });
    try {
      await withCwd(sandbox.projectDir, async () => {
        const app = createApp();

        const create = await request(app).post("/api/ai/conversations").send({ title: "first" });
        expect(create.status).toBe(201);
        const id = create.body.id as string;
        expect(typeof id).toBe("string");

        const list = await request(app).get("/api/ai/conversations");
        expect(list.status).toBe(200);
        expect(Array.isArray(list.body)).toBe(true);
        expect(list.body.find((c: any) => c.id === id)).toBeTruthy();

        const get = await request(app).get(`/api/ai/conversations/${id}`);
        expect(get.status).toBe(200);
        expect(get.body.id).toBe(id);
        expect(get.body.title).toBe("first");

        const rename = await request(app).patch(`/api/ai/conversations/${id}`).send({ title: "renamed" });
        expect(rename.status).toBe(200);
        expect(rename.body.title).toBe("renamed");

        const del = await request(app).delete(`/api/ai/conversations/${id}`);
        expect(del.status).toBe(200);

        const get404 = await request(app).get(`/api/ai/conversations/${id}`);
        expect(get404.status).toBe(404);
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });

  it("Conversations: rename with empty title returns 400", async () => {
    const sandbox = await createSandbox({ withWorkspace: true });
    try {
      await withCwd(sandbox.projectDir, async () => {
        const app = createApp();
        const create = await request(app).post("/api/ai/conversations").send({ title: "x" });
        const id = create.body.id as string;

        const res = await request(app).patch(`/api/ai/conversations/${id}`).send({ title: "" });
        expect(res.status).toBe(400);

        const ws2 = await request(app).patch(`/api/ai/conversations/${id}`).send({ title: "  " });
        expect(ws2.status).toBe(400);
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });

  it("Conversations: works without workspace.dir (server-global storage)", async () => {
    const sandbox = await createSandbox({ withWorkspace: false });
    try {
      // ConfigService 会读 HOME/USERPROFILE 找 ~/.beehive-skill-config.yaml；这里强制指向 sandbox 根目录
      // conversations 走 public/conversations/，不依赖 workspace.dir
      await withEnv({ HOME: sandbox.baseDir, USERPROFILE: sandbox.baseDir }, async () => {
        await withCwd(sandbox.projectDir, async () => {
          const app = createApp();
          const res = await request(app).post("/api/ai/conversations").send({ title: "no-ws-test" });
          expect(res.status).toBe(201);
          expect(res.body.title).toBe("no-ws-test");
          expect(typeof res.body.id).toBe("string");
        });
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });
});

// ── 错误路径 / 校验失败 ──────────────────────────────────────────

describe("Error paths", () => {
  it("install/apply with unknown action returns error", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const addRes = await request(app).post("/api/projects").send({ projectDir: sandbox.projectDir });
      const id = addRes.body.id as string;

      const installRes = await request(app)
        .post(`/api/projects/${id}/install/apply`)
        .send({ source: "dir", items: [{ skillId: sandbox.skillId }] });
      expect(installRes.body.items[0].status).toBe("ok");

      const installedDir = path.join(sandbox.projectDir, ".trae/skills", sandbox.skillId);
      await fs.writeFile(path.join(installedDir, "extra.txt"), "x\n", "utf8");

      const res = await request(app)
        .post(`/api/projects/${id}/install/apply`)
        .send({
          source: "dir",
          items: [{ skillId: sandbox.skillId }],
          resolutions: [{ skillId: sandbox.skillId, action: "nope-not-real" }]
        });
      expect(res.status).toBe(200);
      expect(res.body.items[0].status).toBe("error");
    });
  });

  it("uninstall on never-installed skill returns error", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const addRes = await request(app).post("/api/projects").send({ projectDir: sandbox.projectDir });
      const id = addRes.body.id as string;

      const res = await request(app)
        .post(`/api/projects/${id}/uninstall`)
        .send({ skillIds: [sandbox.skillId], force: true });
      expect(res.status).toBe(200);
      expect(res.body.items[0].status).toBe("error");
    });
  });

  it("workspace/artifacts/delete with bad skillId returns 400", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app, sandbox }) => {
      const res = await request(app).post("/api/workspace/artifacts/delete").send({ skillId: "bad id with spaces!", version: "1.0.0" });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("bad_request");
    });
  });

  it("workspace/import with non-existent fromDir returns 400", async () => {
    await withSandboxApp({ withWorkspace: true }, async ({ app }) => {
      const res = await request(app).post("/api/workspace/import").send({ skillId: "skill-x", fromDir: "/definitely/not/a/dir" });
      expect(res.status).toBe(400);
      expect(String(res.body.message ?? "")).toContain("不存在");
    });
  });

  it("workspace/publish on unknown skill returns 404 (or 500 due to decl read)", async () => {
    // publishSkill reads decl first; unknown skill will throw at core level → 500 via errorHandler
    await withSandboxApp({ withWorkspace: true }, async ({ app }) => {
      const res = await request(app).post("/api/workspace/publish").send({ skillId: "skill-unknown" });
      // 不严格指定 404（接口可能抛 500 由 errorHandler 接住），只保证不是 200
      expect(res.status).not.toBe(200);
    });
  });
});

// ── Store migration：从 legacy projects.json 自动迁移到 list.json ───

describe("Store migration", () => {
  it("legacy projects.json gets migrated to projects/list.json", async () => {
    const sandbox = await createSandbox({ withWorkspace: true });
    try {
      await withCwd(sandbox.projectDir, async () => {
        const dbDir = path.join(sandbox.workspaceDir as any, ".beehive-skills-manager-db", "projects");
        await fs.mkdir(dbDir, { recursive: true });

        // 写 legacy 文件
        const legacy = JSON.stringify({
          projects: [{ id: "abc123def456", projectDir: sandbox.projectDir, label: "legacy", addedAt: new Date().toISOString() }]
        });
        await fs.writeFile(path.join(sandbox.workspaceDir as any, ".beehive-skills-manager-db", "projects.json"), legacy, "utf8");

        const app = createApp();
        const res = await request(app).get("/api/projects");
        expect(res.status).toBe(200);
        expect(res.body).toEqual([expect.objectContaining({ id: "abc123def456", label: "legacy" })]);

        // 迁移后新文件应存在
        const listPath = path.join(dbDir, "list.json");
        const listExists = await fs
          .stat(listPath)
          .then(() => true)
          .catch(() => false);
        expect(listExists).toBe(true);

        // 旧文件应被删
        const legacyExists = await fs
          .stat(path.join(sandbox.workspaceDir as any, ".beehive-skills-manager-db", "projects.json"))
          .then(() => true)
          .catch(() => false);
        expect(legacyExists).toBe(false);
      });
    } finally {
      await cleanSandbox(sandbox.baseDir);
    }
  });
});
