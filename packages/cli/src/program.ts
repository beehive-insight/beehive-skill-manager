import { Command } from "commander";

import { registerInitCommand } from "./commands/init.js";
import { registerConfigCommands } from "./commands/config.js";
import { registerDoctorCommand } from "./commands/doctor.js";
import { registerListCommand } from "./commands/list.js";
import { registerStatusCommand } from "./commands/status.js";
import { registerDiffCommand } from "./commands/diff.js";
import { registerInstallCommand } from "./commands/install.js";
import { registerUpgradeCommand } from "./commands/upgrade.js";
import { registerPushCommand } from "./commands/push.js";
import { registerUninstallCommand } from "./commands/uninstall.js";
import { registerPublishCommand } from "./commands/publish.js";
import { registerCreateCommand } from "./commands/create.js";
import { ConfigService, WorkspaceTemplateService } from "@beehive-insight/skills-core";

export function createProgram(): Command {
  const program = new Command();
  program.name("beehive-skill");
  program.description("beehive skill manager CLI");

  const configService = new ConfigService();
  const workspaceTemplateService = new WorkspaceTemplateService();

  registerInitCommand({ program, configService, workspaceTemplateService });
  registerConfigCommands({ program, configService });
  registerDoctorCommand({ program, configService });
  registerListCommand({ program, configService });
  registerStatusCommand({ program, configService });
  registerDiffCommand({ program, configService });
  registerInstallCommand({ program, configService });
  registerUpgradeCommand({ program, configService });
  registerPushCommand({ program, configService });
  registerUninstallCommand({ program, configService });
  registerPublishCommand({ program, configService });
  registerCreateCommand({ program, configService });

  return program;
}
