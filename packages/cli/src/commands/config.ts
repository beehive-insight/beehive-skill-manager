import type { Command } from "commander";
import process from "node:process";

import type { CommonCliOptions } from "@beehive-insight/skills-core";
import { ConfigService, fileExists } from "@beehive-insight/skills-core";
import { addCommonOptions } from "./common.js";

export function registerConfigCommands(params: { program: Command; configService: ConfigService }): void {
  const config = params.program.command("config");

  addCommonOptions(
    config.command("list").action(async (options: CommonCliOptions) => {
      const cwd = process.cwd();
      const cliOverrides = params.configService.buildCliOverridesFromOptions(options);
      const res = await params.configService.loadEffectiveConfigWithEntries({ cwd, cliOverrides });
      for (const entry of res.entries) {
        process.stdout.write(`${JSON.stringify(entry)}\n`);
      }
    })
  );

  addCommonOptions(
    config
      .command("get")
      .argument("<key>")
      .action(async (key: string, options: CommonCliOptions) => {
        const cwd = process.cwd();
        const cliOverrides = params.configService.buildCliOverridesFromOptions(options);
        const res = await params.configService.loadEffectiveConfigWithEntries({ cwd, cliOverrides });
        const found = res.entries.find((e) => e.key === key);
        if (!found) {
          process.stderr.write(`未找到配置项: ${key}\n`);
          process.exitCode = 1;
          return;
        }
        process.stdout.write(`${JSON.stringify(found)}\n`);
      })
  );

  addCommonOptions(
    config.command("validate").action(async (options: CommonCliOptions) => {
      const cwd = process.cwd();
      const cliOverrides = params.configService.buildCliOverridesFromOptions(options);
      const { config } = await params.configService.loadEffectiveConfig({ cwd, cliOverrides });
      const errs = params.configService.validateConfig(config);
      if (errs.length) {
        for (const e of errs) process.stderr.write(`${e}\n`);
        process.exitCode = 1;
        return;
      }
      process.stdout.write("OK\n");
    })
  );

  config.command("paths").action(async () => {
    const cwd = process.cwd();
    const userConfigPath = params.configService.getUserConfigPath();
    const projectConfigPath = params.configService.getProjectConfigPath(cwd);
    process.stdout.write(
      `${JSON.stringify({
        userConfigPath,
        userConfigExists: await fileExists(userConfigPath),
        projectConfigPath,
        projectConfigExists: await fileExists(projectConfigPath)
      })}\n`
    );
  });
}
