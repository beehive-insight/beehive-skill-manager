import fs from "node:fs/promises";
import { Stats } from "node:fs";
import path from "node:path";

import type { BeehiveSkillDeclFiles } from "../types.js";
import { listFilesRecursive, SKILL_DECL_FILENAME, normalizeRelativePath } from "../skills/layout.js";

export const SKILL_README_FILENAME = "SKILL.md";

export class PackFilesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PackFilesError";
  }
}

export function validateFilesPaths(params: { skillDir: string; files: string[] }): void {
  for (const file of params.files) {
    if (!file || typeof file !== "string") {
      throw new PackFilesError(`files 中存在非字符串项: ${JSON.stringify(file)}`);
    }

    const normalized = file.trim();
    if (!normalized) {
      throw new PackFilesError(`files 中存在空字符串项`);
    }

    if (path.isAbsolute(normalized)) {
      throw new PackFilesError(`files 不允许绝对路径: ${normalized}`);
    }

    if (normalized.includes("..")) {
      throw new PackFilesError(`files 不允许路径遍历 (..): ${normalized}`);
    }

    const resolved = path.resolve(params.skillDir, normalized);
    const skillDirResolved = path.resolve(params.skillDir);
    if (!resolved.startsWith(skillDirResolved + path.sep) && resolved !== skillDirResolved) {
      throw new PackFilesError(`files 路径越界: ${normalized}`);
    }
  }
}

export async function resolveSkillFiles(params: {
  skillDir: string;
  declFiles?: BeehiveSkillDeclFiles;
}): Promise<string[]> {
  const forced = [SKILL_DECL_FILENAME, SKILL_README_FILENAME];
  const declared = params.declFiles ?? [];
  validateFilesPaths({ skillDir: params.skillDir, files: declared });

  const result = new Set<string>();
  for (const f of forced) {
    result.add(normalizeRelativePath(f));
  }
  for (const f of declared) {
    const normalized = normalizeRelativePath(f.trim());
    if (result.has(normalized)) continue;
    const abs = path.join(params.skillDir, ...normalized.split("/"));
    let stat: Stats;
    try {
      stat = await fs.stat(abs);
    } catch {
      // 文件不存在时仍加入声明列表，由 resolveSkillFilesWithExistence 报告 missing
      result.add(normalized);
      continue;
    }
    if (stat.isDirectory()) {
      // 递归展开目录
      const dirFiles = await listFilesRecursive(abs);
      for (const fileAbs of dirFiles) {
        const rel = normalizeRelativePath(
          path.relative(params.skillDir, fileAbs).split(path.sep).join("/"),
        );
        result.add(rel);
      }
    } else {
      result.add(normalized);
    }
  }

  return Array.from(result).sort((a, b) => a.localeCompare(b));
}

export async function resolveSkillFilesWithExistence(params: {
  skillDir: string;
  declFiles?: BeehiveSkillDeclFiles;
}): Promise<{ files: string[]; missing: string[] }> {
  const files = await resolveSkillFiles(params);
  const missing: string[] = [];

  for (const rel of files) {
    const abs = path.join(params.skillDir, ...rel.split("/"));
    try {
      const { stat } = await import("node:fs/promises");
      await stat(abs);
    } catch {
      missing.push(rel);
    }
  }

  return { files, missing };
}
