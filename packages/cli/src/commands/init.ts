import type { Command } from "commander";
import readline from "node:readline/promises";
import process from "node:process";

import type { Config } from "../types.js";
import { normalizeWindowsPath } from "../utils/path.js";
import { mergeDeep } from "../utils/object.js";
import { readYamlFile, writeYamlFile } from "../config/yaml.js";
import { ConfigService } from "../config/service.js";
import { WorkspaceTemplateService } from "../workspace/template.js";
import { addCommonOptions } from "./common.js";

type InitOptions = {
  registry?: string;
  workspaceDir?: string;
  target?: string;
  skillsDir?: string;
  source?: "registry" | "workspace" | "dir";
  sourceDir?: string;
  yes: boolean;
  force: boolean;
};

async function promptIfMissing(params: {
  label: string;
  current: unknown;
  rl: readline.Interface;
  yes: boolean;
}): Promise<string | undefined> {
  if (typeof params.current === "string" && params.current.trim()) return params.current;
  if (params.yes) throw new Error(`${params.label} 缺失，且指定了 --yes，无法交互补全`);
  const v = (await params.rl.question(`${params.label}: `)).trim();
  return v || undefined;
}

export function registerInitCommand(params: {
  program: Command;
  configService: ConfigService;
  workspaceTemplateService: WorkspaceTemplateService;
}): void {
  addCommonOptions(
    params.program
      .command("init")
    .option("--yes", "跳过交互（缺失必填项会报错）", false)
    .option("--force", "覆盖写入 workspace 模板文件", false)
    .action(async (options: InitOptions) => {
      const cwd = process.cwd();
      const configPath = params.configService.getProjectConfigPath(cwd);
      const existing = (await readYamlFile<Config>(configPath)) ?? {};

      const cliOverrides = params.configService.buildCliOverridesFromOptions(options);
      const merged = mergeDeep(existing as Record<string, unknown>, cliOverrides as Record<string, unknown>) as Config;

      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      try {
        merged.registry = merged.registry ?? {};
        merged.workspace = merged.workspace ?? {};
        merged.targets = merged.targets ?? {};
        merged.targets.trae = merged.targets.trae ?? {};
        merged.security = merged.security ?? {};
        merged.install = merged.install ?? {};
        merged.install.source = merged.install.source ?? {};

        merged.install.source.default = merged.install.source.default ?? "registry";

        if (merged.install.source.default === "registry") {
          merged.registry.default = await promptIfMissing({
            label: "registry.default (例如 http://localhost:4873)",
            current: merged.registry.default,
            rl,
            yes: options.yes
          });
        }

        if (merged.install.source.default === "workspace") {
          merged.workspace.dir = await promptIfMissing({
            label: "workspace.dir (用于保存 skills 的 workspace 目录)",
            current: merged.workspace.dir,
            rl,
            yes: options.yes
          });
        }

        if (merged.install.source.default === "dir") {
          merged.install.source.dir = await promptIfMissing({
            label: "install.source.dir (本地 skills 根目录)",
            current: merged.install.source.dir,
            rl,
            yes: options.yes
          });
        }

        if (merged.install.source.default === "registry" && merged.registry.default) {
          merged.registry.scopes = merged.registry.scopes ?? {};
          if (!merged.registry.scopes["@beehive"] && !options.yes) {
            const input = (await rl.question('registry.scopes["@beehive"] (回车=同 registry.default): ')).trim();
            merged.registry.scopes["@beehive"] = input || merged.registry.default;
          } else if (!merged.registry.scopes["@beehive"] && options.yes) {
            merged.registry.scopes["@beehive"] = merged.registry.default;
          }
        }

        merged.targets.default = merged.targets.default ?? "trae";
        if (merged.targets.default === "trae") {
          merged.targets.trae.skillsDir = merged.targets.trae.skillsDir ?? ".trae/skills";
        }

        merged.security.verifyIntegrity = merged.security.verifyIntegrity ?? true;
        merged.security.requireScopeRegistry = merged.security.requireScopeRegistry ?? true;

        const errs = params.configService.validateConfig(merged);
        if (errs.length) throw new Error(`配置不完整：${errs.join("; ")}`);

        await writeYamlFile(configPath, merged);

        process.stdout.write(`已写入 ${configPath}\n`);
        if (merged.workspace.dir) {
          const workspaceDir = normalizeWindowsPath(merged.workspace.dir as string);
          const res = await params.workspaceTemplateService.ensureWorkspaceTemplate({
            workspaceDir,
            force: options.force
          });

          process.stdout.write(`workspace: ${workspaceDir}\n`);
          if (res.created) process.stdout.write("已生成 workspace 模板项目\n");
        }
      } finally {
        rl.close();
      }
    })
  );
}
