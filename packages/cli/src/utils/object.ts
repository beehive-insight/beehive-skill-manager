import type { AnyRecord } from "../types.js";

export function isObject(value: unknown): value is AnyRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function mergeDeep<TBase extends AnyRecord, TOverride extends AnyRecord>(
  base: TBase,
  override: TOverride
): TBase & TOverride {
  const out: AnyRecord = { ...base };
  for (const [k, v] of Object.entries(override)) {
    if (v === undefined) continue;
    const cur = out[k];
    out[k] = isObject(cur) && isObject(v) ? mergeDeep(cur, v) : v;
  }
  return out as TBase & TOverride;
}

