import process from "node:process";

import type { Config } from "../types.js";

function parseBoolean(v: unknown): boolean | undefined {
  if (v === undefined) return undefined;
  const s = String(v).trim().toLowerCase();
  if (["1", "true", "yes", "y", "on"].includes(s)) return true;
  if (["0", "false", "no", "n", "off"].includes(s)) return false;
  return undefined;
}

export function loadEnvConfig(): Config {
  const env = process.env;
  const out: Config = {};

  if (env.BEEHIVESKILLS_REGISTRY_DEFAULT) {
    out.registry = { ...(out.registry ?? {}), default: env.BEEHIVESKILLS_REGISTRY_DEFAULT };
  }
  if (env.BEEHIVESKILLS_TARGET) {
    out.targets = { ...(out.targets ?? {}), default: env.BEEHIVESKILLS_TARGET };
  }
  if (env.BEEHIVESKILLS_TRAE_SKILLS_DIR) {
    out.targets = {
      ...(out.targets ?? {}),
      trae: { ...((out.targets ?? {}).trae ?? {}), skillsDir: env.BEEHIVESKILLS_TRAE_SKILLS_DIR }
    };
  }
  if (env.BEEHIVESKILLS_WORKSPACE_DIR) {
    out.workspace = { ...(out.workspace ?? {}), dir: env.BEEHIVESKILLS_WORKSPACE_DIR };
  }

  if (env.BEEHIVESKILLS_INSTALL_SOURCE) {
    const v = String(env.BEEHIVESKILLS_INSTALL_SOURCE).trim().toLowerCase();
    if (v === "registry" || v === "workspace" || v === "dir") {
      out.install = { ...(out.install ?? {}), source: { ...((out.install ?? {}).source ?? {}), default: v } };
    }
  }
  if (env.BEEHIVESKILLS_INSTALL_SOURCE_DIR) {
    out.install = {
      ...(out.install ?? {}),
      source: { ...((out.install ?? {}).source ?? {}), dir: env.BEEHIVESKILLS_INSTALL_SOURCE_DIR }
    };
  }

  const allowPublicFallback = parseBoolean(env.BEEHIVESKILLS_REGISTRY_ALLOW_PUBLIC_FALLBACK);
  if (allowPublicFallback !== undefined) {
    out.registry = { ...(out.registry ?? {}), allowPublicFallback };
  }

  const requireScopeRegistry = parseBoolean(env.BEEHIVESKILLS_SECURITY_REQUIRE_SCOPE_REGISTRY);
  if (requireScopeRegistry !== undefined) {
    out.security = { ...(out.security ?? {}), requireScopeRegistry };
  }

  const scopes: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) {
    const prefix = "BEEHIVESKILLS_REGISTRY_SCOPES__";
    if (!k.startsWith(prefix) || !v) continue;
    const normalized = k.slice(prefix.length).trim();
    if (!normalized) continue;
    const scope = `@${normalized.toLowerCase()}`;
    scopes[scope] = String(v);
  }
  if (Object.keys(scopes).length > 0) {
    out.registry = { ...(out.registry ?? {}), scopes };
  }

  return out;
}
