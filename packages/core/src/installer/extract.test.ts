import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { withTempDir } from "../test-utils/temp.js";
import { extractTarballToDir, sanitizeTarEntryPath } from "./extract.js";

describe("extract", () => {
  it("rejects path traversal", () => {
    expect(() => sanitizeTarEntryPath("../evil.txt")).toThrow(/路径穿越|非法路径/);
    expect(() => sanitizeTarEntryPath("package/../evil.txt")).toThrow(/路径穿越|非法路径/);
    expect(() => sanitizeTarEntryPath("C:/evil.txt")).toThrow(/非法路径/);
    expect(() => sanitizeTarEntryPath("\\\\server\\share\\a.txt")).toThrow(/非法路径/);
  });

  it("extracts a normal npm-style tarball (package/*) into dest dir", async () => {
    await withTempDir(async (dir) => {
      const pkgDir = path.join(dir, "package");
      await fs.mkdir(pkgDir, { recursive: true });
      await fs.writeFile(path.join(pkgDir, "SKILL.md"), "hello", "utf8");

      const tgz = path.join(os.tmpdir(), `beehive-skill-test-${Date.now()}.tgz`);
      const mod = (await import("tar")) as any;
      const tar = mod.default ?? mod;
      await tar.c({ gzip: true, cwd: dir, file: tgz }, ["package"]);
      const buf = await fs.readFile(tgz);
      await fs.rm(tgz, { force: true });

      const dest = path.join(dir, "out");
      await extractTarballToDir({ tarball: buf, destDir: dest });
      await expect(fs.readFile(path.join(dest, "SKILL.md"), "utf8")).resolves.toBe("hello");
    });
  });
});
