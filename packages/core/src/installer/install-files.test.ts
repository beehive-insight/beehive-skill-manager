import fs from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { defaultConfig } from "../config/defaults.js";
import { withTempDir } from "../test-utils/temp.js";
import { SKILL_META_FILENAME } from "../skills/layout.js";
import { installFilesFromExtractedDir } from "./install-files.js";

describe("installFilesFromExtractedDir", () => {
  it("installs files into .trae/skills/<skillId> and writes beehive-skill.meta.json with baseline", async () => {
    await withTempDir(async (projectDir) => {
      const extractedDir = path.join(projectDir, "extracted");
      await fs.mkdir(extractedDir, { recursive: true });
      await fs.writeFile(path.join(extractedDir, "SKILL.md"), "hello", "utf8");

      const config = defaultConfig();
      const res = await installFilesFromExtractedDir({
        extractedDir,
        projectDir,
        target: "trae",
        config,
        skillId: "skill-foo",
        version: "1.2.3",
        source: "workspace"
      });

      await expect(fs.readFile(path.join(res.skillDir, "SKILL.md"), "utf8")).resolves.toBe("hello");
      const metaRaw = await fs.readFile(path.join(res.skillDir, SKILL_META_FILENAME), "utf8");
      const meta = JSON.parse(metaRaw) as { id: string; baseline?: { files?: Array<{ path: string }> } };
      expect(meta.id).toBe("skill-foo");
      expect(meta.baseline?.files?.map((f) => f.path)).toEqual(["SKILL.md"]);
    });
  });
});
