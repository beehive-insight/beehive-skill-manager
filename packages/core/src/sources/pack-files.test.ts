import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { withTempDir } from "../test-utils/temp.js";
import { PackFilesError, resolveSkillFiles, resolveSkillFilesWithExistence, validateFilesPaths } from "./pack-files.js";
import { SKILL_DECL_FILENAME } from "../skills/layout.js";

describe("validateFilesPaths", () => {
  it("accepts valid relative paths", async () => {
    await withTempDir(async (dir) => {
      expect(() => validateFilesPaths({ skillDir: dir, files: ["a.txt", "dir/b.txt", "dir/sub/c.txt"] })).not.toThrow();
    });
  });

  it("rejects absolute paths", async () => {
    await withTempDir(async (dir) => {
      expect(() => validateFilesPaths({ skillDir: dir, files: ["/etc/passwd"] })).toThrow(PackFilesError);
      expect(() => validateFilesPaths({ skillDir: dir, files: ["C:\\Windows\\System32"] })).toThrow(PackFilesError);
    });
  });

  it("rejects path traversal", async () => {
    await withTempDir(async (dir) => {
      expect(() => validateFilesPaths({ skillDir: dir, files: ["../outside"] })).toThrow(PackFilesError);
      expect(() => validateFilesPaths({ skillDir: dir, files: ["foo/../../bar"] })).toThrow(PackFilesError);
    });
  });

  it("rejects empty or non-string items", async () => {
    await withTempDir(async (dir) => {
      expect(() => validateFilesPaths({ skillDir: dir, files: [""] })).toThrow(PackFilesError);
      expect(() => validateFilesPaths({ skillDir: dir, files: ["valid.txt", "", "also.txt"] })).toThrow(PackFilesError);
      expect(() => validateFilesPaths({ skillDir: dir, files: [123 as unknown as string] })).toThrow(PackFilesError);
    });
  });

  it("rejects whitespace-only strings", async () => {
    await withTempDir(async (dir) => {
      expect(() => validateFilesPaths({ skillDir: dir, files: ["   "] })).toThrow(PackFilesError);
    });
  });
});

describe("resolveSkillFiles", () => {
  it("always includes beehive-skill.json and SKILL.md", async () => {
    await withTempDir(async (dir) => {
      const result = await resolveSkillFiles({ skillDir: dir, declFiles: [] });
      expect(result).toContain("beehive-skill.json");
      expect(result).toContain("SKILL.md");
    });
  });

  it("deduplicates forced and declared files", async () => {
    await withTempDir(async (dir) => {
      const result = await resolveSkillFiles({ skillDir: dir, declFiles: ["SKILL.md", "a.txt"] });
      expect(result.filter((f) => f === "SKILL.md").length).toBe(1);
      expect(result).toContain("beehive-skill.json");
      expect(result).toContain("a.txt");
    });
  });

  it("returns sorted array", async () => {
    await withTempDir(async (dir) => {
      const result = await resolveSkillFiles({ skillDir: dir, declFiles: ["z.txt", "a.txt", "m.txt"] });
      expect(result).toEqual(["a.txt", "beehive-skill.json", "m.txt", "SKILL.md", "z.txt"]);
    });
  });

  it("trims file paths", async () => {
    await withTempDir(async (dir) => {
      const result = await resolveSkillFiles({ skillDir: dir, declFiles: ["  a.txt  ", "b/c.txt  "] });
      expect(result).toContain("a.txt");
      expect(result).toContain("b/c.txt");
    });
  });

  it("with undefined declFiles, falls back to full skillDir scan", async () => {
    await withTempDir(async (dir) => {
      // 空目录：全扫结果为空（这是相对 dir-source 常见用法）。
      const emptyResult = await resolveSkillFiles({ skillDir: dir, declFiles: undefined });
      expect(emptyResult).toEqual([]);

      // 非空目录：返回 skillDir 中所有文件的相对路径（不区分 forced / declared）。
      await fs.writeFile(path.join(dir, "a.txt"), "a", "utf8");
      await fs.writeFile(path.join(dir, "b.txt"), "b", "utf8");
      await fs.writeFile(path.join(dir, SKILL_DECL_FILENAME), "{}", "utf8");
      const fullResult = await resolveSkillFiles({ skillDir: dir, declFiles: undefined });
      expect(fullResult).toEqual(["a.txt", "b.txt", SKILL_DECL_FILENAME]);
    });
  });

  it("validates paths during resolution", async () => {
    await withTempDir(async (dir) => {
      expect(() => resolveSkillFiles({ skillDir: dir, declFiles: ["/etc/passwd"] })).rejects.toThrow(PackFilesError);
    });
  });
});

describe("resolveSkillFilesWithExistence", () => {
  it("detects missing files", async () => {
    await withTempDir(async (dir) => {
      await fs.writeFile(path.join(dir, "beehive-skill.json"), "{}", "utf8");
      await fs.writeFile(path.join(dir, "SKILL.md"), "# Skill", "utf8");
      await fs.writeFile(path.join(dir, "a.txt"), "content", "utf8");

      const { files, missing } = await resolveSkillFilesWithExistence({
        skillDir: dir,
        declFiles: ["a.txt", "missing.txt"]
      });

      expect(files).toContain("beehive-skill.json");
      expect(files).toContain("SKILL.md");
      expect(files).toContain("a.txt");
      expect(missing).toContain("missing.txt");
    });
  });

  it("returns empty missing when all files exist", async () => {
    await withTempDir(async (dir) => {
      await fs.writeFile(path.join(dir, "beehive-skill.json"), "{}", "utf8");
      await fs.writeFile(path.join(dir, "SKILL.md"), "# Skill", "utf8");
      await fs.writeFile(path.join(dir, "a.txt"), "content", "utf8");

      const { files, missing } = await resolveSkillFilesWithExistence({
        skillDir: dir,
        declFiles: ["a.txt"]
      });

      expect(missing).toHaveLength(0);
      expect(files).toContain("a.txt");
    });
  });
});
