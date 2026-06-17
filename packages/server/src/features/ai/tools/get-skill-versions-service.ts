/**
 * get-skill-versions-service.ts — Copilot 工具 get_skill_versions 的 service 实现。
 *
 * 职责：列出 `<workspace>/storage/<skillId>/<skillId>@<version>.tgz` 下的所有版本。
 *
 * 输出口径：version + sha256 + size + modifiedAt（不回 absDir）。
 * 排序：version 倒序（用 semver 友好比较：split('.') 逐段比）。
 */
import fs from "node:fs/promises";
import path from "node:path";

import { fileExists, getWorkspaceStorageSkillDir, sha256File } from "@beehive-insight/skills-core";
import type {
  GetSkillVersionsInput,
  GetSkillVersionsOutput,
  SkillVersionEntry
} from "@beehive-insight/skills-contracts";

import { loadWorkspaceConfig } from "../../../shared/workspace.js";
import { escapeRegExp, validateSkillId } from "../../../shared/validation.js";

const DEFAULT_MAX = 50;
const HARD_MAX = 500;

/** semver 友好比较：按 '.' 拆，逐段用 Number 比较（失败回退字符串比较） */
function compareVersionDesc(a: string, b: string): number {
  const ap = a.split(".");
  const bp = b.split(".");
  const len = Math.max(ap.length, bp.length);
  for (let i = 0; i < len; i++) {
    const av = ap[i] ?? "0";
    const bv = bp[i] ?? "0";
    const an = Number(av);
    const bn = Number(bv);
    if (Number.isFinite(an) && Number.isFinite(bn)) {
      if (an !== bn) return bn - an;
    } else {
      if (av !== bv) return bv.localeCompare(av);
    }
  }
  return 0;
}

function clampMax(n: number | undefined): number {
  if (n === undefined || !Number.isFinite(n)) return DEFAULT_MAX;
  if (n < 1) return 1;
  if (n > HARD_MAX) return HARD_MAX;
  return Math.floor(n);
}

export async function getSkillVersions(
  input: GetSkillVersionsInput
): Promise<GetSkillVersionsOutput> {
  const skillId = validateSkillId(input.skillId);
  const max = clampMax(input.maxVersions);

  const { workspaceDir } = await loadWorkspaceConfig();
  const storageSkillDir = getWorkspaceStorageSkillDir({ workspaceDir, skillId });
  if (!(await fileExists(storageSkillDir))) {
    return { skillId, versions: [], total: 0 };
  }

  const re = new RegExp(`^${escapeRegExp(skillId)}@(.+)\\.tgz$`);
  const files = await fs.readdir(storageSkillDir, { withFileTypes: true });
  const matched: string[] = [];
  for (const f of files) {
    if (!f.isFile()) continue;
    const m = re.exec(f.name);
    if (m && m[1]) matched.push(m[1]);
  }

  matched.sort(compareVersionDesc);
  const total = matched.length;
  const top = matched.slice(0, max);

  const versions: SkillVersionEntry[] = [];
  for (const version of top) {
    const artifactPath = path.join(storageSkillDir, `${skillId}@${version}.tgz`);
    try {
      const hash = await sha256File(artifactPath);
      const stat = await fs.stat(artifactPath);
      versions.push({
        version,
        sha256: hash.sha256,
        size: hash.size,
        modifiedAt: stat.mtime.toISOString()
      });
    } catch {
      // 单个 artifact 解析失败：跳过（不破坏整体）
    }
  }

  return { skillId, versions, total };
}