import path from "node:path";

import type { SkillArtifact } from "../types.js";
import { fileExists } from "../utils/fs.js";
import { getWorkspacePackageSkillDir, getWorkspaceStorageArtifactPath } from "../workspace/storage.js";
import { readFileAsBuffer } from "./pack.js";

export function getWorkspaceSkillDir(params: { workspaceDir: string; skillId: string }): string {
  return getWorkspacePackageSkillDir({ workspaceDir: params.workspaceDir, skillId: params.skillId });
}

export function getWorkspaceArtifactsDir(params: { workspaceDir: string }): string {
  return path.join(params.workspaceDir, "storage");
}

export function getWorkspaceArtifactPath(params: { workspaceDir: string; skillId: string; version: string }): string {
  return getWorkspaceStorageArtifactPath({ workspaceDir: params.workspaceDir, skillId: params.skillId, version: params.version });
}

export async function getWorkspaceTarball(params: {
  workspaceDir: string;
  skillId: string;
  version: string;
}): Promise<{ tarball: Buffer; artifact: SkillArtifact }> {
  const artifactPath = getWorkspaceArtifactPath(params);
  if (!(await fileExists(artifactPath))) {
    const skillDir = getWorkspaceSkillDir({ workspaceDir: params.workspaceDir, skillId: params.skillId });
    if (await fileExists(skillDir)) {
      throw new Error(
        `workspace storage 产物不存在: ${artifactPath}\n` +
          `已检测到开发态目录: ${skillDir}\n` +
          `请先运行: beehive-skill publish ${params.skillId}`
      );
    }
    throw new Error(`workspace packages skill 不存在: ${skillDir}`);
  }

  const tarball = await readFileAsBuffer(artifactPath);
  return { tarball, artifact: { path: artifactPath, format: "tgz" } };
}
