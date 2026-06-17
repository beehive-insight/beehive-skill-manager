/**
 * shared/store/paths.ts — workspace DB 路径计算。
 *
 * 来源：原 src/store/paths.ts。
 */
import path from "node:path";

/** workspace 数据库根目录（所有持久化文件都在它下面） */
export function workspaceDbRootDir(params: { workspaceDir: string }): string {
  const absWorkspaceDir = params.workspaceDir.trim();
  if (!absWorkspaceDir) throw new Error("workspaceDir 缺失");
  if (!path.isAbsolute(absWorkspaceDir)) throw new Error(`workspaceDir 必须是绝对路径: ${absWorkspaceDir}`);
  return path.join(absWorkspaceDir, ".beehive-skills-manager-db");
}

/** projects store 文件绝对路径 */
export function storePath(params: { workspaceDir: string }): string {
  return path.join(workspaceDbRootDir({ workspaceDir: params.workspaceDir }), "projects", "list.json");
}
