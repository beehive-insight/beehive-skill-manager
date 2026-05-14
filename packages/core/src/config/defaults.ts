import type { Config } from "../types.js";

export function defaultConfig(): Config {
  return {
    targets: { default: "trae", trae: { skillsDir: ".trae/skills" } },
    install: {
      source: { default: "workspace" },
      strategy: { onExisting: "prompt", onDrift: "prompt" },
      actions: { allowed: { allowBackup: true, allowDiscard: true, allowPush: true } }
    }
  };
}
