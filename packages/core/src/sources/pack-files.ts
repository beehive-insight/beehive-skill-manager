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

  // 区分 "未指定 declFiles" 和 "显式传空数组"：
  // - declFiles === undefined：dir-source 常见用法（仅 beehive-skill.json 提供 id/version），
  //   回退到全量扫描 skillDir 并保留所有磁盘上的文件 —— 对齐 baseline.ts 的
  //   "backward-compatible full scan" 语义。否则 hello.txt 之类未被声明的文件
  //   不会被打包 / 不会进 baseline / 不会被 push。
  // - declFiles === []：调用方明确表示 "不要带任何额外文件"，只打包 forced。
  // - declFiles === [...]：按声明列表 + forced。
  if (params.declFiles === undefined) {
    const result = new Set<string>();
    const absFiles = await listFilesRecursive(params.skillDir);
    for (const abs of absFiles) {
      const rel = normalizeRelativePath(path.relative(params.skillDir, abs).split(path.sep).join("/"));
      result.add(rel);
    }
    return Array.from(result).sort((a, b) => a.localeCompare(b));
  }

  const declared = params.declFiles;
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
