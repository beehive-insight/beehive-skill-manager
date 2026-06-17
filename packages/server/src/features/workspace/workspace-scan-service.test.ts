// workspace-scan-service.test.ts — 单元测试
//
// 覆盖：getSummary / listSkills / listArtifacts / deleteArtifact / readSkillDoc / listSkillFiles
// 通过 process.cwd() 间接读 beehive-skill-config.yaml；用 withCwd 隔离测试。

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  deleteArtifact,
  getSummary,
  listArtifacts,
  listSkillFiles,
  listSkills,
  readSkillDoc
} from "./workspace-scan-service.js";

async function withWorkspace<T>(fn: (ctx: { baseDir: string; workspaceDir: string }) => Promise<T>): Promise<T> {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "workspace-scan-test-"));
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

describe("getSummary", () => {
  it("returns workspaceDir / packagesDir / storageDir + existence flags", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const out = await getSummary();
      expect(out.workspaceDir).toBe(workspaceDir);
      expect(out.packagesDir).toBe(path.join(workspaceDir, "packages"));
      expect(out.storageDir).toBe(path.join(workspaceDir, "storage"));
      expect(out.packagesExists).toBe(false);
      expect(out.storageExists).toBe(false);
    });
  });

  it("marks packagesExists=true after packages dir is created", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      await fs.mkdir(path.join(workspaceDir, "packages"), { recursive: true });
      const out = await getSummary();
      expect(out.packagesExists).toBe(true);
    });
  });

  it("throws when workspace.dir missing", async () => {
    const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "no-ws-"));
    try {
      await fs.writeFile(path.join(baseDir, "beehive-skill-config.yaml"), `targets:\n  default: trae\n`, "utf-8");
      const prev = process.cwd();
      process.chdir(baseDir);
      try {
        await expect(getSummary()).rejects.toThrow(/workspace\.dir/);
      } finally {
        process.chdir(prev);
      }
    } finally {
      await fs.rm(baseDir, { recursive: true, force: true });
    }
  });
});

describe("listSkills", () => {
  it("returns [] when packages dir missing", async () => {
    await withWorkspace(async () => {
      const out = await listSkills();
      expect(out).toEqual([]);
    });
  });

  it("lists skills sorted by id with version from decl", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const packages = path.join(workspaceDir, "packages");
      await fs.mkdir(path.join(packages, "skill-a"), { recursive: true });
      await fs.mkdir(path.join(packages, "skill-b"), { recursive: true });
      await fs.writeFile(
        path.join(packages, "skill-a", "beehive-skill.json"),
        JSON.stringify({ id: "skill-a", version: "1.0.0" })
      );
      await fs.writeFile(
        path.join(packages, "skill-b", "beehive-skill.json"),
        JSON.stringify({ id: "skill-b", version: "2.1.0" })
      );

      const out = await listSkills();
      expect(out.map((s) => s.id)).toEqual(["skill-a", "skill-b"]);
      expect(out[0].version).toBe("1.0.0");
      expect(out[1].version).toBe("2.1.0");
    });
  });

  it("includes hasDoc=true when SKILL.md present", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const skillDir = path.join(workspaceDir, "packages", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(path.join(skillDir, "beehive-skill.json"), JSON.stringify({ id: "skill-foo", version: "1.0.0" }));
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "doc\n");

      const out = await listSkills();
      expect(out[0].hasDoc).toBe(true);
    });
  });

  it("skips entries whose id is not a valid skillId", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const packages = path.join(workspaceDir, "packages");
      await fs.mkdir(path.join(packages, "GOOD"), { recursive: true });
      await fs.mkdir(path.join(packages, "bad name with spaces"), { recursive: true });
      await fs.writeFile(path.join(packages, "GOOD", "beehive-skill.json"), JSON.stringify({ id: "GOOD", version: "1.0.0" }));

      const out = await listSkills();
      expect(out.map((s) => s.id)).toEqual(["GOOD"]);
    });
  });

  it("captures errors when decl cannot be parsed", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const skillDir = path.join(workspaceDir, "packages", "broken");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(path.join(skillDir, "beehive-skill.json"), "{not json");

      const out = await listSkills();
      expect(out).toHaveLength(1);
      expect(out[0].version).toBeUndefined();
      expect(out[0].errors).toBeDefined();
      expect(out[0].errors!.length).toBeGreaterThan(0);
    });
  });
});

describe("listArtifacts", () => {
  it("returns [] when storage dir missing", async () => {
    await withWorkspace(async () => {
      const out = await listArtifacts();
      expect(out).toEqual([]);
    });
  });

  it("lists tgz artifacts grouped by skillId", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const base = path.join(workspaceDir, "storage", "skill-foo");
      await fs.mkdir(base, { recursive: true });
      await fs.writeFile(path.join(base, "skill-foo@1.0.0.tgz"), "tgz1");
      await fs.writeFile(path.join(base, "skill-foo@2.0.0.tgz"), "tgz2");

      const out = await listArtifacts();
      expect(out).toHaveLength(2);
      expect(out.map((a) => a.version).sort()).toEqual(["1.0.0", "2.0.0"]);
      expect(out[0].size).toBeGreaterThan(0);
    });
  });

  it("skips non-tgz files and non-file entries", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const base = path.join(workspaceDir, "storage", "skill-bar");
      await fs.mkdir(base, { recursive: true });
      await fs.writeFile(path.join(base, "skill-bar@1.0.0.tgz"), "tgz");
      await fs.writeFile(path.join(base, "notes.txt"), "ignored");
      await fs.mkdir(path.join(base, "subdir"), { recursive: true });

      const out = await listArtifacts();
      expect(out).toHaveLength(1);
    });
  });
});

describe("deleteArtifact", () => {
  it("returns { deleted: true } and removes file", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const p = path.join(workspaceDir, "storage", "skill-x", "skill-x@1.0.0.tgz");
      await fs.mkdir(path.dirname(p), { recursive: true });
      await fs.writeFile(p, "tgz");

      const out = await deleteArtifact({ skillId: "skill-x", version: "1.0.0" });
      expect(out.deleted).toBe(true);
      await expect(fs.stat(p)).rejects.toThrow();
    });
  });

  it("returns { deleted: false } when artifact missing", async () => {
    await withWorkspace(async () => {
      const out = await deleteArtifact({ skillId: "skill-x", version: "9.9.9" });
      expect(out.deleted).toBe(false);
    });
  });

  it("throws when skillId is invalid (badRequest)", async () => {
    await withWorkspace(async () => {
      await expect(deleteArtifact({ skillId: "bad id!", version: "1.0.0" })).rejects.toThrow();
    });
  });
});

describe("readSkillDoc", () => {
  it("returns { notFound: true } when file missing", async () => {
    await withWorkspace(async () => {
      const out = await readSkillDoc({ skillId: "skill-foo" });
      expect(out).toEqual({ notFound: true });
    });
  });

  it("returns full content when within limit", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const skillDir = path.join(workspaceDir, "packages", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "hello\n");

      const out = await readSkillDoc({ skillId: "skill-foo" });
      expect(out).not.toEqual({ notFound: true });
      expect((out as any).content).toBe("hello\n");
      expect((out as any).truncated).toBeUndefined();
    });
  });

  it("returns truncated content when over limit", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const skillDir = path.join(workspaceDir, "packages", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "x".repeat(100));

      const out = await readSkillDoc({ skillId: "skill-foo", limit: 10 });
      expect((out as any).truncated).toBe(true);
      expect((out as any).content.length).toBe(10);
      expect((out as any).totalSize).toBe(100);
    });
  });

  it("reads a custom file (not just SKILL.md)", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const skillDir = path.join(workspaceDir, "packages", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.mkdir(path.join(skillDir, "sub"), { recursive: true });
      await fs.writeFile(path.join(skillDir, "sub", "notes.md"), "notes\n");

      const out = await readSkillDoc({ skillId: "skill-foo", file: "sub/notes.md" });
      expect((out as any).content).toBe("notes\n");
    });
  });
});

describe("listSkillFiles", () => {
  it("returns { notFound: true } when decl missing", async () => {
    await withWorkspace(async () => {
      const out = await listSkillFiles({ skillId: "skill-foo" });
      expect(out).toEqual({ notFound: true });
    });
  });

  it("lists files from decl.files", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const skillDir = path.join(workspaceDir, "packages", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(
        path.join(skillDir, "beehive-skill.json"),
        JSON.stringify({ id: "skill-foo", version: "1.0.0", files: ["a.txt", "b.txt"] })
      );
      await fs.writeFile(path.join(skillDir, "a.txt"), "a");
      await fs.writeFile(path.join(skillDir, "b.txt"), "bb");

      const out = await listSkillFiles({ skillId: "skill-foo" }) as any[];
      expect(out.map((f) => f.path)).toEqual(["a.txt", "b.txt"]);
      expect(out.every((f) => f.type === "file")).toBe(true);
    });
  });

  it("always appends SKILL.md when present on disk", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const skillDir = path.join(workspaceDir, "packages", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(
        path.join(skillDir, "beehive-skill.json"),
        JSON.stringify({ id: "skill-foo", version: "1.0.0", files: [] })
      );
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "doc");

      const out = await listSkillFiles({ skillId: "skill-foo" }) as any[];
      expect(out.find((f) => f.path === "SKILL.md")).toBeTruthy();
    });
  });

  it("skips files listed in decl but missing on disk", async () => {
    await withWorkspace(async ({ workspaceDir }) => {
      const skillDir = path.join(workspaceDir, "packages", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(
        path.join(skillDir, "beehive-skill.json"),
        JSON.stringify({ id: "skill-foo", version: "1.0.0", files: ["exists.txt", "missing.txt"] })
      );
      await fs.writeFile(path.join(skillDir, "exists.txt"), "x");

      const out = await listSkillFiles({ skillId: "skill-foo" }) as any[];
      expect(out.find((f) => f.path === "exists.txt")).toBeTruthy();
      expect(out.find((f) => f.path === "missing.txt")).toBeUndefined();
    });
  });
});
