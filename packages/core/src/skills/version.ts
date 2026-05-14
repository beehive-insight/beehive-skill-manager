export function normalizeRequestedVersion(input: string): string {
  const v = input.trim();
  if (!v) throw new Error("version 为空");
  return v;
}
