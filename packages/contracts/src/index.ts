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

/**
 * AI chat 请求体（POST /api/ai/chat/:conversationId）。
 *  - message：用户这一轮的输入；conversationId 在 URL path。
 *  - context（v1.x Phase 4 起，可选）：从 Projects / Workspace 跳到 /copilot 时携带的实体引用。
 *    后端会把 context 作为额外提示附加到 system message 末尾，不修改 message 本身、
 *    不影响历史 user/assistant 消息的可读性。context 字段为空时不注入。
 */
export type ChatContext = {
  /** 来源项目 ID（与 api/projects 对齐）；可省略。 */
  projectId?: string;
  /** 来源 skill ID（workspace 或 project 维度）；可省略。 */
  skillId?: string;
};

export type ChatRequest = {
  message: string;
  context?: ChatContext;
};

/** AI config 来源（env 模式 / 客户端模式） */
export type AIConfigSource = "env" | "client";

/** AI config GET 响应 */
export type AIConfigResponse = {
  source: AIConfigSource;
  editable: boolean;
  config: {
    provider: "openai" | "openrouter" | "ollama" | "deepseek";
    baseURL?: string;
    modelName: string;
    /** 是否已配置 apiKey（不会回填 raw key；只用于前端展示"已设置 / 未设置"） */
    hasApiKey: boolean;
    /** 屏蔽后的 apiKey：***<last4>，仅展示；前端必须永不回填到 PUT 请求 */
    apiKeyMasked?: string;
  };
};

/** AI config PUT 请求体（patch 语义；解决 L4 P1 的 apiKey 污染）
 *  - apiKey 缺失 / undefined → 保留原值（前端没动这一项）
 *  - apiKey === null         → 清空（前端显式置空）
 *  - apiKey === ""           → 清空（同上）
 *  - apiKey === "sk-..."     → 覆盖
 */
export type AIConfigPutRequest = {
  provider?: "openai" | "openrouter" | "ollama" | "deepseek";
  baseURL?: string;
  apiKey?: string | null;
  modelName?: string;
};

/** AI config PUT 响应：与 GET 形态一致（client view）。 */
export type AIConfigPutResponse = {
  source: AIConfigSource;
  config: AIConfigResponse["config"];
};

/**
 * AI 模型校验（POST /api/ai/model-validate）：只读 server-side 当前生效的配置，不接收 body。
 * 任何情况都 200，由 ok 区分成败。
 */
export type AIModelValidateRequest = Record<string, never>;

export type AIModelValidateResponse = {
  ok: boolean;
  /** 端到端耗时（ms） */
  latencyMs: number;
  /** ok=true 时：模型返回的前 200 字符；ok=false 时：脱敏后的错误信息或超时提示 */
  message: string;
};

// ── Copilot v1.x L2 P0: 全局维护视图（汇总型只读工具）──────────────────────
//
// 协议来源：design.md §14.7.1。
// 工具名（建议）：getGlobalMaintenanceSummary。
// 范围口径：默认 global；projectIdContext 仅用于提高相关性，不强制收窄。
//
// 重要约束：
// 1) 不输出 absDir 等本机敏感路径；如确需输出路径仅用 basename。
// 2) reason 文本必须截断到 maxReasonChars；禁止回显大段内容。
// 3) truncated.* = true 时必须给出对应的 nextCursor。

/** Tool 输入 */
export type GlobalMaintenanceSummaryInput = {
  /** 可选：仅作为"上下文提示"提高相关性，不强制把范围收窄为单一 project。 */
  projectIdContext?: string;
  limits?: {
    maxProjects?: number;
    maxSkillsPerProject?: number;
    maxNeedsPushPerProject?: number;
    maxNeedsPublish?: number;
    maxReasonChars?: number;
  };
  cursor?: {
    projects?: string;
    needsPublish?: string;
  };
};

/** Scope 元信息（明确表达"全局"语义，便于前端展示） */
export type GlobalMaintenanceScope = {
  type: "global";
  projectIdContext?: string;
};

/** 单个 project 的同步状态摘要 */
export type GlobalMaintenanceProjectSummary = {
  skillsTotal: number;
  needsPush: number;
  workspaceChanged: number;
  synced: number;
  unknown: number;
};

/** needsPush / workspaceChanged 明细（每条尽量短小） */
export type GlobalMaintenanceSkillEntry = {
  skillId: string;
  version?: string;
  workspaceSyncStatus: "project_modified" | "workspace_changed";
  drift: boolean;
  /** 短文本，截断到 maxReasonChars（默认 120） */
  reason: string;
};

/** needsPublish 明细 */
export type GlobalMaintenancePublishEntry = {
  skillId: string;
  version: string;
  /** 短文本 */
  reason: string;
};

/** 单个 project 视图 */
export type GlobalMaintenanceProjectEntry = {
  projectId: string;
  label?: string;
  summary: GlobalMaintenanceProjectSummary;
  needsPushSkills: GlobalMaintenanceSkillEntry[];
  workspaceChangedSkills: GlobalMaintenanceSkillEntry[];
};

export type GlobalMaintenanceCounts = {
  projectsTotal: number;
  projectsScanned: number;
  needsPushProjects: number;
  needsPushSkills: number;
  needsPublishSkills: number;
};

export type GlobalMaintenanceTruncated = {
  projects: boolean;
  needsPush: boolean;
  needsPublish: boolean;
};

export type GlobalMaintenanceNextCursor = {
  projects?: string;
  needsPublish?: string;
};

/** Tool 输出 */
export type GlobalMaintenanceSummary = {
  scope: GlobalMaintenanceScope;
  generatedAt: string;
  counts: GlobalMaintenanceCounts;
  projects: GlobalMaintenanceProjectEntry[];
  workspace: {
    needsPublish: GlobalMaintenancePublishEntry[];
  };
  truncated: GlobalMaintenanceTruncated;
  nextCursor: GlobalMaintenanceNextCursor;
};

// ── Copilot v1.x L2 其余：read_skill_doc / get_skill_versions（零散只读工具）──
//
// 安全口径（与 L2 P0 一致）：
// 1) 不输出 absDir 等本机敏感路径；path 用 POSIX-relative 形式（与 beehive-skill.json.files 同口径）
// 2) 强 limit 保护：read 限制最大字符数；get_skill_versions 限制最大版本数
// 3) read_skill_doc 必须做路径越界防护（拒绝 ..、绝对路径、盘符、符号链接越界）

/** read_skill_doc 输入 */
export type ReadSkillDocInput = {
  skillId: string;
  /** 相对路径（POSIX 形式，如 "SKILL.md" 或 "docs/usage.md"）；缺省 = "SKILL.md" */
  file?: string;
  /** 最大字符数（utf-8）；clamp 到 [0, 200_000]，0 表示不读内容只返回 totalSize */
  limit?: number;
};

/** read_skill_doc 输出 */
export type ReadSkillDocOutput = {
  skillId: string;
  /** POSIX-relative 路径（不输出 absDir） */
  path: string;
  /** 文件内容（按 limit 截断） */
  content: string;
  /** 是否因 limit 截断 */
  truncated?: boolean;
  /** 文件实际字节数 */
  totalSize: number;
};

/** read_skill_doc 错误结果（语义错误而非抛错，让 tool 返回明确信号） */
export type ReadSkillDocError =
  | { kind: "not_found"; skillId: string; file: string }
  | { kind: "invalid_path"; skillId: string; file: string; reason: string }
  | { kind: "not_a_file"; skillId: string; file: string };

/** get_skill_versions 输入 */
export type GetSkillVersionsInput = {
  skillId: string;
  /** 最多返回多少版本（按 version 倒序）；clamp 到 [1, 500] */
  maxVersions?: number;
};

/** 单个版本（来自 <workspace>/storage/<skillId>/<skillId>@<version>.tgz） */
export type SkillVersionEntry = {
  version: string;
  sha256: string;
  size: number;
  modifiedAt: string;
};

/** get_skill_versions 输出 */
export type GetSkillVersionsOutput = {
  skillId: string;
  versions: SkillVersionEntry[];
  /** storage 中实际匹配文件总数（可能 > versions.length） */
  total: number;
};

// ── Copilot v1.x L2 余下：list_workspace_skills / search_skills（零散只读工具）──
//
// 安全口径（与 L2 P0 / 其余工具一致）：
// 1) 不输出 absDir 等本机敏感路径；只暴露 basename / 相对路径
// 2) 严格 limit / cursor / 截断保护
// 3) query 强校验（长度 + 转义），避免大 query 拖垮响应

/** list_workspace_skills 输入 */
export type ListWorkspaceSkillsInput = {
  /** 最大返回数量；clamp 到 [1, 500] */
  limit?: number;
  /** opaque cursor（base64url 包装的整数下标） */
  cursor?: string;
};

/** list_workspace_skills 输出（无 absDir） */
export type ListWorkspaceSkillEntry = {
  id: string;
  version?: string;
  files?: string[];
  contentHash?: string;
  updatedAt?: string;
  hasDoc: boolean;
  /** decl 读取错误信息（若有） */
  errors?: string[];
};

export type ListWorkspaceSkillsOutput = {
  skills: ListWorkspaceSkillEntry[];
  total: number;
  truncated: boolean;
  nextCursor?: string;
};

/** search_skills 输入 */
export type SearchSkillsScope = "all" | "workspace" | "projects";

export type SearchSkillsInput = {
  /** 模糊查询字符串（substring + case-insensitive）；trim 后非空，长度 ≤ 200 */
  query: string;
  /** 查询范围；默认 "all" */
  scope?: SearchSkillsScope;
  /** project scope 内的最大 project 数；clamp 到 [1, 100]（默认 30） */
  maxProjects?: number;
  /** workspace 真源下的最大返回数；clamp 到 [1, 200]（默认 100） */
  maxWorkspaceSkills?: number;
  /** 单个 project 中匹配的最大 skill 数；clamp 到 [1, 100]（默认 30） */
  maxProjectSkills?: number;
};

/** workspace 真源下命中的 skill */
export type SearchWorkspaceHit = {
  skillId: string;
  version?: string;
  contentHash?: string;
  updatedAt?: string;
};

/** 单个 project 中命中的 skill */
export type SearchProjectSkillHit = {
  skillId: string;
  version?: string;
  workspaceSyncStatus?: "unknown" | "synced" | "project_modified" | "workspace_changed";
  drift?: boolean;
};

/** search_skills 在 projects scope 的输出 */
export type SearchProjectsHit = {
  projectId: string;
  label?: string;
  matches: SearchProjectSkillHit[];
  /** 该 project 中实际匹配 skill 总数（可能 > matches.length） */
  matchedTotal: number;
};

/** search_skills 输出 */
export type SearchSkillsOutput = {
  query: string;
  scope: SearchSkillsScope;
  workspace: {
    matches: SearchWorkspaceHit[];
    total: number;
  };
  projects: {
    matches: SearchProjectsHit[];
  };
  truncated: {
    projects: boolean;
    workspace: boolean;
  };
};

