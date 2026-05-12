import type { Command } from "commander";
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import { ConfigService } from "../config/service.js";
import { normalizeWindowsPath } from "../utils/path.js";
import { ensureDir } from "../utils/fs.js";

export function registerDoctorCommand(params: { program: Command; configService: ConfigService }): void {
  params.program.command("doctor").action(async () => {
    const cwd = process.cwd();
    const { config } = await params.configService.loadEffectiveConfig({ cwd, cliOverrides: {} });
    const errs = params.configService.validateConfig(config);
    if (errs.length) {
      for (const e of errs) process.stderr.write(`${e}\n`);
      process.exitCode = 1;
      return;
    }

    if (config.workspace?.dir) {
      const workspaceDir = normalizeWindowsPath(config.workspace.dir as string);
      try {
        await ensureDir(workspaceDir);
        const testFile = path.join(workspaceDir, ".beehive-skill.write-test");
        await fs.writeFile(testFile, "ok", "utf8");
        await fs.unlink(testFile);
        process.stdout.write(`workspace 可写: ${workspaceDir}\n`);
      } catch (e) {
        process.stderr.write(`workspace 不可写: ${workspaceDir}\n`);
        process.stderr.write(`${String((e as Error | undefined)?.message ?? e)}\n`);
        process.exitCode = 1;
        return;
      }
    }

    process.stdout.write("OK\n");
  });
}
