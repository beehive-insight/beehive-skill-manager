export type AnyRecord = Record<string, unknown>;

export type Config = {
  registry?: {
    default?: string;
    scopes?: Record<string, string>;
    allowPublicFallback?: boolean;
  };
  targets?: {
    default?: string;
    trae?: { skillsDir?: string };
    cursor?: { skillsDir?: string };
    [k: string]: unknown;
  };
  workspace?: { dir?: string };
  install?: {
    source?: {
      default?: "registry" | "workspace" | "dir";
      dir?: string;
    };
    strategy?: { onExisting?: string; onDrift?: string };
    actions?: { allowed?: { allowBackup?: boolean; allowDiscard?: boolean; allowPush?: boolean } };
  };
  security?: { verifyIntegrity?: boolean; requireScopeRegistry?: boolean };
  [k: string]: unknown;
};

export type CommonCliOptions = {
  registry?: string;
  workspaceDir?: string;
  target?: string;
  skillsDir?: string;
  source?: "registry" | "workspace" | "dir";
  sourceDir?: string;
};
