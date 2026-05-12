import type { Command } from "commander";

export function addCommonOptions(cmd: Command): Command {
  return cmd
    .option("--registry <url>")
    .option("--target <trae|cursor>")
    .option("--skills-dir <path>")
    .option("--workspace-dir <path>")
    .option("--source <registry|workspace|dir>")
    .option("--source-dir <path>");
}
