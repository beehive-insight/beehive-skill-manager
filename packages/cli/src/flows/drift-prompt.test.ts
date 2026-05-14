import { describe, expect, it } from "vitest";

import type { DriftResult } from "@beehive-insight/skills-core";
import { promptDriftAction } from "./drift-prompt.js";

describe("promptDriftAction", () => {
  it("parses abort", async () => {
    const drift: DriftResult = { drift: true, reason: "baseline", diff: { added: [], modified: ["a"], deleted: [] } };
    const action = await promptDriftAction({
      skillId: "skill-foo",
      skillDir: "C:\\\\x",
      target: "drift",
      drift,
      allowBackup: true,
      allowDiscard: true,
      allowPush: true,
      ask: async () => "a"
    });
    expect(action).toBe("abort");
  });

  it("parses push", async () => {
    const drift: DriftResult = { drift: true, reason: "baseline", diff: { added: [], modified: ["a"], deleted: [] } };
    const action = await promptDriftAction({
      skillId: "skill-foo",
      skillDir: "C:\\\\x",
      target: "drift",
      drift,
      allowBackup: false,
      allowDiscard: false,
      allowPush: true,
      ask: async () => "p"
    });
    expect(action).toBe("push");
  });

  it("rejects unavailable option", async () => {
    const drift: DriftResult = { drift: true, reason: "baseline", diff: { added: [], modified: ["a"], deleted: [] } };
    await expect(
      promptDriftAction({
        skillId: "skill-foo",
        skillDir: "C:\\\\x",
        target: "drift",
        drift,
        allowBackup: false,
        allowDiscard: false,
        allowPush: false,
        ask: async () => "d"
      })
    ).rejects.toThrow(/无效选择/);
  });
});
