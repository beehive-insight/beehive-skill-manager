import type { Command } from "commander";
import path from "node:path";
import process from "node:process";

import {
  ConfigService,
  findProjectManifest,
  getSkillDir,
  getSkillIdFromPackageName,
  readSkillMeta,
  SKILL_META_FILENAME,
  uninstallSkillDir,
  updateProjectStateFromDisk
} from "@beehive-insight/skills-core";
import type { CommonCliOptions } from "@beehive-insight/skills-core";
import { addCommonOptions } from "./common.js";

type UninstallOptions = CommonCliOptions & { force: boolean };

export function registerUninstallCommand(params: { program: Command; configService: ConfigService }): void {
  addCommonOptions(
    params.program
      .command("uninstall")
      .argument("<skill...>")
      .option("--force", "即使存在 unmanaged files 也继续卸载（仍不会删除 unmanaged）", false)
      .action(async (skills: string[], options: UninstallOptions) => {
        const cwd = process.cwd();
        const manifestFound = await findProjectManifest({ cwd });
        const projectDir = manifestFound?.projectDir ?? cwd;
        const cliOverrides = params.configService.buildCliOverridesFromOptions(options);
        const { config } = await params.configService.loadEffectiveConfig({ cwd: projectDir, cliOverrides });
        const errs = params.configService.validateConfig(config);
        if (errs.length) {
          for (const e of errs) process.stderr.write(`${e}\n`);
          process.exitCode = 1;
          return;
        }

        const target = (config.targets?.default ?? "trae") as string;

        for (const arg of skills) {
          const skillId = arg.startsWith("@") || arg.includes("/") ? getSkillIdFromPackageName(arg) : arg;
          const skillDir = getSkillDir({ projectDir, target, config, skillId });
          const meta = await readSkillMeta(path.join(skillDir, SKILL_META_FILENAME));

          try {
            const res = await uninstallSkillDir({ skillDir, meta, force: options.force });

            if (res.unmanaged.length > 0) {
              process.stderr.write(`发现 unmanaged files（${res.unmanaged.length}）: ${skillId}\n`);
            }

            process.stdout.write(`已卸载: ${skillId}\n`);

            try {
              const stateRes = await updateProjectStateFromDisk({ projectDir, target, config });
              if (stateRes.errors.length) {
                for (const e of stateRes.errors) {
                  process.stderr.write(`state 写入时无法读取 meta: ${e.skillDir}\n`);
                  process.stderr.write(`${String((e.error as Error | undefined)?.message ?? e.error)}\n`);
                }
                process.exitCode = 1;
              }
            } catch (e) {
              process.stderr.write("state 写入失败\n");
              process.stderr.write(`${String((e as Error | undefined)?.message ?? e)}\n`);
              process.exitCode = 1;
            }
          } catch (e) {
            process.stderr.write(`卸载失败: ${skillId}\n`);
            process.stderr.write(`${String((e as Error | undefined)?.message ?? e)}\n`);
            process.exitCode = 1;
          }
        }
      })
  );
}
