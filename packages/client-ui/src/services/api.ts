import type {
  AIConfigPutRequest,
  AIConfigPutResponse,
  AIConfigResponse,
  AIModelValidateResponse,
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
import type { Conversation } from "../stores/copilotStore";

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
  },

  getAIConfig(): Promise<AIConfigResponse["config"]> {
    return httpRequest<AIConfigResponse>("/api/ai/config").then((r) => r.config);
  },

  saveAIConfig(body: AIConfigPutRequest): Promise<AIConfigPutResponse["config"]> {
    return httpRequest<AIConfigPutResponse>("/api/ai/config", { method: "PUT", body: JSON.stringify(body) }).then((r) => r.config);
  },

  /**
   * 校验当前生效的 AI 模型连通性（只读 server-side config，不接收 body）。
   * 服务端强制 12s 超时；任何情况都返回 200 + { ok, latencyMs, message }。
   */
  validateAIModel(): Promise<AIModelValidateResponse> {
    return httpRequest<AIModelValidateResponse>("/api/ai/model-validate", { method: "POST" });
  },

  listConversations(): Promise<Array<Omit<Conversation, "messages">>> {
    return httpRequest<Array<Omit<Conversation, "messages">>>("/api/ai/conversations");
  },

  getConversation(id: string): Promise<Conversation> {
    return httpRequest<Conversation>(`/api/ai/conversations/${encodeURIComponent(id)}`);
  },

  createConversation(body: { id?: string; title?: string }): Promise<Conversation> {
    return httpRequest<Conversation>("/api/ai/conversations", { method: "POST", body: JSON.stringify(body) });
  },

  renameConversation(id: string, title: string): Promise<Conversation> {
    return httpRequest<Conversation>(`/api/ai/conversations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ title })
    });
  },

  deleteConversation(id: string): Promise<{ ok: true }> {
    return httpRequest<{ ok: true }>(`/api/ai/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
  },

  /**
   * 流式 chat：按 `text/plain` 字节流读 delta 文本。
   * Server 端点：`POST /api/ai/chat/:conversationId`，body `{ message, context? }`。
   * Tool calls 由 Vercel AI SDK 在服务端消化，client 只看到 assistant 文本；
   * 文本中可能嵌入 ```json action``` 块，由 use-chat-service 解析。
   *
   * context（v1.x Phase 4）：可选上下文，由 CopilotPage 从 URL ?projectId&skillId 透传；
   * 后端会附加到 system message 末尾，不修改 message 本身。
   */
  async *chatTextStream(
    conversationId: string,
    message: string,
    options?: { signal?: AbortSignal; context?: { projectId?: string; skillId?: string } }
  ): AsyncGenerator<{ delta: string }, void, void> {
    const signal = options?.signal;
    const ctx = options?.context;
    const body: { message: string; context?: { projectId?: string; skillId?: string } } = { message };
    if (ctx && (ctx.projectId || ctx.skillId)) body.context = ctx;
    const response = await fetch(`/api/ai/chat/${encodeURIComponent(conversationId)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal
    });

    if (!response.ok) {
      const text = await response.text();
      const e = new Error(`HTTP ${response.status}: ${text}`) as HttpError;
      e.status = response.status;
      throw e;
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error("No response body");
    }

    const decoder = new TextDecoder();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const delta = decoder.decode(value, { stream: true });
        if (delta) yield { delta };
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // ignore
      }
    }
  }
};
