import type { Command } from "commander";
import process from "node:process";

import { ConfigService, doctorConfig } from "@beehive-insight/skills-core";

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

    const res = await doctorConfig(config);
    for (const m of res.messages) {
      (m.level === "error" ? process.stderr : process.stdout).write(`${m.message}\n`);
    }
    if (res.ok) process.stdout.write("OK\n");
    if (!res.ok) process.exitCode = 1;
  });
}
