import type { Command } from "commander";
import process from "node:process";

export async function runProgram(params: {
  program: Command;
  cwd: string;
  args: string[];
}): Promise<{ stdout: string; stderr: string; exitCode: number | undefined }> {
  const prevCwd = process.cwd();
  const prevExitCode = process.exitCode;
  const origStdoutWrite = process.stdout.write.bind(process.stdout);
  const origStderrWrite = process.stderr.write.bind(process.stderr);

  let stdout = "";
  let stderr = "";

  process.exitCode = undefined;
  (process.stdout.write as unknown as (chunk: unknown) => boolean) = (chunk: unknown) => {
    stdout += String(chunk);
    return true;
  };
  (process.stderr.write as unknown as (chunk: unknown) => boolean) = (chunk: unknown) => {
    stderr += String(chunk);
    return true;
  };

  try {
    process.chdir(params.cwd);
    params.program.exitOverride();
    try {
      await params.program.parseAsync(["node", "beehive-skill", ...params.args]);
    } catch (e) {
      const exitCode = Number((e as { exitCode?: unknown } | undefined)?.exitCode);
      if (Number.isFinite(exitCode) && exitCode > 0) {
        process.exitCode = exitCode;
      } else {
        if (e instanceof Error && e.message) process.stderr.write(`${e.message}\n`);
        process.exitCode = process.exitCode ?? 1;
      }
    }
    return { stdout, stderr, exitCode: process.exitCode ?? 0 };
  } finally {
    try {
      process.chdir(prevCwd);
    } catch {
    }
    process.exitCode = prevExitCode;
    (process.stdout.write as unknown) = origStdoutWrite;
    (process.stderr.write as unknown) = origStderrWrite;
  }
}
