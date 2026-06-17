export type ActionType =
  | "execute_install"
  | "execute_upgrade"
  | "execute_push"
  | "execute_publish"
  | "execute_uninstall"
  | "request_clarification";

export interface ActionPayload {
  projectId?: string;
  skillId?: string;
  skillIds?: string[];
  version?: string;
  source?: "workspace" | "dir";
  items?: Array<{ skillId: string; version?: string }>;
}

export interface ActionConfig {
  id: string;
  actionType: ActionType;
  payload: ActionPayload;
}