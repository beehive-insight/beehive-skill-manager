import { getSkillIdFromPackageName } from "./layout.js";

export type ParsedSkillSpec = {
  raw: string;
  name: string;
  skillId: string;
  version?: string;
  packageName?: string;
};

export function parseSkillSpec(input: string): ParsedSkillSpec {
  const raw = input.trim();
  if (!raw) throw new Error("skill spec 为空");

  const lastAt = raw.lastIndexOf("@");
  const hasVersion = lastAt > 0 && lastAt < raw.length - 1;
  const name = hasVersion ? raw.slice(0, lastAt) : raw;
  const version = hasVersion ? raw.slice(lastAt + 1).trim() : undefined;

  const skillId = getSkillIdFromPackageName(name);
  const packageName = name.startsWith("@") ? name : undefined;

  return { raw, name, skillId, version, packageName };
}

