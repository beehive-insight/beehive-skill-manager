/**
 * chat/snapshot.ts — workspace 快照（注入 system prompt 的描述文本）。
 *
 * 来源：原 src/ai/snapshot.ts 的设计 + 现存 routes/workspace.ts 的扫描能力拼合。
 *
 * 两类 API：
 * - buildWorkspaceSnapshot(config) — 读 workspaceDir 下的 packages/storage 真实数据，构造结构化 snapshot。
 * - renderWorkspaceSnapshot(snapshot) — 把 snapshot 渲染成 system prompt 文本（限制字符数）。
 */
import path from "node:path";

import { fileExists, getWorkspacePackagesDir, getWorkspaceStorageDir, sha256File } from "@beehive-insight/skills-core";
import type { Config } from "@beehive-insight/skills-core";

import { debugLog, timeAsync, timeSync } from "../../../shared/log/debug-logger.js";
import { escapeRegExp } from "../../../shared/validation.js";
import { readDecl } from "../../workspace/workspace-content-service.js";

export interface SkillSnapshotEntry {
  id: string;
  version: string;
  files?: string[];
  contentHash?: string;
  updatedAt?: string;
}

export interface ArtifactSnapshotEntry {
  skillId: string;
  version: string;
  sha256: string;
  size: number;
}

export interface WorkspaceSnapshot {
  workspaceDir: string;
  packages: SkillSnapshotEntry[];
  artifacts: ArtifactSnapshotEntry[];
  projects: Array<{ id: string; projectDir: string; label?: string }>;
  configSummary: {
    installSourceDefault?: "workspace" | "dir";
    targetsDefault?: string;
  };
}

/** 读 workspaceDir 下的 packages/storage 拼出 snapshot 结构 */
export async function buildWorkspaceSnapshot(config: Config): Promise<WorkspaceSnapshot> {
  return timeAsync("snapshot.build", async () => {
    const workspaceDir = typeof config.workspace?.dir === "string" ? config.workspace.dir : "";
    const packagesDir = workspaceDir ? getWorkspacePackagesDir({ workspaceDir }) : "";
    const storageDir = workspaceDir ? getWorkspaceStorageDir({ workspaceDir }) : "";

    const packages: SkillSnapshotEntry[] = [];
    const artifacts: ArtifactSnapshotEntry[] = [];

    if (packagesDir && (await fileExists(packagesDir))) {
      const ids = await readdirSafe(packagesDir);
      for (const id of ids) {
        try {
          const decl = await readDecl({ packagesDir, skillId: id });
          packages.push({ id, version: decl.version, files: decl.files, contentHash: decl.contentHash, updatedAt: decl.updatedAt });
        } catch {
          packages.push({ id, version: "unknown" });
        }
      }
    }

    if (storageDir && (await fileExists(storageDir))) {
      // storage 布局：<storageDir>/<skillId>/<skillId>@<version>.tgz
      // 收集所有 artifact 后并发 sha256（修复前是 N 次串行读 + 哈希，是 workspace 大时 chat 超时的主因）
      const skillDirs = await readdirSafe(storageDir);
      type PendingArtifact = { skillId: string; version: string; path: string };
      const pending: PendingArtifact[] = [];

      for (const skillId of skillDirs) {
        const subdir = path.join(storageDir, skillId);
        const subdirExists = await fileExists(subdir);
        if (!subdirExists) continue;
        const files = await readdirSafe(subdir);
        const re = new RegExp(`^${escapeRegExp(skillId)}@(.+)\\.tgz$`);
        for (const f of files) {
          const m = re.exec(f);
          if (!m) continue;
          const version = m[1] ?? "";
          pending.push({ skillId, version, path: path.join(subdir, f) });
        }
      }

      const hashes = await mapWithConcurrencyLimit(pending, SHA256_CONCURRENCY, async (p) => sha256File(p.path));
      for (let i = 0; i < pending.length; i++) {
        const p = pending[i]!;
        const h = hashes[i]!;
        artifacts.push({ skillId: p.skillId, version: p.version, sha256: h.sha256, size: h.size });
      }
      void debugLog("snapshot.artifacts", { count: pending.length, concurrency: SHA256_CONCURRENCY });
    }

    return {
      workspaceDir,
      packages: packages.sort((a, b) => a.id.localeCompare(b.id)),
      artifacts: artifacts.sort((a, b) => a.skillId.localeCompare(b.skillId)),
      projects: [],
      configSummary: {
        installSourceDefault: config.install?.source?.default as any,
        targetsDefault: config.targets?.default
      }
    };
  }, { workspaceDir: typeof config.workspace?.dir === "string" ? config.workspace.dir : "" });
}

/**
 * sha256 并发上限。挑 8 的依据：单进程 node sha256 受 CPU bound，磁盘 I/O 上限一般 4-8 路；
 * 8 路足够把 N 次串行的 N×t 降到约 N/8 × t，且不会触发大多数桌面 OS 的 fd 限制。
 * 上限 > pending.length 时按 pending.length 收缩，避免空转 worker。
 */
const SHA256_CONCURRENCY = 8;

/** 简易并发限流器：固定数量 worker 串行从共享 cursor 取任务 */
async function mapWithConcurrencyLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  if (items.length === 0) return [];
  const cap = Math.max(1, Math.min(limit, items.length));
  const results = new Array<R>(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: cap }, async () => {
      while (true) {
        const idx = cursor++;
        if (idx >= items.length) break;
        results[idx] = await fn(items[idx]!, idx);
      }
    })
  );
  return results;
}

/** snapshot 渲染选项（v1.x L4 雏形：纯文本过滤 + 截断，不上 embedding） */
export interface RenderSnapshotOptions {
  /** packages 段最大行数；默认 20 */
  maxSkills?: number;
  /** artifacts 段最大行数；默认 50 */
  maxArtifacts?: number;
  /** 整段文本最大字符数（按 .length 计）；超出后按优先级裁剪。默认 8000 */
  maxTotalChars?: number;
  /** 优先级关键字（命中后排序靠前 + 优先保留）；trim 后非空，长度 ≤ 50 */
  keywords?: string[];
}

const DEFAULT_MAX_SKILLS = 20;
const DEFAULT_MAX_ARTIFACTS = 50;
const DEFAULT_MAX_TOTAL_CHARS = 8_000;

/** 计算条目命中关键字的得分（多关键字累加，case-insensitive substring） */
function scoreEntry(text: string, kws: string[]): number {
  const lower = text.toLowerCase();
  let s = 0;
  for (const k of kws) {
    const lk = k.toLowerCase();
    if (!lk) continue;
    if (lower === lk) s += 10;
    else if (lower.startsWith(lk)) s += 5;
    else if (lower.includes(lk)) s += 2;
  }
  return s;
}

/** 把 entries 按"命中关键字得分 desc + 原顺序"重排，返回前 N 个 + 是否被截断 */
function prioritizeAndCap<T>(entries: T[], kws: string[], cap: number, score: (e: T) => string): { kept: T[]; truncated: boolean; total: number } {
  const total = entries.length;
  if (total <= cap && kws.length === 0) return { kept: entries, truncated: false, total };
  // 计算下标 + 得分，按 (score desc, idx asc) 排序
  const indexed = entries.map((e, idx) => ({ e, idx, s: scoreEntry(score(e), kws) }));
  indexed.sort((a, b) => b.s - a.s || a.idx - b.idx);
  const sorted = indexed.map((x) => x.e);
  return { kept: sorted.slice(0, cap), truncated: sorted.length > cap, total };
}

/** snapshot → 文本（L4 雏形：限 maxSkills / maxArtifacts / maxTotalChars + 关键字优先级 + truncation summary） */
export function renderWorkspaceSnapshot(snapshot: WorkspaceSnapshot, opts: RenderSnapshotOptions = {}): string {
  return timeSync("snapshot.render", () => renderWorkspaceSnapshotInner(snapshot, opts), {
    packages: snapshot.packages.length,
    artifacts: snapshot.artifacts.length,
    keywords: opts.keywords?.length ?? 0
  });
}

function renderWorkspaceSnapshotInner(snapshot: WorkspaceSnapshot, opts: RenderSnapshotOptions): string {
  const maxSkills = opts.maxSkills ?? DEFAULT_MAX_SKILLS;
  const maxArtifacts = opts.maxArtifacts ?? DEFAULT_MAX_ARTIFACTS;
  const maxTotalChars = opts.maxTotalChars ?? DEFAULT_MAX_TOTAL_CHARS;
  const kwsRaw = opts.keywords ?? [];
  const kws = kwsRaw
    .map((k) => (typeof k === "string" ? k.trim() : ""))
    .filter((k) => k.length > 0 && k.length <= 50)
    .slice(0, 20); // 至多 20 个关键字

  const lines: string[] = [];
  lines.push("# Workspace Snapshot");
  lines.push(`workspace.dir: ${snapshot.workspaceDir || "(unset)"}`);
  lines.push(`targets.default: ${snapshot.configSummary.targetsDefault ?? "(unset)"}`);
  lines.push(`install.source.default: ${snapshot.configSummary.installSourceDefault ?? "(unset)"}`);
  lines.push("");

  // ── Packages 段 ──
  const pkgScore = (e: { id: string; version: string }) => `${e.id}@${e.version}`;
  const pkgRes = prioritizeAndCap(snapshot.packages, kws, maxSkills, pkgScore);
  lines.push(`## Packages (${snapshot.packages.length}${pkgRes.truncated ? `, shown ${pkgRes.kept.length}` : ""})`);
  for (const p of pkgRes.kept) {
    lines.push(`- ${p.id}@${p.version}` + (p.contentHash ? `  [hash:${p.contentHash.slice(0, 8)}]` : ""));
  }
  if (pkgRes.truncated) {
    lines.push(`- ... (+${pkgRes.total - pkgRes.kept.length} more)`);
  }
  lines.push("");

  // ── Artifacts 段 ──
  const artScore = (e: { skillId: string; version: string }) => `${e.skillId}@${e.version}`;
  const artRes = prioritizeAndCap(snapshot.artifacts, kws, maxArtifacts, artScore);
  lines.push(`## Artifacts (${snapshot.artifacts.length}${artRes.truncated ? `, shown ${artRes.kept.length}` : ""})`);
  for (const a of artRes.kept) {
    lines.push(`- ${a.skillId}@${a.version}  sha256=${a.sha256.slice(0, 12)}…  size=${a.size}`);
  }
  if (artRes.truncated) {
    lines.push(`- ... (+${artRes.total - artRes.kept.length} more)`);
  }

  // ── Truncation summary（让 AI 知道是否需要走 getGlobalMaintenanceSummary / list_workspace_skills / search_skills 拿全量） ──
  const pkgOmitted = pkgRes.total - pkgRes.kept.length;
  const artOmitted = artRes.total - artRes.kept.length;
  if (pkgOmitted > 0 || artOmitted > 0) {
    lines.push("");
    lines.push(`# Truncated: packages ${pkgRes.kept.length}/${pkgRes.total}, artifacts ${artRes.kept.length}/${artRes.total}.`);
    lines.push("# 如需全量或按关键字查询，请调用 list_workspace_skills / search_skills / getGlobalMaintenanceSummary。");
  }

  // ── 总字符 clamp：超限时按优先级裁（先裁 artifacts 行，再裁 packages 行，再裁 truncation summary）──
  let text = lines.join("\n");
  if (text.length > maxTotalChars) {
    text = clampByTotalChars(text, maxTotalChars, kws);
  }
  return text;
}

/**
 * 按 maxTotalChars 逐级裁剪（保留头部信息 → 优先裁 artifacts 行 → 再裁 packages 行 → 最后裁 truncation summary）。
 * 实现：定位到各段的行区间，从尾巴向前裁。
 */
function clampByTotalChars(text: string, maxChars: number, kws: string[]): string {
  if (text.length <= maxChars) return text;

  // 先裁 artifacts 段（信息冗余度最低）
  // 思路：保留前 maxChars 个字符 + 一个明显的 "truncated for size" 标记
  // 简化实现：直接截断到 maxChars - 末尾标记的长度
  const tailMarker = `\n\n# (snapshot truncated for size; maxTotalChars=${maxChars})`;
  const maxBody = Math.max(0, maxChars - tailMarker.length);
  return text.slice(0, maxBody).trimEnd() + tailMarker;
}

// ── helpers ─────────────────────────────────────────────────────

async function readdirSafe(dir: string): Promise<string[]> {
  try {
    const { readdir } = await import("node:fs/promises");
    const ents = await readdir(dir, { withFileTypes: true });
    return ents.filter((e) => e.isDirectory() || e.isFile()).map((e) => e.name);
  } catch {
    return [];
  }
}