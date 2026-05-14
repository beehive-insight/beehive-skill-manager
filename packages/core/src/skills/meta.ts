import fs from "node:fs/promises";
import path from "node:path";

import type { BeehiveSkillMeta } from "../types.js";
import { fileExists } from "../utils/fs.js";
import { SKILL_DECL_FILENAME, SKILL_META_FILENAME } from "./layout.js";

export async function readSkillMeta(p: string): Promise<BeehiveSkillMeta | undefined> {
  const dir = path.dirname(p);
  const base = path.basename(p);
  const metaPath = base === SKILL_META_FILENAME ? p : path.join(dir, SKILL_META_FILENAME);
  const legacyPath = base === SKILL_DECL_FILENAME ? p : path.join(dir, SKILL_DECL_FILENAME);

  if (await fileExists(metaPath)) {
    const raw = await fs.readFile(metaPath, "utf8");
    const json = JSON.parse(raw) as unknown;
    return parseBeehiveSkillMeta(json);
  }

  if (!(await fileExists(legacyPath))) return undefined;

  const raw = await fs.readFile(legacyPath, "utf8");
  const json = JSON.parse(raw) as unknown;
  try {
    const meta = parseBeehiveSkillMeta(json);
    await fs.writeFile(metaPath, `${JSON.stringify(meta, null, 2)}\n`, "utf8");
    await fs.rm(legacyPath, { force: true });
    return meta;
  } catch {
    if (base === SKILL_DECL_FILENAME) throw new Error("beehive-skill.json 不是有效的安装态文件");
    return undefined;
  }
}

export async function writeSkillMeta(p: string, meta: BeehiveSkillMeta): Promise<void> {
  const normalized = parseBeehiveSkillMeta(meta);
  const dir = path.dirname(p);
  const outPath = path.join(dir, SKILL_META_FILENAME);
  await fs.writeFile(outPath, `${JSON.stringify(normalized, null, 2)}\n`, "utf8");
}

export function parseBeehiveSkillMeta(input: unknown): BeehiveSkillMeta {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("beehive-skill.meta.json 非对象");
  const v = input as Record<string, unknown>;

  const requiredString = (key: "id" | "version" | "target" | "installedAt"): string => {
    const value = v[key];
    if (typeof value !== "string" || !value.trim()) throw new Error(`beehive-skill.meta.json 字段缺失或非法: ${String(key)}`);
    return value;
  };

  const source = ((): BeehiveSkillMeta["source"] => {
    const s = v["source"];
    if (s === "workspace" || s === "dir" || s === "unknown") return s;
    if (s === "registry") return "unknown";
    throw new Error("beehive-skill.meta.json 字段缺失或非法: source");
  })();

  const artifact = (() => {
    const a = v["artifact"];
    if (a === undefined) return undefined;
    if (!a || typeof a !== "object" || Array.isArray(a)) throw new Error("beehive-skill.meta.json 字段缺失或非法: artifact");
    const ao = a as Record<string, unknown>;
    const ap = ao["path"];
    const format = ao["format"];
    if (typeof ap !== "string" || !ap.trim()) throw new Error("beehive-skill.meta.json 字段缺失或非法: artifact.path");
    if (format !== "tgz" && format !== "tar") throw new Error("beehive-skill.meta.json 字段缺失或非法: artifact.format");
    return { path: ap, format: format as "tgz" | "tar" };
  })();

  const baseline = (() => {
    const b = v["baseline"];
    if (b === undefined) return undefined;
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new Error("beehive-skill.meta.json 字段缺失或非法: baseline");
    const bo = b as Record<string, unknown>;
    const files = bo["files"];
    if (!Array.isArray(files)) throw new Error("beehive-skill.meta.json 字段缺失或非法: baseline.files");
    const parsedFiles = files.map((f) => {
      if (!f || typeof f !== "object" || Array.isArray(f)) throw new Error("beehive-skill.meta.json 字段缺失或非法: baseline.files[]");
      const fo = f as Record<string, unknown>;
      const fp = fo["path"];
      const sha256 = fo["sha256"];
      const size = fo["size"];
      if (typeof fp !== "string" || !fp.trim()) throw new Error("beehive-skill.meta.json 字段缺失或非法: baseline.files[].path");
      if (typeof sha256 !== "string" || !sha256.trim()) throw new Error("beehive-skill.meta.json 字段缺失或非法: baseline.files[].sha256");
      if (typeof size !== "number" || !Number.isFinite(size) || size < 0) {
        throw new Error("beehive-skill.meta.json 字段缺失或非法: baseline.files[].size");
      }
      return { path: fp, sha256, size };
    });
    const contentHash = typeof bo["contentHash"] === "string" ? bo["contentHash"] : undefined;
    return { files: parsedFiles, contentHash };
  })();

  const packageName = typeof v["packageName"] === "string" ? v["packageName"] : undefined;

  const meta: BeehiveSkillMeta = {
    id: requiredString("id"),
    version: requiredString("version"),
    target: requiredString("target"),
    installedAt: requiredString("installedAt"),
    source,
    ...(artifact ? { artifact } : {}),
    ...(baseline ? { baseline } : {}),
    ...(packageName ? { packageName } : {})
  };

  return meta;
}
