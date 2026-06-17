/**
 * workspace-content-service.ts — workspace 内容层（decl 读写 + 内容哈希）。
 *
 * 拆分自原 src/routes/workspace.ts。
 * 关注点：beehive-skill.json（decl 文件）的读取、写入、版本化、内容哈希计算。
 * 被 workspace-scan-service / workspace-pack-service 共同使用。
 */
import {
  computeSkillContentHashFromSkillDir,
  readDirSkillDecl,
  readSkillDeclJsonFromSkillDir,
  writeSkillDeclJsonToSkillDir
} from "@beehive-insight/skills-core";
import type { BeehiveSkillDecl } from "@beehive-insight/skills-core";

/** 读取 workspace 里某个 skill 的 decl（packages/&lt;id&gt;/beehive-skill.json） */
export async function readDecl(params: { packagesDir: string; skillId: string }): Promise<BeehiveSkillDecl> {
  return readDirSkillDecl({ rootDir: params.packagesDir, skillId: params.skillId });
}

/** 读取某个 skill 目录下的 decl.json 原始对象（用于 contentHash 更新等）。
 *  返回 `Record<string, unknown>` 因为 core 的 `readSkillDeclJsonFromSkillDir`
 *  只保证 JSON 合法，不保证符合 `BeehiveSkillDecl` schema。 */
export async function readDeclJson(skillDir: string): Promise<Record<string, unknown>> {
  return readSkillDeclJsonFromSkillDir(skillDir);
}

/** 写入 decl.json（不做 hash 计算，调用方按需自己 compute 后再写） */
export async function writeDeclJson(skillDir: string, declJson: Record<string, unknown>): Promise<void> {
  await writeSkillDeclJsonToSkillDir(skillDir, declJson);
}

/** 计算内容哈希（所有 managed files 的 sha256 组合） */
export async function computeContentHash(skillDir: string): Promise<string> {
  return computeSkillContentHashFromSkillDir({ skillDir });
}
