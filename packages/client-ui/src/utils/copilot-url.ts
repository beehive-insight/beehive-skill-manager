/**
 * copilot-url.ts — 构造 /copilot 跳转 URL 的小工具（v1.x Phase 4 上下文注入）。
 *
 * ⚠️ 2026-06-30 起暂未启用：UI 入口按钮已全部移除，Copilot Page 也不再消费 URL 上的
 * projectId/skillId。本工具及对应的 `buildContextHint` / `ChatRequest.context` 服务端链路
 * 完整保留，等下一轮重新设计"上下文来源"（建议改走 copilotStore `activeSource`，而非 URL
 * query param）后再启用。详见 `.trae/documents/plans/agent-handoff-prompt.md`。
 *
 * 历史用法（不再被调用，但保留签名）：
 *   - Projects 页："Ask Copilot" 按钮 → buildCopilotUrl({ projectId })
 *   - Workspace 页："Ask Copilot" 按钮 → buildCopilotUrl({ skillId })
 *   - 两个都有（罕见）：buildCopilotUrl({ projectId, skillId })
 *
 * 字段为 undefined / 空字符串时不会被写入 URL；保证 URL 最小化。
 */
export interface CopilotContextInput {
  projectId?: string;
  skillId?: string;
}

export function buildCopilotUrl(ctx: CopilotContextInput): string {
  const params = new URLSearchParams();
  if (ctx.projectId && ctx.projectId.trim()) params.set("projectId", ctx.projectId.trim());
  if (ctx.skillId && ctx.skillId.trim()) params.set("skillId", ctx.skillId.trim());
  const qs = params.toString();
  return qs ? `/copilot?${qs}` : "/copilot";
}