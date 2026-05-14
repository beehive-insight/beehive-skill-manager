import fs from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { withTempDir } from "../test-utils/temp.js";
import { fileExists } from "../utils/fs.js";
import { SKILL_DECL_FILENAME, SKILL_META_FILENAME } from "./layout.js";
import { readSkillMeta } from "./meta.js";

describe("skill meta migration", () => {
  it("migrates legacy beehive-skill.json meta to beehive-skill.meta.json", async () => {
    await withTempDir(async (dir) => {
      const skillDir = path.join(dir, "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });

      const legacyPath = path.join(skillDir, SKILL_DECL_FILENAME);
      await fs.writeFile(
        legacyPath,
        JSON.stringify({
          id: "skill-foo",
          packageName: "@beehive/skill-foo",
          version: "1.2.3",
          target: "trae",
          installedAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
          source: "workspace"
        }),
        "utf8"
      );

      const metaPath = path.join(skillDir, SKILL_META_FILENAME);
      const meta = await readSkillMeta(metaPath);
      expect(meta?.id).toBe("skill-foo");
      expect(await fileExists(metaPath)).toBe(true);
      expect(await fileExists(legacyPath)).toBe(false);
    });
  });

  it("does not treat declaration beehive-skill.json as meta when meta missing", async () => {
    await withTempDir(async (dir) => {
      const skillDir = path.join(dir, "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });

      const declPath = path.join(skillDir, SKILL_DECL_FILENAME);
      await fs.writeFile(declPath, JSON.stringify({ id: "skill-foo", version: "1.2.3", targets: ["trae"] }), "utf8");

      const metaPath = path.join(skillDir, SKILL_META_FILENAME);
      const meta = await readSkillMeta(metaPath);
      expect(meta).toBeUndefined();
      expect(await fileExists(declPath)).toBe(true);
    });
  });
});

