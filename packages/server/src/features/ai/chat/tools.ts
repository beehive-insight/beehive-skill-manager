/**
 * chat/tools.ts — AI agent 可调用的工具。
 *
 * 来源：原 src/ai/tools.ts（已从 LangChain `DynamicStructuredTool` 改写为 Vercel AI SDK `tool()`）。
 *
 * 协议变更：旧版用 `<tool>name</tool>` 文本标记，agent 自己解析；新版用 Vercel AI SDK
 * 原生 tool calling（model 自己产生 structured tool call，SDK 自动执行）。
 */
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { getWorkspacePackagesDir, readDirSkillDecl } from "@beehive-insight/skills-core";

import { debugLog, timeAsync } from "../../../shared/log/debug-logger.js";
import { buildGlobalMaintenanceSummary } from "../tools/maintenance-summary-service.js";
import { readSkillDoc } from "../tools/read-skill-doc-service.js";
import { getSkillVersions } from "../tools/get-skill-versions-service.js";
import { listWorkspaceSkills } from "../tools/list-workspace-skills-service.js";
import { searchSkills } from "../tools/search-skills-service.js";

/** 包一层 tool.execute：记录工具名 + 耗时 + 入参摘要（避开敏感字段） */
function instrumentedExecute<TArgs, TRet>(
  name: string,
  fn: (args: TArgs) => Promise<TRet>
): (args: TArgs) => Promise<TRet> {
  return async (args: TArgs) => {
    const start = Date.now();
    void debugLog("tool.invoke", { tool: name, argsShape: summarizeArgs(args) });
    try {
      const out = await fn(args);
      void debugLog("tool.ok", { tool: name, durMs: Date.now() - start });
      return out;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      void debugLog("tool.error", { tool: name, durMs: Date.now() - start, err: message });
      throw err;
    }
  };
}

/** 把入参形状压扁成可记录形态（key + 类型 + 长度/规模），避免把整个请求体写盘 */
function summarizeArgs(args: unknown): Record<string, unknown> {
  if (!args || typeof args !== "object") return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args as Record<string, unknown>)) {
    if (typeof v === "string") out[k] = { type: "string", len: v.length };
    else if (typeof v === "number") out[k] = { type: "number", value: v };
    else if (typeof v === "boolean") out[k] = { type: "boolean", value: v };
    else if (v && typeof v === "object") out[k] = { type: "object", keys: Object.keys(v).length };
    else out[k] = { type: typeof v };
  }
  return out;
}

/** timeAsync + instrumentedExecute 合体：嵌套两层 log（"tool.<name>" timing + tool.invoke/ok/error） */
function timedExecute<TArgs, TRet>(
  name: string,
  fn: (args: TArgs) => Promise<TRet>
): (args: TArgs) => Promise<TRet> {
  const instrumented = instrumentedExecute(name, fn);
  return (args) =>
    timeAsync(`tool.${name}`, () => instrumented(args), { tool: name }).catch((err) => {
      throw err;
    });
}

/**
 * 构造 Vercel AI SDK 风格的 tools map。
 * 调用方直接喂给 streamText({ ..., tools })。
 *
 * 返回类型用 `ToolSet`（v6 内部用 R 兼容多 overload 的 tool 结果）。
 */
export function buildTools(params: { workspaceDir: string }): ToolSet {
  // tool() v6 多个 overload，空 parameters 容易匹配到 wrong overload。
  // 显式用 zodSchema 包装以保证匹配到带 execute 的 overload。
  // 同样的，execute 显式标注返回类型以让 ToolSet 推断成 Tool<unknown, string>。
  const listInstalledSkills = tool({
    description: "List all installed skills in the current workspace, with their id and version",
    inputSchema: z.object({}),
    execute: timedExecute("listInstalledSkills", async (): Promise<string> => {
      const packagesDir = getWorkspacePackagesDir({ workspaceDir: params.workspaceDir });
      const entries = await fsReaddir(packagesDir).catch(() => [] as string[]);
      const lines: string[] = [];
      for (const id of entries) {
        try {
          const decl = await readDirSkillDecl({ rootDir: packagesDir, skillId: id });
          lines.push(`${decl.id}@${decl.version}`);
        } catch {
          // skip broken entries
        }
      }
      if (lines.length === 0) return "(无已安装 skill)";
      return lines.join("\n");
    })
  });

  // v1.x L2 P0：全局维护视图（汇总型只读工具）。
  // 协议来源：design.md §14.7.1。
  // 默认 scope=global；projectIdContext 仅作相关性提示。
  // 工具只生成结构化 JSON，由 AI 自行决定是否回显/聚合。
  const getGlobalMaintenanceSummary = tool({
    description:
      "跨 Projects + Workspace 汇总『现在该维护什么』：需要 push / publish / 同步的清单与统计。" +
      "默认范围为全局；可选传入 projectIdContext 仅作为相关性提示，不强制收窄。" +
      "支持 limit/cursor 分页；输出严格遵守 §14.7.1 协议（不输出 absDir 等本机敏感路径）。",
    inputSchema: z.object({
      projectIdContext: z.string().optional(),
      limits: z
        .object({
          maxProjects: z.number().int().positive().optional(),
          maxSkillsPerProject: z.number().int().positive().optional(),
          maxNeedsPushPerProject: z.number().int().positive().optional(),
          maxNeedsPublish: z.number().int().positive().optional(),
          maxReasonChars: z.number().int().positive().optional()
        })
        .optional(),
      cursor: z
        .object({
          projects: z.string().optional(),
          needsPublish: z.string().optional()
        })
        .optional()
    }),
    execute: timedExecute("getGlobalMaintenanceSummary", async (input): Promise<string> => {
      const summary = await buildGlobalMaintenanceSummary(input);
      return JSON.stringify(summary);
    })
  });

  // v1.x L2 其余：read_skill_doc
  // 协议：ReadSkillDocInput/Output（contracts）。
  // 安全：路径越界防护（service 内）+ limit clamp(<=200_000)；不回显 absDir。
  const read_skill_doc = tool({
    description:
      "只读读取 workspace 真源下某个 skill 的任意文件（默认 SKILL.md）。" +
      "支持相对路径（如 'docs/usage.md'）；安全：拒绝 ..、绝对路径、Windows 盘符。" +
      "limit 参数限制最大字符数（默认 200_000）。" +
      "不输出 absDir 等本机敏感路径；path 字段用 POSIX-relative 形式。",
    inputSchema: z.object({
      skillId: z.string().min(1),
      file: z.string().optional(),
      limit: z.number().int().nonnegative().optional()
    }),
    execute: timedExecute("read_skill_doc", async (input): Promise<string> => {
      try {
        const res = await readSkillDoc(input);
        return JSON.stringify(res);
      } catch (e) {
        return JSON.stringify({ ok: false, error: { kind: "internal", message: (e as Error).message } });
      }
    })
  });

  // v1.x L2 其余：get_skill_versions
  // 协议：GetSkillVersionsInput/Output（contracts）。
  // 输出：version + sha256 + size + modifiedAt（按 version 倒序），不回 absDir。
  const get_skill_versions = tool({
    description:
      "列出 workspace storage 中某个 skill 已发布的所有版本（artifact 元信息）。" +
      "返回 version + sha256 + size + modifiedAt；按 version 倒序。" +
      "maxVersions 参数限制返回数量（默认 50，最大 500）。" +
      "不输出 absDir 等本机敏感路径。",
    inputSchema: z.object({
      skillId: z.string().min(1),
      maxVersions: z.number().int().positive().optional()
    }),
    execute: timedExecute("get_skill_versions", async (input): Promise<string> => {
      try {
        const res = await getSkillVersions(input);
        return JSON.stringify(res);
      } catch (e) {
        return JSON.stringify({ skillId: input.skillId, versions: [], total: 0, error: (e as Error).message });
      }
    })
  });

  // v1.x L2 余下：list_workspace_skills
  // 协议：ListWorkspaceSkillsInput/Output（contracts）。
  // 区别于 listInstalledSkills：返回结构化对象（含 files/contentHash/updatedAt/hasDoc/errors），但**不输出 absDir**。
  const list_workspace_skills = tool({
    description:
      "列出 workspace 真源（packages/）下所有 skill 的结构化元信息。" +
      "区别于 listInstalledSkills：返回完整对象（含 files、contentHash、updatedAt、hasDoc、errors）。" +
      "支持 limit/cursor 分页（默认 100，最大 500）。" +
      "不输出 absDir 等本机敏感路径。",
    inputSchema: z.object({
      limit: z.number().int().positive().optional(),
      cursor: z.string().optional()
    }),
    execute: timedExecute("list_workspace_skills", async (input): Promise<string> => {
      try {
        const res = await listWorkspaceSkills(input);
        return JSON.stringify(res);
      } catch (e) {
        return JSON.stringify({ skills: [], total: 0, truncated: false, error: (e as Error).message });
      }
    })
  });

  // v1.x L2 余下：search_skills
  // 协议：SearchSkillsInput/Output（contracts）。
  // 模糊匹配（substring + case-insensitive），scope=workspace|projects|all。
  const search_skills = tool({
    description:
      "在 workspace 真源 + projects 中按 skillId 模糊搜索（substring + case-insensitive）。" +
      "scope 默认 all；可单独限制到 workspace 或 projects。" +
      "返回两端：workspace 真源命中（带 version/contentHash/updatedAt）+ projects 命中（每个 project 含同步状态/drift）。" +
      "不输出 absDir / projectDir 等本机敏感路径；强 limit 保护。",
    inputSchema: z.object({
      query: z.string().min(1).max(200),
      scope: z.enum(["all", "workspace", "projects"]).optional(),
      maxProjects: z.number().int().positive().optional(),
      maxWorkspaceSkills: z.number().int().positive().optional(),
      maxProjectSkills: z.number().int().positive().optional()
    }),
    execute: timedExecute("search_skills", async (input): Promise<string> => {
      try {
        const res = await searchSkills(input);
        return JSON.stringify(res);
      } catch (e) {
        return JSON.stringify({
          query: input.query,
          scope: input.scope ?? "all",
          workspace: { matches: [], total: 0 },
          projects: { matches: [] },
          truncated: { projects: false, workspace: false },
          error: (e as Error).message
        });
      }
    })
  });

  return {
    listInstalledSkills,
    getGlobalMaintenanceSummary,
    read_skill_doc,
    get_skill_versions,
    list_workspace_skills,
    search_skills
  };
}

async function fsReaddir(dir: string): Promise<string[]> {
  const fs = await import("node:fs/promises");
  const ents = await fs.readdir(dir, { withFileTypes: true });
  return ents.filter((e) => e.isDirectory()).map((e) => e.name);
}

/** 工具名列表（用于调试 / 日志 / future API） */
export function listTools(): string[] {
  return Object.keys(buildTools({ workspaceDir: "" }));
}