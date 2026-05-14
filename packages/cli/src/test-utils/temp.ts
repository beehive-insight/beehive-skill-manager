import { createTempDir, removeTempDir } from "@beehive-insight/skills-core";

export { createTempDir, removeTempDir };

export async function withTempDir<T>(fn: (dir: string) => Promise<T> | T): Promise<T> {
  const dir = await createTempDir();
  try {
    return await fn(dir);
  } finally {
    await removeTempDir(dir);
  }
}
