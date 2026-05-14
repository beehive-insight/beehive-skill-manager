import path from "node:path";

export function getWorkspacePackagesDir(params: { workspaceDir: string }): string {
  return path.join(params.workspaceDir, "packages");
}

export function getWorkspaceStorageDir(params: { workspaceDir: string }): string {
  return path.join(params.workspaceDir, "storage");
}

export function getWorkspacePackageSkillDir(params: { workspaceDir: string; skillId: string }): string {
  return path.join(getWorkspacePackagesDir({ workspaceDir: params.workspaceDir }), params.skillId);
}

export function getWorkspaceStorageSkillDir(params: { workspaceDir: string; skillId: string }): string {
  return path.join(getWorkspaceStorageDir({ workspaceDir: params.workspaceDir }), params.skillId);
}

export function getWorkspaceStorageArtifactPath(params: { workspaceDir: string; skillId: string; version: string }): string {
  return path.join(
    getWorkspaceStorageSkillDir({ workspaceDir: params.workspaceDir, skillId: params.skillId }),
    `${params.skillId}@${params.version}.tgz`
  );
}
