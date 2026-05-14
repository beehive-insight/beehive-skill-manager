import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { defaultConfig } from "../config/defaults.js";
import { withTempDir } from "../test-utils/temp.js";
import type { BeehiveSkillMeta } from "../types.js";
import { SKILL_LOCAL_SENTINEL_FILENAME, SKILL_META_FILENAME, classifySkillFiles, getSkillIdFromPackageName, getSkillsRootDir } from "./layout.js";

describe("skills layout", () => {
  it("derives skillId from scoped packageName", () => {
    expect(getSkillIdFromPackageName("@beehive/skill-foo")).toBe("skill-foo");
  });

  it("resolves skills root dir from config (trae default)", async () => {
    await withTempDir(async (projectDir) => {
      const config = defaultConfig();
      const skillsRoot = getSkillsRootDir({ projectDir, target: "trae", config });
      expect(skillsRoot).toBe(path.join(projectDir, ".trae", "skills"));
    });
  });

  it("classifies managed/tool/unmanaged files using baseline (Windows path compatible)", async () => {
    await withTempDir(async (projectDir) => {
      const skillDir = path.join(projectDir, ".trae", "skills", "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });

      await fs.writeFile(path.join(skillDir, SKILL_META_FILENAME), "{}", "utf8");
      await fs.writeFile(path.join(skillDir, SKILL_LOCAL_SENTINEL_FILENAME), "local", "utf8");
      await fs.writeFile(path.join(skillDir, "SKILL.md"), "managed", "utf8");
      await fs.writeFile(path.join(skillDir, "notes.txt"), "unmanaged", "utf8");

      const meta: BeehiveSkillMeta = {
        id: "skill-foo",
        packageName: "@beehive/skill-foo",
        version: "1.0.0",
        target: "trae",
        installedAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
        source: "workspace",
        baseline: { files: [{ path: "SKILL.md", sha256: "x", size: 1 }, { path: "dir\\\\file.txt", sha256: "y", size: 1 }] }
      };

      const groups = await classifySkillFiles({ skillDir, meta });
      expect(groups.tool).toEqual([SKILL_LOCAL_SENTINEL_FILENAME, SKILL_META_FILENAME]);
      expect(groups.managed).toEqual(["SKILL.md"]);
      expect(groups.unmanaged).toEqual(["notes.txt"]);
    });
  });
});
