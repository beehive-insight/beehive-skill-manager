import fs from "node:fs/promises";
import path from "node:path";

import type { AnyRecord, BeehiveSkillDecl, BeehiveSkillDeclFiles } from "../types.js";
import { fileExists } from "../utils/fs.js";
import { isObject } from "../utils/object.js";
import { SKILL_DECL_FILENAME } from "./layout.js";

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => stableValue(item));
  if (!isObject(value)) return value;

  const out: AnyRecord = {};
  for (const key of Object.keys(value).sort((a, b) => a.localeCompare(b))) {
    const next = value[key];
    if (next === undefined) continue;
    out[key] = stableValue(next);
  }
  return out;
}

export function parseBeehiveSkillDecl(
  input: unknown,
  params?: { declPath?: string; expectedId?: string }
): BeehiveSkillDecl {
  const declPath = params?.declPath ?? SKILL_DECL_FILENAME;
  if (!isObject(input)) throw new Error(`beehive-skill.json 非对象: ${declPath}`);

  const id = input["id"];
  const version = input["version"];
  if (typeof id !== "string" || !id.trim()) throw new Error(`beehive-skill.json 缺少 id: ${declPath}`);
  if (params?.expectedId && id.trim() !== params.expectedId) {
    throw new Error(`beehive-skill.json id 不匹配: ${id} != ${params.expectedId}`);
  }
  if (typeof version !== "string" || !version.trim()) throw new Error(`beehive-skill.json 缺少 version: ${declPath}`);

  const targets = (() => {
    const t = input["targets"];
    if (!Array.isArray(t)) return [];
    return t.filter((v): v is string => typeof v === "string" && v.trim().length > 0).map((v) => v.trim());
  })();

  const description = typeof input["description"] === "string" ? input["description"].trim() : undefined;
  const files = (() => {
    const f = input["files"];
    if (f === undefined) return undefined;
    if (!Array.isArray(f)) throw new Error(`beehive-skill.json 字段非法: files (${declPath})`);
    return f.filter((v): v is string => typeof v === "string" && v.trim().length > 0).map((v) => v.trim()) as BeehiveSkillDeclFiles;
  })();
  const updatedAt = typeof input["updatedAt"] === "string" && input["updatedAt"].trim() ? input["updatedAt"].trim() : undefined;
  const contentHash =
    typeof input["contentHash"] === "string" && input["contentHash"].trim() ? input["contentHash"].trim() : undefined;

  return {
    id: id.trim(),
    version: version.trim(),
    targets,
    ...(description ? { description } : {}),
    ...(files !== undefined ? { files } : {}),
    ...(updatedAt ? { updatedAt } : {}),
    ...(contentHash ? { contentHash } : {})
  };
}

export async function readSkillDeclJsonFromSkillDir(skillDir: string): Promise<AnyRecord> {
  const declPath = path.join(skillDir, SKILL_DECL_FILENAME);
  if (!(await fileExists(declPath))) throw new Error(`skill 缺少 beehive-skill.json: ${declPath}`);

  const raw = await fs.readFile(declPath, "utf8");
  const json = JSON.parse(raw) as unknown;
  if (!isObject(json)) throw new Error(`beehive-skill.json 非对象: ${declPath}`);
  return json;
}

export async function readSkillDeclFromSkillDir(skillDir: string, expectedId?: string): Promise<BeehiveSkillDecl> {
  const declPath = path.join(skillDir, SKILL_DECL_FILENAME);
  const json = await readSkillDeclJsonFromSkillDir(skillDir);
  return parseBeehiveSkillDecl(json, { declPath, expectedId });
}

export async function writeSkillDeclJsonToSkillDir(skillDir: string, json: AnyRecord): Promise<void> {
  const outPath = path.join(skillDir, SKILL_DECL_FILENAME);
  await fs.writeFile(outPath, `${JSON.stringify(stableValue(json), null, 2)}\n`, "utf8");
}

export function normalizeSkillDeclJsonForContentHash(input: unknown): string {
  if (!isObject(input)) throw new Error("beehive-skill.json 非对象");
  const json: AnyRecord = { ...input };
  delete json.updatedAt;
  delete json.contentHash;
  return JSON.stringify(stableValue(json));
}
