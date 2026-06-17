/**
 * list-workspace-skills-service.ts — Copilot 工具 list_workspace_skills 的 service 实现。
 *
 * 职责：列出 workspace 真源（packages/）下所有 skill 的结构化元信息。
 *
 * 与 listInstalledSkills 的区别：
 * - listInstalledSkills：返回纯文本字符串列表（id@version）
 * - list_workspace_skills：返回结构化对象（含 files/contentHash/updatedAt/hasDoc/errors）
 *
 * 安全口径：
 * 1) 复用 workspace-scan-service.listSkills()（已有完整数据形态）
 * 2) 出口剥掉 `dir`（absDir），避免泄露本机路径
 * 3) 严格 limit / cursor 保护
 */
import type {
  ListWorkspaceSkillEntry,
  ListWorkspaceSkillsInput,
  ListWorkspaceSkillsOutput
} from "@beehive-insight/skills-contracts";

import { timeAsync } from "../../../shared/log/debug-logger.js";
import { listSkills } from "../../workspace/workspace-scan-service.js";

const DEFAULT_LIMIT = 100;
const HARD_MAX = 500;

function clampLimit(n: number | undefined): number {
  if (n === undefined || !Number.isFinite(n)) return DEFAULT_LIMIT;
  if (n < 1) return 1;
  if (n > HARD_MAX) return HARD_MAX;
  return Math.floor(n);
}

function encodeCursor(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}
function decodeCursor(value: string | undefined): number {
  if (!value) return 0;
  try {
    const v = parseInt(Buffer.from(value, "base64url").toString("utf8"), 10);
    return Number.isFinite(v) && v >= 0 ? v : 0;
  } catch {
    return 0;
  }
}

export async function listWorkspaceSkills(
  input: ListWorkspaceSkillsInput | undefined
): Promise<ListWorkspaceSkillsOutput> {
  return timeAsync("svc.listWorkspaceSkills", () => listWorkspaceSkillsInner(input), {
    limit: input?.limit ?? null,
    hasCursor: Boolean(input?.cursor)
  });
}

async function listWorkspaceSkillsInner(
  input: ListWorkspaceSkillsInput | undefined
): Promise<ListWorkspaceSkillsOutput> {
  const limit = clampLimit(input?.limit);
  const startIdx = decodeCursor(input?.cursor);

  // workspace-scan-service.listSkills() 内部已用 try/catch 吞单条错误（errors 字段），
  // 这里只剥掉 dir 字段。
  const all = await listSkills();
  const page = all.slice(startIdx, startIdx + limit);
  const truncated = startIdx + page.length < all.length;

  const skills: ListWorkspaceSkillEntry[] = page.map((s) => ({
    id: s.id,
    version: s.version,
    files: s.files,
    contentHash: s.contentHash,
    updatedAt: s.updatedAt,
    hasDoc: s.hasDoc,
    errors: s.errors
    // 注意：刻意不输出 s.dir（absDir）
  }));

  return {
    skills,
    total: all.length,
    truncated,
    nextCursor: truncated ? encodeCursor(String(startIdx + page.length)) : undefined
  };
}