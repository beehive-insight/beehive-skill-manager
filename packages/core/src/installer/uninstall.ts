import fs from "node:fs/promises";
import path from "node:path";

import type { BeehiveSkillMeta } from "../types.js";
import { classifySkillFiles, normalizeRelativePath } from "../skills/layout.js";
import { fileExists } from "../utils/fs.js";

function assertSafeRelativePath(p: string): string {
  const rel = normalizeRelativePath(p);
  if (!rel) throw new Error("非法文件路径");
  const parts = rel.split("/").filter(Boolean);
  if (parts.some((x) => x === "..")) throw new Error(`路径穿越: ${p}`);
  if (/^[a-zA-Z]:/.test(rel) || rel.startsWith("/") || rel.startsWith("\\")) throw new Error(`非法路径: ${p}`);
  return parts.join("/");
}

export type UninstallResult = {
  removedManaged: string[];
  removedTool: string[];
  unmanaged: string[];
  removedDir: boolean;
};

export async function uninstallSkillDir(params: {
  skillDir: string;
  meta?: BeehiveSkillMeta;
  force: boolean;
}): Promise<UninstallResult> {
  if (!(await fileExists(params.skillDir))) {
    return { removedManaged: [], removedTool: [], unmanaged: [], removedDir: false };
  }

  const groups = await classifySkillFiles({ skillDir: params.skillDir, meta: params.meta });

  if (groups.unmanaged.length > 0 && !params.force) {
    throw new Error(`发现 unmanaged files（${groups.unmanaged.length}），请先手动处理或使用 --force`);
  }

  const removedManaged: string[] = [];
  const removedTool: string[] = [];

  for (const rel0 of groups.managed) {
    const rel = assertSafeRelativePath(rel0);
    const abs = path.join(params.skillDir, ...rel.split("/"));
    await fs.rm(abs, { force: true });
    removedManaged.push(rel);
  }

  for (const rel0 of groups.tool) {
    const rel = assertSafeRelativePath(rel0);
    const abs = path.join(params.skillDir, ...rel.split("/"));
    await fs.rm(abs, { force: true });
    removedTool.push(rel);
  }

  let removedDir = false;
  try {
    const rest = await fs.readdir(params.skillDir);
    if (rest.length === 0) {
      await fs.rmdir(params.skillDir);
      removedDir = true;
    }
  } catch {
    removedDir = true;
  }

  removedManaged.sort();
  removedTool.sort();
  return { removedManaged, removedTool, unmanaged: groups.unmanaged, removedDir };
}

