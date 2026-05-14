import path from "node:path";

import { fileExists } from "./fs.js";

export async function findUp(params: { startDir: string; filenames: string[] }): Promise<string | undefined> {
  let current = path.resolve(params.startDir);
  while (true) {
    for (const name of params.filenames) {
      const candidate = path.join(current, name);
      if (await fileExists(candidate)) return candidate;
    }
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

