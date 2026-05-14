import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { withTempDir } from "../test-utils/temp.js";
import { buildBaselineFromSkillDir } from "./baseline.js";
import { SKILL_DECL_FILENAME, SKILL_META_FILENAME } from "./layout.js";

describe("baseline", () => {
  it("builds baseline excluding tool files and computes contentHash", async () => {
    await withTempDir(async (dir) => {
      const skillDir = path.join(dir, "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });

      await fs.writeFile(path.join(skillDir, SKILL_META_FILENAME), "{}", "utf8");
      await fs.writeFile(path.join(skillDir, SKILL_DECL_FILENAME), "{}", "utf8");
      await fs.writeFile(path.join(skillDir, "SKILL.local.md"), "local", "utf8");
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "hello", "utf8");
      await fs.mkdir(path.join(skillDir, "dir"), { recursive: true });
      await fs.writeFile(path.join(skillDir, "dir", "a.txt"), "a", "utf8");

      const baseline = await buildBaselineFromSkillDir({ skillDir });

      expect(baseline.files.map((f) => f.path)).toEqual([SKILL_DECL_FILENAME, "dir/a.txt", "SKILL.md"]);
      expect(typeof baseline.contentHash).toBe("string");
      expect(baseline.contentHash?.length).toBeGreaterThan(0);
    });
  });

  it("keeps contentHash stable when only updatedAt/contentHash change in beehive-skill.json", async () => {
    await withTempDir(async (dir) => {
      const skillDir = path.join(dir, "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });

      await fs.writeFile(
        path.join(skillDir, SKILL_DECL_FILENAME),
        JSON.stringify(
          {
            id: "skill-foo",
            version: "1.0.0",
            targets: ["trae"],
            updatedAt: "2026-01-01T00:00:00.000Z",
            contentHash: "old"
          },
          null,
          2
        ),
        "utf8"
      );
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "hello", "utf8");

      const before = await buildBaselineFromSkillDir({ skillDir });

      await fs.writeFile(
        path.join(skillDir, SKILL_DECL_FILENAME),
        JSON.stringify(
          {
            id: "skill-foo",
            version: "1.0.0",
            targets: ["trae"],
            updatedAt: "2026-02-02T00:00:00.000Z",
            contentHash: "new"
          },
          null,
          2
        ),
        "utf8"
      );

      const after = await buildBaselineFromSkillDir({ skillDir });

      expect(before.contentHash).toBe(after.contentHash);
      expect(before.files.find((f) => f.path === SKILL_DECL_FILENAME)?.sha256).not.toBe(
        after.files.find((f) => f.path === SKILL_DECL_FILENAME)?.sha256
      );
    });
  });
});
