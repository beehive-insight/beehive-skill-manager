/**
 * read-skill-doc-service.ts — Copilot 工具 read_skill_doc 的 service 实现。
 *
 * 职责：在 workspace 真源（packages/<id>/）下只读读取某个 skill 的任意文件。
 *
 * 安全：
 * 1) 路径越界防护：拒绝 ..、绝对路径、Windows 盘符
 * 2) 严格 limit clamp（0~200_000）
 * 3) 不回显 absDir；path 字段使用 POSIX-relative 形式（与 beehive-skill.json.files 同口径）
 */
import fs from "node:fs/promises";
import path from "node:path";

import { fileExists, getWorkspacePackageSkillDir } from "@beehive-insight/skills-core";
import type { ReadSkillDocError, ReadSkillDocInput, ReadSkillDocOutput } from "@beehive-insight/skills-contracts";

import { loadWorkspaceConfig } from "../../../shared/workspace.js";
import { validateSkillId } from "../../../shared/validation.js";

const MAX_LIMIT = 200_000;

/** 把任意用户输入的 file 路径规整为安全的 POSIX-relative 形式。失败返回错误原因。 */
function normalizeRelativeFile(input: string | undefined): { rel: string } | { reason: string } {
  const raw = (input ?? "").trim();
  // 缺省 = SKILL.md
  if (!raw) return { rel: "SKILL.md" };

  // 拒绝绝对路径（含 Windows 盘符）
  if (path.posix.isAbsolute(raw.replaceAll("\\", "/"))) {
    return { reason: "absolute path is not allowed" };
  }
  if (/^[a-zA-Z]:[\\/]/.test(raw)) {
    return { reason: "windows drive letter is not allowed" };
  }

  // 拒绝 .. 段（无论出现在哪里）
  const parts = raw.split(/[\\/]+/).filter((p) => p !== "" && p !== ".");
  for (const p of parts) {
    if (p === "..") return { reason: "parent reference '..' is not allowed" };
  }

  // 拒绝 null byte
  if (raw.includes("\0")) {
    return { reason: "null byte is not allowed" };
  }

  // 规范化：POSIX 分隔，去前导 ./
  const normalized = parts.join("/");
  if (!normalized) return { reason: "empty path after normalization" };
  return { rel: normalized };
}

function clampLimit(n: number | undefined): number {
  if (n === undefined || !Number.isFinite(n)) return MAX_LIMIT;
  if (n < 0) return 0;
  if (n > MAX_LIMIT) return MAX_LIMIT;
  return Math.floor(n);
}

/** 主入口：返回成功结果或错误（不抛异常） */
export async function readSkillDoc(
  input: ReadSkillDocInput
): Promise<{ ok: true; data: ReadSkillDocOutput } | { ok: false; error: ReadSkillDocError }> {
  const skillId = validateSkillId(input.skillId);
  const norm = normalizeRelativeFile(input.file);
  if ("reason" in norm) {
    return {
      ok: false,
      error: { kind: "invalid_path", skillId, file: input.file ?? "", reason: norm.reason }
    };
  }
  const relPath = norm.rel;
  const limit = clampLimit(input.limit);

  const { workspaceDir } = await loadWorkspaceConfig();
  const skillDir = getWorkspacePackageSkillDir({ workspaceDir, skillId });
  const absFile = path.join(skillDir, ...relPath.split("/"));
  if (!(await fileExists(absFile))) {
    return { ok: false, error: { kind: "not_found", skillId, file: relPath } };
  }
  const stat = await fs.stat(absFile);
  if (!stat.isFile()) {
    return { ok: false, error: { kind: "not_a_file", skillId, file: relPath } };
  }

  let content = "";
  let truncated: boolean | undefined;
  if (limit === 0) {
    // 只读元信息，不读内容
    content = "";
    truncated = undefined;
  } else if (stat.size <= limit) {
    content = await fs.readFile(absFile, "utf8");
    truncated = undefined;
  } else {
    const fh = await fs.open(absFile, "r");
    try {
      const buf = Buffer.allocUnsafe(limit);
      const { bytesRead } = await fh.read(buf, 0, limit, 0);
      content = buf.subarray(0, bytesRead).toString("utf8");
      truncated = true;
    } finally {
      await fh.close();
    }
  }

  return {
    ok: true,
    data: {
      skillId,
      path: relPath,
      content,
      truncated,
      totalSize: stat.size
    }
  };
}