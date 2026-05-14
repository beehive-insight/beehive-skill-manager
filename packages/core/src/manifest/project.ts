import fs from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";

import { findUp } from "../utils/find-up.js";

export type ProjectManifest = {
  skills?: Array<string | { id: string; version: string } | { spec: string }>;
};

export async function findProjectManifest(params: { cwd: string }): Promise<{ manifestPath: string; projectDir: string } | undefined> {
  const manifestPath = await findUp({
    startDir: params.cwd,
    filenames: ["beehive-manifest.yaml", "beehive-manifest.yml", "beehive-manifest.json"]
  });
  if (!manifestPath) return undefined;
  return { manifestPath, projectDir: path.dirname(manifestPath) };
}

export async function readProjectManifestSkills(params: { manifestPath: string }): Promise<string[]> {
  const raw = await fs.readFile(params.manifestPath, "utf8");
  const ext = path.extname(params.manifestPath).toLowerCase();
  const json = ext === ".json" ? (JSON.parse(raw) as unknown) : (YAML.parse(raw) as unknown);

  if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("beehive-manifest 非对象");
  const skills = (json as ProjectManifest).skills;
  if (!skills) return [];
  if (!Array.isArray(skills)) throw new Error("beehive-manifest.skills 非数组");

  const out: string[] = [];
  for (const item of skills) {
    if (typeof item === "string") {
      if (item.trim()) out.push(item.trim());
      continue;
    }
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("beehive-manifest.skills[] 非法");
    const obj = item as Record<string, unknown>;
    if (typeof obj["spec"] === "string" && obj["spec"].trim()) {
      out.push(obj["spec"].trim());
      continue;
    }
    const id = obj["id"];
    const version = obj["version"];
    if (typeof id !== "string" || !id.trim()) throw new Error("beehive-manifest.skills[].id 缺失或非法");
    if (typeof version !== "string" || !version.trim()) throw new Error("beehive-manifest.skills[].version 缺失或非法");
    out.push(`${id.trim()}@${version.trim()}`);
  }
  return out;
}

