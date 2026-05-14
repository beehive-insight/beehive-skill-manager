import fs from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { withTempDir } from "../test-utils/temp.js";
import { SKILL_META_FILENAME } from "./layout.js";
import { scanInstalledSkills } from "./scan.js";

describe("scanInstalledSkills", () => {
  it("scans installed skills under skillsDir", async () => {
    await withTempDir(async (projectDir) => {
      const skillsDir = path.join(projectDir, ".trae", "skills");
      await fs.mkdir(path.join(skillsDir, "skill-foo"), { recursive: true });
      await fs.mkdir(path.join(skillsDir, "skill-bad"), { recursive: true });

      await fs.writeFile(
        path.join(skillsDir, "skill-foo", SKILL_META_FILENAME),
        JSON.stringify({
          id: "skill-foo",
          packageName: "@beehive/skill-foo",
          version: "1.2.3",
          target: "trae",
          installedAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
          source: "unknown"
        }),
        "utf8"
      );

      await fs.writeFile(path.join(skillsDir, "skill-bad", SKILL_META_FILENAME), "{", "utf8");

      const out = await scanInstalledSkills(skillsDir);
      expect(out.skills.map((s) => s.meta.id)).toEqual(["skill-foo"]);
      expect(out.errors.length).toBe(1);
      expect(out.errors[0]?.skillDir).toBe(path.join(skillsDir, "skill-bad"));
    });
  });
});
