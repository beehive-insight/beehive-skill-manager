import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { withTempDir } from "../test-utils/temp.js";
import type { BeehiveSkillMeta } from "../types.js";
import { buildBaselineFromSkillDir } from "./baseline.js";
import { clearDriftSentinel, detectDrift, setDriftSentinel } from "./drift.js";

describe("drift", () => {
  it("detects modified/deleted/added files against baseline", async () => {
    await withTempDir(async (dir) => {
      const skillDir = path.join(dir, "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });

      await fs.writeFile(path.join(skillDir, "SKILL.md"), "hello", "utf8");
      await fs.writeFile(path.join(skillDir, "README.md"), "readme", "utf8");

      const baseline = await buildBaselineFromSkillDir({ skillDir });
      const meta: BeehiveSkillMeta = {
        id: "skill-foo",
        packageName: "@beehive/skill-foo",
        version: "1.0.0",
        target: "trae",
        installedAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
        source: "workspace",
        baseline
      };

      await fs.writeFile(path.join(skillDir, "SKILL.md"), "changed", "utf8");
      await fs.unlink(path.join(skillDir, "README.md"));
      await fs.writeFile(path.join(skillDir, "notes.txt"), "extra", "utf8");
      await fs.writeFile(path.join(skillDir, "SKILL.local.md"), "tool", "utf8");

      const res = await detectDrift({ skillDir, meta });
      expect(res.drift).toBe(true);
      expect(res.reason).toBe("baseline");
      expect(res.diff?.modified).toEqual(["SKILL.md"]);
      expect(res.diff?.deleted).toEqual(["README.md"]);
      expect(res.diff?.added).toEqual(["notes.txt"]);
    });
  });

  it("falls back to sentinel when baseline is missing", async () => {
    await withTempDir(async (dir) => {
      const skillDir = path.join(dir, "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });

      const meta: BeehiveSkillMeta = {
        id: "skill-foo",
        packageName: "@beehive/skill-foo",
        version: "1.0.0",
        target: "trae",
        installedAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
        source: "unknown"
      };

      await clearDriftSentinel(skillDir);
      const res1 = await detectDrift({ skillDir, meta });
      expect(res1).toEqual({ drift: false, reason: "none" });

      await setDriftSentinel(skillDir);
      const res2 = await detectDrift({ skillDir, meta });
      expect(res2).toEqual({ drift: true, reason: "sentinel" });
    });
  });
});
