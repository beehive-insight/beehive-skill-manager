import type { BeehiveSkillMeta, WorkspaceSyncInfo } from "../types.js";
import { readDirSkillDecl } from "../sources/dir.js";
import { getWorkspacePackagesDir } from "./storage.js";

export async function resolveWorkspaceSyncInfo(params: {
  workspaceDir?: string;
  skillId: string;
  meta: BeehiveSkillMeta;
  drift: boolean;
}): Promise<WorkspaceSyncInfo> {
  const projectContentHash = params.meta.baseline?.contentHash;
  if (!params.workspaceDir) return { status: "unknown", projectContentHash };

  try {
    const decl = await readDirSkillDecl({
      rootDir: getWorkspacePackagesDir({ workspaceDir: params.workspaceDir }),
      skillId: params.skillId
    });
    const workspaceContentHash = decl.contentHash;
    const base: WorkspaceSyncInfo = {
      status: "unknown",
      projectContentHash,
      workspaceContentHash,
      workspaceUpdatedAt: decl.updatedAt,
      workspaceVersion: decl.version
    };

    if (!projectContentHash || !workspaceContentHash) return base;
    if (projectContentHash === workspaceContentHash) return { ...base, status: "synced" };
    return { ...base, status: params.drift ? "project_modified" : "workspace_changed" };
  } catch {
    return { status: "unknown", projectContentHash };
  }
}
