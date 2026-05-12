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

export class ConfigService {
  getProjectConfigPath(cwd: string): string {
    return path.join(cwd, PROJECT_CONFIG_FILE);
  }

  getUserConfigPath(): string {
    return path.join(os.homedir(), USER_CONFIG_FILE);
  }

  buildCliOverridesFromOptions(options: CommonCliOptions): Config {
    const cliOverrides: Config = {};
    if (options.registry) cliOverrides.registry = { ...(cliOverrides.registry ?? {}), default: options.registry };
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

  validateConfig(cfg: Config): string[] {
    const errors: string[] = [];

    const source = (cfg?.install?.source?.default ?? "registry") as string;
    const requireRegistry = source === "registry";
    const requireWorkspace = source === "workspace";
    const requireSourceDir = source === "dir";

    if (requireWorkspace && !cfg?.workspace?.dir) errors.push("workspace.dir 缺失");
    if (requireRegistry && !cfg?.registry?.default) errors.push("registry.default 缺失");
    if (requireSourceDir && !cfg?.install?.source?.dir) errors.push("install.source.dir 缺失（source=dir）");

    if (requireRegistry && cfg?.security?.requireScopeRegistry) {
      const scopes = cfg?.registry?.scopes ?? {};
      if (!scopes["@beehive"]) errors.push('security.requireScopeRegistry=true 但 registry.scopes["@beehive"] 缺失');
    }
    return errors;
  }
}
