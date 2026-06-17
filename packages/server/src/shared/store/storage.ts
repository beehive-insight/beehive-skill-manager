/**
 * shared/store/storage.ts — unstorage 封装 + cache。
 *
 * 来源：原 src/store/storage.ts。
 *
 * 注意：unstorage 实例本身对 workspaceDir 做 cache（同一进程内多次调用 getWorkspaceStorage 返回同一对象），
 * 写入后立即可读；测试场景可用 resetStorageCacheForTests 清掉。
 */
import fs from "node:fs/promises";

import type { Storage } from "unstorage";
import { createStorage } from "unstorage";
import fsDriver from "unstorage/drivers/fs";

import { workspaceDbRootDir } from "./paths.js";

const storageCache = new Map<string, Storage>();

/** 获取（或懒创建）workspace 对应的 unstorage 实例 */
export async function getWorkspaceStorage(params: { workspaceDir: string }): Promise<Storage> {
  const base = workspaceDbRootDir({ workspaceDir: params.workspaceDir });
  let storage = storageCache.get(base);
  if (!storage) {
    await fs.mkdir(base, { recursive: true });
    storage = createStorage({ driver: fsDriver({ base }) });
    storageCache.set(base, storage);
  }
  return storage;
}

/** 测试 helper：清空 cache（让下一次 getWorkspaceStorage 重新创建） */
export function resetStorageCacheForTests(): void {
  storageCache.clear();
}
