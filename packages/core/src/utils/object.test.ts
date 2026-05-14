import { describe, expect, it } from "vitest";

import { mergeDeep } from "./object.js";

describe("mergeDeep", () => {
  it("merges nested objects and skips undefined", () => {
    const base = { a: 1, nested: { x: 1, y: 2 } };
    const override = { b: undefined as number | undefined, nested: { y: 3, z: 4 } };

    const out = mergeDeep(base, override);

    expect(out).toEqual({ a: 1, nested: { x: 1, y: 3, z: 4 } });
    expect("b" in out).toBe(false);
  });
});

