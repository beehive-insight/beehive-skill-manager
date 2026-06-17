/**
 * vitest globalSetup — 在 vitest 启动所有 worker 之前运行一次。
 *
 * 作用：
 *   - 记录 `packages/server/public/conversations/` 下当前所有 .json 文件名，
 *     写入 `<os.tmpdir>/beehive-conversations-baseline-<pid>.json`。
 *   - globalTeardown 会在所有测试结束后重新扫描该目录，删掉"测试过程中
 *     新增"的 .json，保留 baseline 内的文件不动。
 *
 * 这样既不会误删用户在仓库里手动放进去的会话，也不会让测试临时文件留底。
 *
 * 注意：本文件不会 import 任何业务代码；只读 fs，确保自身轻量、稳定。
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CONVERSATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../public/conversations"
);

function baselinePath(): string {
  return path.join(os.tmpdir(), `beehive-conversations-baseline-${process.pid}.json`);
}

async function listJsonIds(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir).catch(() => [] as string[]);
  return entries.filter((e) => e.endsWith(".json")).sort();
}

export async function setup(): Promise<void> {
  const before = await listJsonIds(CONVERSATIONS_DIR);
  await fs.mkdir(path.dirname(baselinePath()), { recursive: true });
  await fs.writeFile(baselinePath(), JSON.stringify({ dir: CONVERSATIONS_DIR, before }), "utf-8");
}

export async function teardown(): Promise<void> {
  // vitest 4 的 globalTeardown 会在所有 worker 结束后串行跑；这里只做减集删除。
  const raw = await fs.readFile(baselinePath(), "utf-8").catch(() => null);
  if (!raw) return;
  const { dir, before } = JSON.parse(raw) as { dir: string; before: string[] };
  const baseline = new Set(before);
  const after = await listJsonIds(dir);
  const toRemove = after.filter((id) => !baseline.has(id));
  await Promise.all(
    toRemove.map((id) => fs.unlink(path.join(dir, id)).catch(() => undefined))
  );
  await fs.unlink(baselinePath()).catch(() => undefined);
}