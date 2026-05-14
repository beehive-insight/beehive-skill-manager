import type {
  ApplyResponse,
  InstallApplyRequest,
  InstallPrepareRequest,
  PrepareResponse,
  ProjectRef,
  ProjectSummary,
  PushRequest,
  UninstallRequest,
  UpgradeApplyRequest,
  UpgradePrepareRequest,
  WorkspaceArtifact,
  WorkspaceDocResponse,
  WorkspaceImportRequest,
  WorkspaceImportResponse,
  WorkspacePublishRequest,
  WorkspacePublishResponse,
  WorkspaceSkill,
  WorkspaceSkillFile,
  WorkspaceSummary
} from "@beehive-insight/skills-contracts";

export type HttpError = Error & { status?: number; payload?: unknown };

export function getErrorMessage(err: unknown): string {
  if (!err) return "Unknown error";
  if (typeof err === "string") return err;
  if (err instanceof Error) {
    const anyErr = err as HttpError;
    const payload = anyErr.payload as unknown;
    if (payload && typeof payload === "object" && "message" in payload && typeof payload.message === "string") {
      return payload.message;
    }
    return err.message || "Unknown error";
  }
  return String(err);
}

function parsePayload(text: string, contentType: string): unknown {
  if (!text) return undefined;
  if (contentType.includes("application/json")) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
  return text;
}

async function httpRequest<T>(input: string, init?: RequestInit): Promise<T> {
  const res = await fetch(input, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {})
    }
  });
  const text = await res.text();
  const contentType = res.headers.get("content-type") ?? "";
  const payload = parsePayload(text, contentType);
  if (!res.ok) {
    const e = new Error(`HTTP ${res.status}`) as HttpError;
    e.status = res.status;
    e.payload = payload;
    throw e;
  }
  return payload as T;
}

export type ConfigEntry = { key: string; value: unknown; source: string; raw: unknown };

export const api = {
  listProjects(): Promise<ProjectRef[]> {
    return httpRequest<ProjectRef[]>("/api/projects");
  },
  addProject(body: { projectDir: string; label?: string }): Promise<ProjectRef> {
    return httpRequest<ProjectRef>("/api/projects", { method: "POST", body: JSON.stringify(body) });
  },
  deleteProject(id: string): Promise<{ ok: true }> {
    return httpRequest<{ ok: true }>(`/api/projects/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  getProjectSummary(id: string): Promise<ProjectSummary> {
    return httpRequest<ProjectSummary>(`/api/projects/${encodeURIComponent(id)}/summary`);
  },
  getProjectConfig(id: string): Promise<ConfigEntry[]> {
    return httpRequest<ConfigEntry[]>(`/api/projects/${encodeURIComponent(id)}/config`);
  },
  getProjectDoctor(id: string): Promise<unknown> {
    return httpRequest<unknown>(`/api/projects/${encodeURIComponent(id)}/doctor`);
  },
  installPrepare(projectId: string, body: InstallPrepareRequest): Promise<PrepareResponse> {
    return httpRequest<PrepareResponse>(`/api/projects/${encodeURIComponent(projectId)}/install/prepare`, {
      method: "POST",
      body: JSON.stringify(body)
    });
  },
  installApply(projectId: string, body: InstallApplyRequest): Promise<ApplyResponse> {
    return httpRequest<ApplyResponse>(`/api/projects/${encodeURIComponent(projectId)}/install/apply`, {
      method: "POST",
      body: JSON.stringify(body)
    });
  },
  upgradePrepare(projectId: string, body: UpgradePrepareRequest): Promise<PrepareResponse> {
    return httpRequest<PrepareResponse>(`/api/projects/${encodeURIComponent(projectId)}/upgrade/prepare`, {
      method: "POST",
      body: JSON.stringify(body)
    });
  },
  upgradeApply(projectId: string, body: UpgradeApplyRequest): Promise<ApplyResponse> {
    return httpRequest<ApplyResponse>(`/api/projects/${encodeURIComponent(projectId)}/upgrade/apply`, {
      method: "POST",
      body: JSON.stringify(body)
    });
  },
  uninstall(projectId: string, body: UninstallRequest): Promise<ApplyResponse> {
    return httpRequest<ApplyResponse>(`/api/projects/${encodeURIComponent(projectId)}/uninstall`, {
      method: "POST",
      body: JSON.stringify(body)
    });
  },
  push(projectId: string, body: PushRequest): Promise<ApplyResponse> {
    return httpRequest<ApplyResponse>(`/api/projects/${encodeURIComponent(projectId)}/push`, {
      method: "POST",
      body: JSON.stringify(body)
    });
  },
  getWorkspaceSummary(): Promise<WorkspaceSummary> {
    return httpRequest<WorkspaceSummary>("/api/workspace/summary");
  },
  listWorkspaceSkills(): Promise<WorkspaceSkill[]> {
    return httpRequest<WorkspaceSkill[]>("/api/workspace/skills");
  },
  listWorkspaceArtifacts(): Promise<WorkspaceArtifact[]> {
    return httpRequest<WorkspaceArtifact[]>("/api/workspace/artifacts");
  },
  deleteWorkspaceArtifact(body: { skillId: string; version: string }): Promise<{ ok: true }> {
    return httpRequest<{ ok: true }>("/api/workspace/artifacts/delete", { method: "POST", body: JSON.stringify(body) });
  },
  getWorkspaceDoc(skillId: string, params?: { file?: string; limit?: number }): Promise<WorkspaceDocResponse> {
    const parts: string[] = [];
    if (params?.file) parts.push(`file=${encodeURIComponent(params.file)}`);
    if (params?.limit !== undefined) parts.push(`limit=${encodeURIComponent(String(params.limit))}`);
    const qs = parts.length ? `?${parts.join("&")}` : "";
    return httpRequest<WorkspaceDocResponse>(`/api/workspace/docs/${encodeURIComponent(skillId)}${qs}`);
  },
  listWorkspaceSkillFiles(skillId: string): Promise<WorkspaceSkillFile[]> {
    return httpRequest<WorkspaceSkillFile[]>(`/api/workspace/docs/${encodeURIComponent(skillId)}/files`);
  },
  importWorkspaceSkill(body: WorkspaceImportRequest): Promise<WorkspaceImportResponse> {
    return httpRequest<WorkspaceImportResponse>("/api/workspace/import", { method: "POST", body: JSON.stringify(body) });
  },
  publishWorkspaceSkill(body: WorkspacePublishRequest): Promise<WorkspacePublishResponse> {
    return httpRequest<WorkspacePublishResponse>("/api/workspace/publish", { method: "POST", body: JSON.stringify(body) });
  }
};
