import fs from "node:fs/promises";

import type { Storage } from "unstorage";
import { createStorage } from "unstorage";
import fsDriver from "unstorage/drivers/fs";

import { workspaceDbRootDir } from "./paths.js";

const storageCache = new Map<string, Storage<any>>();

export async function getWorkspaceStorage(params: { workspaceDir: string }): Promise<Storage<any>> {
  const base = workspaceDbRootDir({ workspaceDir: params.workspaceDir });
  let storage = storageCache.get(base);
  if (!storage) {
    await fs.mkdir(base, { recursive: true });
    storage = createStorage({ driver: fsDriver({ base }) });
    storageCache.set(base, storage);
  }
  return storage;
}

