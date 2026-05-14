import { describe, expect, it } from "vitest";

import { normalizeWindowsPath } from "./path.js";

describe("normalizeWindowsPath", () => {
  it("normalizes forward slashes on Windows", () => {
    const input = "a/b\\c";
    const out = normalizeWindowsPath(input);

    if (process.platform === "win32") {
      expect(out).toBe("a\\b\\c");
    } else {
      expect(out).toBe(input);
    }
  });
});

