import fs from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";

import type { Config, InstalledSkill } from "../types.js";
import { getSkillsRootDir } from "../skills/layout.js";
import { scanInstalledSkills } from "../skills/scan.js";
import { fileExists } from "../utils/fs.js";

export type ProjectState = {
  skills: InstalledSkill["meta"][];
};

export function getProjectStateCandidates(params: { projectDir: string }): string[] {
  const base = path.join(params.projectDir, "beehive-manifest.state");
  return [`${base}.yaml`, `${base}.yml`, `${base}.json`];
}

export async function getProjectStatePath(params: { projectDir: string }): Promise<string> {
  for (const p of getProjectStateCandidates(params)) {
    if (await fileExists(p)) return p;
  }
  return getProjectStateCandidates(params)[2]!;
}

function parseStateContent(params: { raw: string; ext: string }): unknown {
  if (params.ext === ".json") return JSON.parse(params.raw) as unknown;
  return YAML.parse(params.raw) as unknown;
}

function stringifyStateContent(params: { obj: unknown; ext: string }): string {
  if (params.ext === ".json") return `${JSON.stringify(params.obj, null, 2)}\n`;
  return YAML.stringify(params.obj, { lineWidth: 0 });
}

async function writeFileAtomic(params: { filePath: string; content: string }): Promise<void> {
  const dir = path.dirname(params.filePath);
  const tmp = path.join(dir, `${path.basename(params.filePath)}.tmp.${Date.now()}`);
  await fs.writeFile(tmp, params.content, "utf8");
  await fs.rm(params.filePath, { force: true });
  await fs.rename(tmp, params.filePath);
}

export async function readProjectState(params: { projectDir: string }): Promise<ProjectState | undefined> {
  const p = await getProjectStatePath({ projectDir: params.projectDir });
  if (!(await fileExists(p))) return undefined;
  const raw = await fs.readFile(p, "utf8");
  if (!raw.trim()) return undefined;
  const ext = path.extname(p).toLowerCase();
  const json = parseStateContent({ raw, ext });
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("beehive-manifest.state 非对象");
  const skills = (json as { skills?: unknown }).skills;
  if (skills === undefined) return { skills: [] };
  if (!Array.isArray(skills)) throw new Error("beehive-manifest.state.skills 非数组");
  return { skills: skills as ProjectState["skills"] };
}

export async function writeProjectState(params: { projectDir: string; state: ProjectState }): Promise<{ path: string }> {
  const p = await getProjectStatePath({ projectDir: params.projectDir });
  const ext = path.extname(p).toLowerCase();
  await fs.mkdir(path.dirname(p), { recursive: true });
  await writeFileAtomic({ filePath: p, content: stringifyStateContent({ obj: params.state, ext }) });
  return { path: p };
}

export async function buildProjectStateFromInstalledSkills(params: {
  projectDir: string;
  target: string;
  config: Config;
}): Promise<{ state: ProjectState; errors: Array<{ skillDir: string; error: unknown }> }> {
  const skillsRootDir = getSkillsRootDir({ projectDir: params.projectDir, target: params.target, config: params.config });
  const scan = await scanInstalledSkills(skillsRootDir);
  const skills = [...scan.skills].sort((a, b) => a.meta.id.localeCompare(b.meta.id)).map((s) => s.meta);
  return { state: { skills }, errors: scan.errors };
}

export async function updateProjectStateFromDisk(params: {
  projectDir: string;
  target: string;
  config: Config;
}): Promise<{ path: string; errors: Array<{ skillDir: string; error: unknown }> }> {
  const { state, errors } = await buildProjectStateFromInstalledSkills(params);
  const res = await writeProjectState({ projectDir: params.projectDir, state });
  return { path: res.path, errors };
}

