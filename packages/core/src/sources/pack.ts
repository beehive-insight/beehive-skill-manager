import fs from "node:fs/promises";
import path from "node:path";

import { resolveSkillFiles } from "./pack-files.js";
import { normalizeRelativePath } from "../skills/layout.js";
import { ensureDir } from "../utils/fs.js";
import type { BeehiveSkillDeclFiles } from "../types.js";

export async function packDirToTgzFile(params: {
  sourceDir: string;
  outFile: string;
  declFiles?: BeehiveSkillDeclFiles;
}): Promise<void> {
  const files = await resolveSkillFiles({ skillDir: params.sourceDir, declFiles: params.declFiles });
  const relFiles = files.map((rel) => rel.split("/").join("/"));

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
