import os from "node:os";
import path from "node:path";

import type { AnyRecord, CommonCliOptions, Config } from "../types.js";
import { mergeDeep } from "../utils/object.js";
import { loadEnvConfig } from "./env.js";
import { defaultConfig } from "./defaults.js";
import { PROJECT_CONFIG_FILE, USER_CONFIG_FILE } from "./constants.js";
import { readYamlFile } from "./yaml.js";

export type LoadedConfig = {
  config: Config;
  sources: {
    userConfigPath: string;
    projectConfigPath: string;
  };
};

export type ConfigValueSource = "default" | "user" | "project" | "env" | "cli";

export type ConfigEntry = {
  key: string;
  value: unknown;
  source: ConfigValueSource;
  raw: unknown;
};

export class ConfigService {
  getProjectConfigPath(cwd: string): string {
    return path.join(cwd, PROJECT_CONFIG_FILE);
  }

  getUserConfigPath(): string {
    return path.join(os.homedir(), USER_CONFIG_FILE);
  }

  buildCliOverridesFromOptions(options: CommonCliOptions): Config {
    const cliOverrides: Config = {};
    if (options.workspaceDir) cliOverrides.workspace = { ...(cliOverrides.workspace ?? {}), dir: options.workspaceDir };
    if (options.target) cliOverrides.targets = { ...(cliOverrides.targets ?? {}), default: options.target };
    if (options.skillsDir) {
      const target = options.target ?? "trae";
      cliOverrides.targets = {
        ...(cliOverrides.targets ?? {}),
        [target]: { ...(((cliOverrides.targets ?? {}) as AnyRecord)[target] as AnyRecord | undefined), skillsDir: options.skillsDir }
      };
    }

    if (options.source) {
      cliOverrides.install = { ...(cliOverrides.install ?? {}), source: { ...((cliOverrides.install ?? {}).source ?? {}), default: options.source } };
    }
    if (options.sourceDir) {
      cliOverrides.install = {
        ...(cliOverrides.install ?? {}),
        source: { ...((cliOverrides.install ?? {}).source ?? {}), dir: options.sourceDir }
      };
    }
    if (options.artifactDir) {
      cliOverrides.install = {
        ...(cliOverrides.install ?? {}),
        source: { ...((cliOverrides.install ?? {}).source ?? {}), artifactDir: options.artifactDir }
      };
    }
    if (options.artifact) {
      cliOverrides.install = {
        ...(cliOverrides.install ?? {}),
        source: { ...((cliOverrides.install ?? {}).source ?? {}), artifact: options.artifact }
      };
    }
    return cliOverrides;
  }

  async loadEffectiveConfig(params: { cwd: string; cliOverrides: Config }): Promise<LoadedConfig> {
    const base = defaultConfig();
    const userConfigPath = this.getUserConfigPath();
    const projectConfigPath = this.getProjectConfigPath(params.cwd);
    const userConfig = (await readYamlFile<Config>(userConfigPath)) ?? {};
    const projectConfig = (await readYamlFile<Config>(projectConfigPath)) ?? {};
    const envConfig = loadEnvConfig();

    const config = mergeDeep(
      mergeDeep(mergeDeep(mergeDeep(base as AnyRecord, userConfig as AnyRecord), projectConfig as AnyRecord), envConfig as AnyRecord),
      (params.cliOverrides ?? {}) as AnyRecord
    ) as Config;

    return { config, sources: { userConfigPath, projectConfigPath } };
  }

  async loadEffectiveConfigWithEntries(params: { cwd: string; cliOverrides: Config }): Promise<LoadedConfig & { entries: ConfigEntry[] }> {
    const base = defaultConfig();
    const userConfigPath = this.getUserConfigPath();
    const projectConfigPath = this.getProjectConfigPath(params.cwd);
    const userConfig = (await readYamlFile<Config>(userConfigPath)) ?? {};
    const projectConfig = (await readYamlFile<Config>(projectConfigPath)) ?? {};
    const envConfig = loadEnvConfig();

    const config = mergeDeep(
      mergeDeep(mergeDeep(mergeDeep(base as AnyRecord, userConfig as AnyRecord), projectConfig as AnyRecord), envConfig as AnyRecord),
      (params.cliOverrides ?? {}) as AnyRecord
    ) as Config;

    const baseMap = flattenConfig(base as AnyRecord);
    const userMap = flattenConfig(userConfig as AnyRecord);
    const projectMap = flattenConfig(projectConfig as AnyRecord);
    const envMap = flattenConfig(envConfig as AnyRecord);
    const cliMap = flattenConfig((params.cliOverrides ?? {}) as AnyRecord);
    const finalMap = flattenConfig(config as AnyRecord);

    const entries: ConfigEntry[] = [];
    for (const [key, value] of finalMap.entries()) {
      const { source, raw } = resolveSourceForKey(key, { baseMap, userMap, projectMap, envMap, cliMap });
      entries.push({ key, value: maskIfSensitive(key, value), source, raw: maskIfSensitive(key, raw) });
    }
    entries.sort((a, b) => a.key.localeCompare(b.key));

    return { config, sources: { userConfigPath, projectConfigPath }, entries };
  }

  validateConfig(cfg: Config): string[] {
    const errors: string[] = [];

    const source = (cfg?.install?.source?.default ?? "workspace") as string;
    const requireWorkspace = source === "workspace";
    const requireSourceDir = source === "dir";
    const requireArtifact = source === "artifact";

    if (requireWorkspace && !cfg?.workspace?.dir) errors.push("workspace.dir 缺失（source=workspace）");
    if (requireSourceDir && !cfg?.install?.source?.dir) errors.push("install.source.dir 缺失（source=dir）");
    if (requireArtifact && !cfg?.install?.source?.artifact && !cfg?.install?.source?.artifactDir) {
      errors.push("install.source.artifact 或 install.source.artifactDir 缺失（source=artifact）");
    }
    return errors;
  }
}

function isObjectLike(v: unknown): v is AnyRecord {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function flattenConfig(obj: AnyRecord, prefix = ""): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    const key = prefix ? `${prefix}.${k}` : k;
    if (isObjectLike(v)) {
      for (const [kk, vv] of flattenConfig(v as AnyRecord, key).entries()) out.set(kk, vv);
      continue;
    }
    out.set(key, v);
  }
  return out;
}

function resolveSourceForKey(
  key: string,
  maps: {
    baseMap: Map<string, unknown>;
    userMap: Map<string, unknown>;
    projectMap: Map<string, unknown>;
    envMap: Map<string, unknown>;
    cliMap: Map<string, unknown>;
  }
): { source: ConfigValueSource; raw: unknown } {
  if (maps.cliMap.has(key)) return { source: "cli", raw: maps.cliMap.get(key) };
  if (maps.envMap.has(key)) return { source: "env", raw: maps.envMap.get(key) };
  if (maps.projectMap.has(key)) return { source: "project", raw: maps.projectMap.get(key) };
  if (maps.userMap.has(key)) return { source: "user", raw: maps.userMap.get(key) };
  return { source: "default", raw: maps.baseMap.get(key) };
}

function maskIfSensitive(key: string, v: unknown): unknown {
  if (!/(token|password|secret|auth)/i.test(key)) return v;
  if (v === undefined) return v;
  return "***";
}
