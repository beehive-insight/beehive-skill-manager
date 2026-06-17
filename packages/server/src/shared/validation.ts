/**
 * shared/validation.ts — 校验工具（被 2+ 特性 import 时准入）。
 *
 * 来源：原 src/routes/_utils.ts 拆分。
 * 准入原因：workspace / projects 两个特性的 router 都需要 validate skillId / version。
 */
import { badRequest } from "./http.js";

/** 校验并返回合法 skillId（trim 后非空 + 合法字符） */
export function validateSkillId(skillId: string): string {
  const id = skillId.trim();
  if (!id) throw badRequest("skillId 缺失");
  if (!/^[a-z0-9][a-z0-9-_]*$/i.test(id)) throw badRequest(`skillId 非法: ${id}`);
  return id;
}

/** 校验并返回合法 version（trim 后非空 + 不含路径分隔 / 父级引用） */
export function validateVersion(version: string): string {
  const v = version.trim();
  if (!v) throw badRequest("version 缺失");
  if (/[\\/]/.test(v) || v.includes("..")) throw badRequest(`version 非法: ${v}`);
  return v;
}

/** RegExp 特殊字符转义 */
export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
