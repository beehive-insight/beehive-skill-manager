import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { withTempDir } from "../test-utils/temp.js";
import type { BeehiveSkillMeta } from "../types.js";
import { SKILL_META_FILENAME } from "./layout.js";
import { readSkillMeta, writeSkillMeta } from "./meta.js";

describe("skill meta", () => {
  it("writes and reads back beehive-skill.meta.json", async () => {
    await withTempDir(async (dir) => {
      const p = path.join(dir, SKILL_META_FILENAME);
      const meta: BeehiveSkillMeta = {
        id: "skill-foo",
        packageName: "@beehive/skill-foo",
        version: "1.2.3",
        target: "trae",
        installedAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
        source: "workspace"
      };

      await writeSkillMeta(p, meta);
      const out = await readSkillMeta(p);
      expect(out).toEqual(meta);
    });
  });

  it("throws on missing required fields", async () => {
    await withTempDir(async (dir) => {
      const p = path.join(dir, SKILL_META_FILENAME);
      await fs.writeFile(p, JSON.stringify({ id: "skill-foo" }), "utf8");
      await expect(readSkillMeta(p)).rejects.toThrow(/字段缺失或非法/);
    });
  });
});
