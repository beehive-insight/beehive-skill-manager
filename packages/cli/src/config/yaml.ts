import fs from "node:fs/promises";
import YAML from "yaml";

import { fileExists } from "../utils/fs.js";

export async function readYamlFile<T = unknown>(p: string): Promise<T | undefined> {
  if (!(await fileExists(p))) return undefined;
  const raw = await fs.readFile(p, "utf8");
  if (!raw.trim()) return undefined;
  return YAML.parse(raw) as T;
}

export async function writeYamlFile(p: string, data: unknown): Promise<void> {
  await fs.writeFile(p, YAML.stringify(data, { lineWidth: 0 }), "utf8");
}

