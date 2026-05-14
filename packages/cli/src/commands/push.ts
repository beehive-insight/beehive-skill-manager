import type { Command } from "commander";
import path from "node:path";
import process from "node:process";

import { confirm as clackConfirm, isCancel } from "@clack/prompts";
import { ConfigService, getSkillDir, getWorkspacePackageSkillDir, pushManagedFilesToWorkspace, readSkillMeta, SKILL_META_FILENAME } from "@beehive-insight/skills-core";
import type { CommonCliOptions } from "@beehive-insight/skills-core";
import { addCommonOptions } from "./common.js";

type PushOptions = CommonCliOptions & { yes: boolean };

async function confirm(params: { question: string; yes: boolean }): Promise<boolean> {
  if (params.yes) return true;
  if (!process.stdin.isTTY) throw new Error("当前环境非交互终端，无法确认。请使用 --yes 跳过确认。");
  const res = await clackConfirm({ message: params.question });
  if (isCancel(res)) return false;
  return res;
}

export function registerPushCommand(params: { program: Command; configService: ConfigService }): void {
  addCommonOptions(
    params.program
      .command("push")
      .argument("<skill>")
      .option("--yes", "跳过确认", false)
      .action(async (skill: string, options: PushOptions) => {
        const cwd = process.cwd();
        const cliOverrides = params.configService.buildCliOverridesFromOptions(options);
        const { config } = await params.configService.loadEffectiveConfig({ cwd, cliOverrides });
        const errs = params.configService.validateConfig(config);
        if (errs.length) {
          for (const e of errs) process.stderr.write(`${e}\n`);
          process.exitCode = 1;
          return;
        }

        const workspaceDir = config.workspace?.dir;
        if (!workspaceDir) {
          process.stderr.write("workspace.dir 缺失，无法 push\n");
          process.exitCode = 1;
          return;
        }

        const target = (config.targets?.default ?? "trae") as string;
        const skillDir = getSkillDir({ projectDir: cwd, target, config, skillId: skill });
        const meta = await readSkillMeta(path.join(skillDir, SKILL_META_FILENAME));
        if (!meta) {
          process.stderr.write(`未找到 ${SKILL_META_FILENAME}: ${skillDir}\n`);
          process.exitCode = 1;
          return;
        }

        const ok1 = await confirm({
          yes: options.yes,
          question: `确认 push?\nfrom: ${skillDir}\nto: ${getWorkspacePackageSkillDir({ workspaceDir, skillId: meta.id })}`
        });
        if (!ok1) {
          process.stderr.write("已取消\n");
          process.exitCode = 1;
          return;
        }

        const ok2 = await confirm({
          yes: options.yes,
          question: "确认可能覆盖 workspace 现有文件?"
        });
        if (!ok2) {
          process.stderr.write("已取消\n");
          process.exitCode = 1;
          return;
        }

        const res = await pushManagedFilesToWorkspace({ workspaceDir, skillDir, meta, overwrite: true });
        process.stdout.write(`已 push 到: ${res.targetDir}\n`);
        process.stdout.write(`files: ${res.copied.length}\n`);
      })
  );
}
