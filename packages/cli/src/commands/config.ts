import type { Command } from "commander";
import process from "node:process";
import YAML from "yaml";

import type { CommonCliOptions } from "../types.js";
import { ConfigService } from "../config/service.js";
import { addCommonOptions } from "./common.js";

export function registerConfigCommands(params: { program: Command; configService: ConfigService }): void {
  const config = params.program.command("config");

  addCommonOptions(
    config.command("list").action(async (options: CommonCliOptions) => {
      const cwd = process.cwd();
      const cliOverrides = params.configService.buildCliOverridesFromOptions(options);
      const { config } = await params.configService.loadEffectiveConfig({ cwd, cliOverrides });
      process.stdout.write(YAML.stringify(config, { lineWidth: 0 }));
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
}
