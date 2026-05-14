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
    if (v === "workspace" || v === "dir" || v === "artifact") {
      out.install = { ...(out.install ?? {}), source: { ...((out.install ?? {}).source ?? {}), default: v } };
    }
  }
  if (env.BEEHIVESKILLS_INSTALL_SOURCE_DIR) {
    out.install = {
      ...(out.install ?? {}),
      source: { ...((out.install ?? {}).source ?? {}), dir: env.BEEHIVESKILLS_INSTALL_SOURCE_DIR }
    };
  }

  if (env.BEEHIVESKILLS_INSTALL_ARTIFACT_DIR) {
    out.install = {
      ...(out.install ?? {}),
      source: { ...((out.install ?? {}).source ?? {}), artifactDir: env.BEEHIVESKILLS_INSTALL_ARTIFACT_DIR }
    };
  }
  if (env.BEEHIVESKILLS_INSTALL_ARTIFACT) {
    out.install = {
      ...(out.install ?? {}),
      source: { ...((out.install ?? {}).source ?? {}), artifact: env.BEEHIVESKILLS_INSTALL_ARTIFACT }
    };
  }

  return out;
}
