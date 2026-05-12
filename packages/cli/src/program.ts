import { Command } from "commander";

import { registerInitCommand } from "./commands/init.js";
import { registerConfigCommands } from "./commands/config.js";
import { registerDoctorCommand } from "./commands/doctor.js";
import { ConfigService } from "./config/service.js";
import { WorkspaceTemplateService } from "./workspace/template.js";

export function createProgram(): Command {
  const program = new Command();
  program.name("beehive-skill");
  program.description("beehive skill manager CLI");

  const configService = new ConfigService();
  const workspaceTemplateService = new WorkspaceTemplateService();

  registerInitCommand({ program, configService, workspaceTemplateService });
  registerConfigCommands({ program, configService });
  registerDoctorCommand({ program, configService });

  return program;
}
