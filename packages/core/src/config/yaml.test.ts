import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { withTempDir } from "../test-utils/temp.js";
import { readYamlFile, writeYamlFile } from "./yaml.js";

describe("yaml file IO", () => {
  it("returns undefined for missing file", async () => {
    await withTempDir(async (dir) => {
      const p = path.join(dir, "missing.yaml");
      await expect(readYamlFile(p)).resolves.toBeUndefined();
    });
  });

  it("returns undefined for empty file", async () => {
    await withTempDir(async (dir) => {
      const p = path.join(dir, "empty.yaml");
      await fs.writeFile(p, "\n\n", "utf8");
      await expect(readYamlFile(p)).resolves.toBeUndefined();
    });
  });

  it("writes and reads back YAML", async () => {
    await withTempDir(async (dir) => {
      const p = path.join(dir, "data.yaml");
      const data = { a: 1, b: { c: "d" } };

      await writeYamlFile(p, data);
      const out = await readYamlFile<typeof data>(p);

      expect(out).toEqual(data);
    });
  });
});

