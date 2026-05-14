import path from "node:path";

import type { BeehiveSkillDecl } from "../types.js";
import { fileExists } from "../utils/fs.js";
import { parseBeehiveSkillDecl, readSkillDeclJsonFromSkillDir } from "../skills/decl.js";
import { createTempDir, removeTempDir } from "../utils/temp.js";
import { packDirToTgzFile, readFileAsBuffer } from "./pack.js";

export async function readDirSkillVersion(params: { rootDir: string; skillId: string }): Promise<string> {
  const decl = await readDirSkillDecl(params);
  return decl.version;
}

export async function readDirSkillDecl(params: { rootDir: string; skillId: string }): Promise<BeehiveSkillDecl> {
  const skillDir = path.join(params.rootDir, params.skillId);
  if (!(await fileExists(skillDir))) throw new Error(`dir skill 不存在: ${skillDir}`);
  const json = await readSkillDeclJsonFromSkillDir(skillDir);
  return parseBeehiveSkillDecl(json, {
    declPath: path.join(skillDir, "beehive-skill.json"),
    expectedId: params.skillId
  });
}

export async function getDirTarball(params: { rootDir: string; skillId: string; decl?: BeehiveSkillDecl }): Promise<{ tarball: Buffer }> {
  const skillDir = path.join(params.rootDir, params.skillId);
  if (!(await fileExists(skillDir))) throw new Error(`dir skill 不存在: ${skillDir}`);

  const tempDir = await createTempDir("beehive-pack-");
  try {
    const outFile = path.join(tempDir, `${params.skillId}.tgz`);
    await packDirToTgzFile({
      sourceDir: skillDir,
      outFile,
      declFiles: params.decl?.files
    });
    const tarball = await readFileAsBuffer(outFile);
    return { tarball };
  } finally {
    await removeTempDir(tempDir);
  }
}
