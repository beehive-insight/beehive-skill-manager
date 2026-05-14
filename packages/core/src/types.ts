export type AnyRecord = Record<string, unknown>;

export type BeehiveSkillDeclFiles = string[];

export type BeehiveSkillDecl = {
  id: string;
  version: string;
  targets: string[];
  description?: string;
  files?: BeehiveSkillDeclFiles;
  updatedAt?: string;
  contentHash?: string;
};

export type BeehiveSkillSource = "workspace" | "dir" | "unknown";

export type SkillArtifact = {
  path: string;
  format: "tgz" | "tar";
};

export type BaselineFile = {
  path: string;
  sha256: string;
  size: number;
};

export type BeehiveSkillBaseline = {
  files: BaselineFile[];
  contentHash?: string;
};

export type BeehiveSkillMeta = {
  id: string;
  version: string;
  target: string;
  installedAt: string;
  source: BeehiveSkillSource;
  artifact?: SkillArtifact;
  baseline?: BeehiveSkillBaseline;
  packageName?: string;
};

export type SkillFileGroups = {
  managed: string[];
  tool: string[];
  unmanaged: string[];
};

export type InstalledSkill = {
  dir: string;
  meta: BeehiveSkillMeta;
};

export type WorkspaceSyncStatus = "unknown" | "synced" | "project_modified" | "workspace_changed";

export type WorkspaceSyncInfo = {
  status: WorkspaceSyncStatus;
  projectContentHash?: string;
  workspaceContentHash?: string;
  workspaceUpdatedAt?: string;
  workspaceVersion?: string;
};

export type Config = {
  targets?: {
    default?: string;
    trae?: { skillsDir?: string };
    cursor?: { skillsDir?: string };
    [k: string]: unknown;
  };
  workspace?: { dir?: string };
  install?: {
    source?: {
      default?: "workspace" | "dir" | "artifact";
      dir?: string;
      artifactDir?: string;
      artifact?: string;
    };
    strategy?: { onExisting?: string; onDrift?: string };
    actions?: { allowed?: { allowBackup?: boolean; allowDiscard?: boolean; allowPush?: boolean } };
  };
  [k: string]: unknown;
};

export type CommonCliOptions = {
  workspaceDir?: string;
  target?: string;
  skillsDir?: string;
  source?: "workspace" | "dir" | "artifact";
  sourceDir?: string;
  artifact?: string;
  artifactDir?: string;
};
