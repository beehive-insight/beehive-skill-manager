import fs from "node:fs/promises";
import path from "node:path";

import { resolveSkillFilesWithExistence } from "./pack-files.js";
import { normalizeRelativePath } from "../skills/layout.js";
import { ensureDir } from "../utils/fs.js";
import type { BeehiveSkillDeclFiles } from "../types.js";

export async function packDirToTgzFile(params: { sourceDir: string; outFile: string; declFiles?: BeehiveSkillDeclFiles }): Promise<void> {
  // 使用 resolveSkillFilesWithExistence 而非 resolveSkillFiles：
  // 后者返回"声明意图"（forced + declared），可能包含磁盘上不存在的文件；
  // 直接传给 tar.c 会触发 lstat ENOENT。这里只打包真实存在的文件。
  // 注意：resolveSkillFilesWithExistence 返回的 files 仍包含 missing 文件，
  // 必须用 missing 数组显式过滤（它不自动过滤）。
  const { files, missing } = await resolveSkillFilesWithExistence({
    skillDir: params.sourceDir,
    declFiles: params.declFiles
  });
  const existingFiles = files.filter((f) => !missing.includes(f));
  const relFiles = existingFiles.map((rel) => rel.split("/").join("/"));

  await ensureDir(path.dirname(params.outFile));
  await fs.rm(params.outFile, { force: true });

  const mod = (await import("tar")) as any;
  const tar = mod.default ?? mod;
  await tar.c(
    { gzip: true, file: params.outFile, cwd: params.sourceDir, prefix: "package", portable: true, noMtime: true },
    relFiles.length ? relFiles : ["."]
  );
}

export async function readFileAsBuffer(p: string): Promise<Buffer> {
  return await fs.readFile(p);
}
