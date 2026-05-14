import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { withTempDir } from "../test-utils/temp.js";
import { packDirToTgzFile, readFileAsBuffer } from "./pack.js";
import { SKILL_DECL_FILENAME } from "../skills/layout.js";
import { extractTarballToDir } from "../installer/extract.js";

describe("packDirToTgzFile with declFiles", () => {
  it("only packs files specified in declFiles plus forced files", async () => {
    await withTempDir(async (dir) => {
      await fs.writeFile(path.join(dir, SKILL_DECL_FILENAME), JSON.stringify({ id: "test", version: "1.0.0" }), "utf8");
      await fs.writeFile(path.join(dir, "SKILL.md"), "# Skill", "utf8");
      await fs.writeFile(path.join(dir, "a.txt"), "content a", "utf8");
      await fs.writeFile(path.join(dir, "b.txt"), "content b", "utf8");
      await fs.writeFile(path.join(dir, "secret.env"), "SECRET=value", "utf8");
      await fs.mkdir(path.join(dir, "sub"), { recursive: true });
      await fs.writeFile(path.join(dir, "sub", "c.txt"), "content c", "utf8");

      const outFile = path.join(dir, "out.tgz");
      await packDirToTgzFile({
        sourceDir: dir,
        outFile,
        declFiles: ["a.txt", "sub/"]
      });

      expect(await fs.stat(outFile)).toBeTruthy();

      const extractDir = path.join(dir, "extracted");
      const tarball = await readFileAsBuffer(outFile);
      await extractTarballToDir({ tarball, destDir: extractDir });

      const extractedFiles = await fs.readdir(extractDir);
      expect(extractedFiles).toContain("a.txt");
      expect(extractedFiles).toContain("sub");
      expect(extractedFiles).toContain(SKILL_DECL_FILENAME);
      expect(extractedFiles).toContain("SKILL.md");
      expect(extractedFiles).not.toContain("b.txt");
      expect(extractedFiles).not.toContain("secret.env");
    });
  });

  it("with empty declFiles, only includes forced files (beehive-skill.json + SKILL.md)", async () => {
    await withTempDir(async (dir) => {
      await fs.writeFile(path.join(dir, SKILL_DECL_FILENAME), JSON.stringify({ id: "test", version: "1.0.0" }), "utf8");
      await fs.writeFile(path.join(dir, "SKILL.md"), "# Skill", "utf8");
      await fs.writeFile(path.join(dir, "a.txt"), "content a", "utf8");

      const outFile = path.join(dir, "out.tgz");
      await packDirToTgzFile({
        sourceDir: dir,
        outFile,
        declFiles: []
      });

      const extractDir = path.join(dir, "extracted");
      const tarball = await readFileAsBuffer(outFile);
      await extractTarballToDir({ tarball, destDir: extractDir });

      const extractedFiles = await fs.readdir(extractDir);
      expect(extractedFiles).toContain(SKILL_DECL_FILENAME);
      expect(extractedFiles).toContain("SKILL.md");
      expect(extractedFiles).not.toContain("a.txt");
    });
  });

  it("deduplicates when declFiles includes beehive-skill.json or SKILL.md", async () => {
    await withTempDir(async (dir) => {
      await fs.writeFile(path.join(dir, SKILL_DECL_FILENAME), JSON.stringify({ id: "test", version: "1.0.0" }), "utf8");
      await fs.writeFile(path.join(dir, "SKILL.md"), "# Skill", "utf8");
      await fs.writeFile(path.join(dir, "a.txt"), "content a", "utf8");

      const outFile = path.join(dir, "out.tgz");
      await packDirToTgzFile({
        sourceDir: dir,
        outFile,
        declFiles: ["SKILL.md", "a.txt"]
      });

      const extractDir = path.join(dir, "extracted");
      const tarball = await readFileAsBuffer(outFile);
      await extractTarballToDir({ tarball, destDir: extractDir });

      const extractedFiles = await fs.readdir(extractDir);
      expect(extractedFiles).toContain(SKILL_DECL_FILENAME);
      expect(extractedFiles).toContain("SKILL.md");
      expect(extractedFiles).toContain("a.txt");
    });
  });
});
