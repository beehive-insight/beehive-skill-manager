import type { Command } from "commander";
import process from "node:process";

import { ConfigService, detectDrift, getSkillsRootDir, resolveWorkspaceSyncInfo, scanInstalledSkills } from "@beehive-insight/skills-core";
import type { CommonCliOptions } from "@beehive-insight/skills-core";
import { addCommonOptions } from "./common.js";

type StatusOptions = CommonCliOptions;

export function registerStatusCommand(params: { program: Command; configService: ConfigService }): void {
  addCommonOptions(
    params.program
      .command("status")
      .argument("[skillId]")
      .action(async (skillId: string | undefined, options: StatusOptions) => {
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

        const filtered = skillId ? scan.skills.filter((s) => s.meta.id === skillId) : scan.skills;
        if (skillId && filtered.length === 0) {
          process.stderr.write(`未找到 skill: ${skillId}\n`);
          process.exitCode = 1;
          return;
        }

        for (const s of filtered) {
          const driftRes = await detectDrift({ skillDir: s.dir, meta: s.meta });
          const sync = await resolveWorkspaceSyncInfo({
            workspaceDir: config.workspace?.dir,
            skillId: s.meta.id,
            meta: s.meta,
            drift: driftRes.drift
          });
          const out = {
            id: s.meta.id,
            packageName: s.meta.packageName,
            version: s.meta.version,
            target: s.meta.target,
            installedAt: s.meta.installedAt,
            source: s.meta.source,
            artifact: s.meta.artifact,
            dir: s.dir,
            drift: driftRes.drift,
            driftReason: driftRes.reason,
            workspaceSyncStatus: sync.status,
            projectContentHash: sync.projectContentHash,
            workspaceContentHash: sync.workspaceContentHash,
            workspaceUpdatedAt: sync.workspaceUpdatedAt,
            workspaceVersion: sync.workspaceVersion
          };
          process.stdout.write(`${JSON.stringify(out)}\n`);
        }
      })
  );
}
