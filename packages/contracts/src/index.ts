export type ProjectRef = {
  id: string;
  projectDir: string;
  label?: string;
  addedAt: string;
};

export type DriftSummary = {
  added: string[];
  modified: string[];
  deleted: string[];
};

export type SkillSummary = {
  id: string;
  version: string;
  target: string;
  installedAt?: string;
  source?: string;
  drift: boolean;
  driftSummary?: DriftSummary;
  workspaceSyncStatus?: "unknown" | "synced" | "project_modified" | "workspace_changed";
  projectContentHash?: string;
  workspaceContentHash?: string;
  workspaceUpdatedAt?: string;
  workspaceVersion?: string;
  dir: string;
};

export type ProjectSummary = {
  project: ProjectRef;
  manifestFound: boolean;
  stateFound: boolean;
  skills: SkillSummary[];
  errors: Array<{ kind: "scan" | "drift"; message: string; skillDir?: string }>;
};

export type AllowedConflictAction = "abort" | "discard" | "backup" | "push";

export type OperationConflict = {
  kind: "existing" | "drift";
  allowedActions: AllowedConflictAction[];
  driftSummary?: DriftSummary;
};

export type PrepareItemResult =
  | { status: "ready"; skillId: string }
  | { status: "conflict"; skillId: string; conflict: OperationConflict }
  | { status: "error"; skillId: string; error: string };

export type ApplyItemResult =
  | { status: "ok"; skillId: string; message?: string }
  | { status: "skipped"; skillId: string; message?: string }
  | { status: "error"; skillId: string; error: string };

export type InstallSource = "workspace" | "dir";

export type ConflictResolution = { skillId: string; action: AllowedConflictAction };

export type PrepareResponse = { items: PrepareItemResult[] };

export type ApplyResponse = { items: ApplyItemResult[] };

export type InstallPrepareRequest = {
  source?: InstallSource;
  items: Array<{ skillId: string; version?: string; packageName?: string }>;
};

export type InstallApplyRequest = InstallPrepareRequest & {
  resolutions?: ConflictResolution[];
};

export type UpgradePrepareRequest = {
  source?: InstallSource;
  items: Array<{ skillId: string; toVersion?: string }>;
};

export type UpgradeApplyRequest = UpgradePrepareRequest & {
  resolutions?: ConflictResolution[];
};

export type UninstallRequest = { skillIds: string[]; force?: boolean };

export type PushRequest = { skillId: string };

export type WorkspaceSummary = {
  workspaceDir: string;
  packagesDir: string;
  storageDir: string;
  packagesExists: boolean;
  storageExists: boolean;
};

export type WorkspaceSkill = {
  id: string;
  version?: string;
  dir: string;
  hasDoc: boolean;
  files?: string[];
  updatedAt?: string;
  contentHash?: string;
  errors?: string[];
};

export type WorkspaceSkillFile = {
  path: string;
  type: "file" | "directory";
  size?: number;
};

export type WorkspaceArtifact = {
  skillId: string;
  version: string;
  path: string;
  size: number;
  modifiedAt: string;
};

export type WorkspaceDocResponse = {
  skillId: string;
  path: string;
  content: string;
  truncated?: boolean;
  totalSize?: number;
};

export type WorkspaceImportRequest = {
  skillId: string;
  fromDir: string;
};

export type WorkspaceImportResponse = {
  skillId: string;
  fromDir: string;
  targetDir: string;
  backupDir?: string;
};

export type WorkspacePublishRequest = {
  skillId: string;
};

export type WorkspacePublishResponse = {
  skillId: string;
  version: string;
  artifactPath: string;
  sha256: string;
  size: number;
  status: "created" | "unchanged";
};

