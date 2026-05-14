import fs from "node:fs/promises";
import path from "node:path";

import type { SkillArtifact } from "../types.js";
import { fileExists } from "../utils/fs.js";

export async function readArtifactTarball(params: { artifactPath: string }): Promise<{ tarball: Buffer; artifact: SkillArtifact }> {
  const p = path.resolve(params.artifactPath);
  if (!(await fileExists(p))) throw new Error(`artifact 不存在: ${p}`);

  const format: SkillArtifact["format"] = p.toLowerCase().endsWith(".tar") ? "tar" : "tgz";
  const tarball = await fs.readFile(p);
  return { tarball, artifact: { path: p, format } };
}

