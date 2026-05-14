import fs from "node:fs/promises";
import path from "node:path";

import type { Config } from "../types.js";
import { ensureDir, fileExists } from "../utils/fs.js";
import { normalizeWindowsPath } from "../utils/path.js";

export type DoctorMessage = { level: "info" | "error"; message: string };

export async function doctorConfig(cfg: Config): Promise<{ ok: boolean; messages: DoctorMessage[] }> {
  const messages: DoctorMessage[] = [];
  let ok = true;

  const source = (cfg.install?.source?.default ?? "workspace") as string;
  messages.push({ level: "info", message: `install.source.default: ${source}` });

  if (cfg.workspace?.dir) {
    const workspaceDir = normalizeWindowsPath(String(cfg.workspace.dir));
    try {
      await ensureDir(workspaceDir);
      const testFile = path.join(workspaceDir, ".beehive-skill.write-test");
      await fs.writeFile(testFile, "ok", "utf8");
      await fs.unlink(testFile);
      messages.push({ level: "info", message: `workspace 可写: ${workspaceDir}` });
    } catch (e) {
      ok = false;
      messages.push({ level: "error", message: `workspace 不可写: ${workspaceDir}` });
      messages.push({ level: "error", message: String((e as Error | undefined)?.message ?? e) });
      return { ok, messages };
    }
  }

  if (source === "dir") {
    const rootDir = cfg.install?.source?.dir;
    if (!rootDir) {
      return { ok: false, messages: [...messages, { level: "error", message: "install.source.dir 缺失" }] };
    }
    const abs = normalizeWindowsPath(String(rootDir));
    if (!(await fileExists(abs))) {
      return { ok: false, messages: [...messages, { level: "error", message: `install.source.dir 不存在: ${abs}` }] };
    }
    messages.push({ level: "info", message: `install.source.dir OK: ${abs}` });
  }

  if (source === "artifact") {
    const artifact = cfg.install?.source?.artifact;
    const artifactDir = cfg.install?.source?.artifactDir;
    if (!artifact && !artifactDir) {
      return { ok: false, messages: [...messages, { level: "error", message: "install.source.artifact 或 install.source.artifactDir 缺失" }] };
    }
    if (artifact) {
      const abs = normalizeWindowsPath(String(artifact));
      if (!(await fileExists(abs))) {
        return { ok: false, messages: [...messages, { level: "error", message: `install.source.artifact 不存在: ${abs}` }] };
      }
      messages.push({ level: "info", message: `install.source.artifact OK: ${abs}` });
    }
    if (artifactDir) {
      const abs = normalizeWindowsPath(String(artifactDir));
      try {
        await ensureDir(abs);
        messages.push({ level: "info", message: `install.source.artifactDir OK: ${abs}` });
      } catch (e) {
        return {
          ok: false,
          messages: [
            ...messages,
            { level: "error", message: `install.source.artifactDir 不可写: ${abs}` },
            { level: "error", message: String((e as Error | undefined)?.message ?? e) }
          ]
        };
      }
    }
  }

  return { ok, messages };
}

