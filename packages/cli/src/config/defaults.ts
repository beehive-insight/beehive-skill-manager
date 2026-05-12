import type { Config } from "../types.js";

export function defaultConfig(): Config {
  return {
    registry: { allowPublicFallback: false },
    targets: { default: "trae", trae: { skillsDir: ".trae/skills" } },
    install: {
      source: { default: "registry" },
      strategy: { onExisting: "prompt", onDrift: "prompt" },
      actions: { allowed: { allowBackup: true, allowDiscard: true, allowPush: true } }
    },
    security: { verifyIntegrity: true, requireScopeRegistry: true }
  };
}
