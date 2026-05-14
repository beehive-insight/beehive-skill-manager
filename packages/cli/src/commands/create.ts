import type { Command } from "commander";
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import { ConfigService, ensureDir, fileExists, getWorkspacePackagesDir, normalizeRequestedVersion } from "@beehive-insight/skills-core";
import type { CommonCliOptions } from "@beehive-insight/skills-core";
import { addCommonOptions } from "./common.js";

type CreateOptions = {
  dir?: string;
  version?: string;
  force: boolean;
} & CommonCliOptions;

function assertSafeSkillId(skillId: string): string {
  const v = skillId.trim();
  if (!v) throw new Error("skillId 为空");
  if (v.includes("/") || v.includes("\\")) throw new Error(`非法 skillId: ${skillId}`);
  if (v.includes("..")) throw new Error(`非法 skillId: ${skillId}`);
  return v;
}

const createSkillMdContent = (skillId: string) => `---
name: ${skillId}
description: ${skillId}
---
# ${skillId}
`;

export function registerCreateCommand(params: { program: Command; configService: ConfigService }): void {
  addCommonOptions(
    params.program
      .command("create")
      .argument("<skillId>")
      .option("--dir <path>", "创建目录的父目录（默认 workspace.dir/packages）")
      .option("--version <version>", "写入 beehive-skill.json 的 version（默认 0.0.0）")
      .option("--force", "目标已存在时允许覆盖写入", false)
      .action(async (skillIdRaw: string, options: CreateOptions) => {
        const cwd = process.cwd();
        const cliOverrides = params.configService.buildCliOverridesFromOptions(options);
        const { config } = await params.configService.loadEffectiveConfig({ cwd, cliOverrides });

        const skillId = assertSafeSkillId(skillIdRaw);
        const version = options.version ? normalizeRequestedVersion(options.version) : "0.0.0";

        const baseDir = options.dir
          ? path.resolve(cwd, options.dir)
          : (() => {
              const workspaceDir = config.workspace?.dir;
              if (!workspaceDir) throw new Error("workspace.dir 缺失，且未指定 --dir");
              return getWorkspacePackagesDir({ workspaceDir: String(workspaceDir) });
            })();

        const outDir = path.join(baseDir, skillId);
        if ((await fileExists(outDir)) && !options.force) {
          process.stderr.write(`目标已存在，请使用 --force: ${outDir}\n`);
          process.exitCode = 1;
          return;
        }
        await ensureDir(outDir);

        const decl = {
          id: skillId,
          version,
          targets: ["trae"],
          files: []
        };

        await fs.writeFile(path.join(outDir, "beehive-skill.json"), `${JSON.stringify(decl, null, 2)}\n`, "utf8");
        await fs.writeFile(path.join(outDir, "SKILL.md"), createSkillMdContent(skillId), "utf8");

        process.stdout.write(`已创建: ${outDir}\n`);
      })
  );
}
