import type { Command } from "commander";
import process from "node:process";

import { ConfigService, detectDrift, getSkillsRootDir, scanInstalledSkills } from "@beehive-insight/skills-core";
import type { CommonCliOptions } from "@beehive-insight/skills-core";
import { addCommonOptions } from "./common.js";

type ListOptions = CommonCliOptions;

export function registerListCommand(params: { program: Command; configService: ConfigService }): void {
  addCommonOptions(
    params.program.command("list").action(async (options: ListOptions) => {
      const cwd = process.cwd();
      const cliOverrides = params.configService.buildCliOverridesFromOptions(options);
      const { config } = await params.configService.loadEffectiveConfig({ cwd, cliOverrides });
      const errs = params.configService.validateConfig(config);
      if (errs.length) {
        for (const e of errs) process.stderr.write(`${e}\n`);
        process.exitCode = 1;
        return;
      }

      const target = (config.targets?.default ?? "trae") as string;
      const skillsRoot = getSkillsRootDir({ projectDir: cwd, target, config });
      const scan = await scanInstalledSkills(skillsRoot);

      if (scan.errors.length) {
        for (const e of scan.errors) {
          process.stderr.write(`无法读取 meta: ${e.skillDir}\n`);
          process.stderr.write(`${String((e.error as Error | undefined)?.message ?? e.error)}\n`);
        }
        process.exitCode = 1;
      }

      for (const s of scan.skills) {
        const driftRes = await detectDrift({ skillDir: s.dir, meta: s.meta });
        process.stdout.write(`${s.meta.id}\t${s.meta.version}\t${s.meta.target}\t${String(driftRes.drift)}\n`);
      }
    })
  );
}
