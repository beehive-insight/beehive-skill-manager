import type { Command } from "commander";

export function addCommonOptions(cmd: Command): Command {
  return cmd
    .option("--target <trae|cursor>")
    .option("--skills-dir <path>")
    .option("--workspace-dir <path>")
    .option("--source <workspace|dir|artifact>")
    .option("--source-dir <path>")
    .option("--artifact <path>")
    .option("--artifact-dir <path>");
}
