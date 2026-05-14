import fs from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { withTempDir } from "../test-utils/temp.js";
import { readDirSkillDecl } from "./dir.js";

describe("readDirSkillDecl", () => {
  it("preserves empty files array", async () => {
    await withTempDir(async (dir) => {
      const skillDir = path.join(dir, "skill-foo");
      await fs.mkdir(skillDir, { recursive: true });
      await fs.writeFile(
        path.join(skillDir, "beehive-skill.json"),
        JSON.stringify({ id: "skill-foo", version: "1.0.0", targets: ["trae"], files: [] }, null, 2),
        "utf8"
      );

      const decl = await readDirSkillDecl({ rootDir: dir, skillId: "skill-foo" });
      expect(decl.files).toEqual([]);
    });
  });
});
