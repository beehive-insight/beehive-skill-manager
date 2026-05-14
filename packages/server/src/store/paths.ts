import path from "node:path";

export function workspaceDbRootDir(params: { workspaceDir: string }): string {
  const absWorkspaceDir = params.workspaceDir.trim();
  if (!absWorkspaceDir) throw new Error("workspaceDir 缺失");
  if (!path.isAbsolute(absWorkspaceDir)) throw new Error(`workspaceDir 必须是绝对路径: ${absWorkspaceDir}`);
  return path.join(absWorkspaceDir, ".beehive-skills-manager-db");
}

export function storePath(params: { workspaceDir: string }): string {
  return path.join(workspaceDbRootDir({ workspaceDir: params.workspaceDir }), "projects", "list.json");
}
