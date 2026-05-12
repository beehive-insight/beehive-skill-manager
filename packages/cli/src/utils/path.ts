import process from "node:process";

export function normalizeWindowsPath(p: string): string {
  if (process.platform !== "win32") return p;
  return p.replaceAll("/", "\\");
}

