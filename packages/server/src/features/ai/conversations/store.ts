/**
 * conversations/store.ts — conversations 持久化（unstorage 内存 driver）。
 *
 * 来源：原 src/ai/conversations-route.ts。
 *
 * 路径策略（2026-06 重构）：
 * - 数据存在 `<packages/server>/public/conversations/<id>.json`
 * - server 全局共享，不按 workspace 分桶
 * - 用 import.meta.url 解析路径，src 和 dist 编译后路径一致
 *   （src/features/ai/conversations/store.ts 距 packages/server 4 层，dist/ 同理）
 *
 * 进程内 cache（Map）加速 list / get。
 */
import fs from "node:fs/promises";
import { createStorage } from "unstorage";
import memoryDriver from "unstorage/drivers/memory";
import { fileURLToPath } from "node:url";
import path from "node:path";

export interface ConversationMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ConversationMessage[];
}

/** 解析 conversations 存储根目录。固定 `<packages/server>/public/conversations`。 */
function conversationsDir(): string {
  // 距 packages/server 四层（conversations/ → ai/ → features/ → src/ → packages/server/）
  // dist 编译后也是四层，路径一致
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../public/conversations");
}

let cached: { storage: ReturnType<typeof createStorage>; dir: string } | undefined;

async function getStorage(): Promise<{ storage: ReturnType<typeof createStorage>; dir: string }> {
  if (cached) return cached;
  const dir = conversationsDir();
  await fs.mkdir(dir, { recursive: true });
  const storage = createStorage({
    driver: memoryDriver()
    // disableAutoEnable: true
  });
  // 启动时从 fs 同步全部 conversations 到内存（体量小、读多写少）
  const entries = await fs.readdir(dir).catch(() => [] as string[]);
  for (const e of entries) {
    if (!e.endsWith(".json")) continue;
    try {
      const raw = await fs.readFile(path.join(dir, e), "utf-8");
      storage.setItemRaw(e.replace(/\.json$/, ""), raw);
    } catch {
      // ignore
    }
  }
  cached = { storage, dir };
  return cached;
}

async function persist(id: string): Promise<void> {
  const { storage, dir } = await getStorage();
  const raw = await storage.getItemRaw(id);
  if (raw == null) {
    await fs.unlink(path.join(dir, `${id}.json`)).catch(() => {});
    return;
  }
  await fs.writeFile(path.join(dir, `${id}.json`), String(raw), "utf-8");
}

function nowIso(): string {
  return new Date().toISOString();
}

/** 列 conversations（按 updatedAt 倒序） */
export async function listConversations(): Promise<Array<Omit<Conversation, "messages">>> {
  const { storage } = await getStorage();
  const keys = await storage.getKeys();
  const out: Array<Omit<Conversation, "messages">> = [];
  for (const k of keys) {
    const raw = await storage.getItemRaw(k);
    if (raw == null) continue;
    try {
      const c = JSON.parse(String(raw)) as Conversation;
      out.push({ id: c.id, title: c.title, createdAt: c.createdAt, updatedAt: c.updatedAt });
    } catch {
      // skip malformed
    }
  }
  out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return out;
}

/** 读单个 conversation */
export async function getConversation(id: string): Promise<Conversation | undefined> {
  const { storage } = await getStorage();
  const raw = await storage.getItemRaw(id);
  if (raw == null) return undefined;
  try {
    return JSON.parse(String(raw)) as Conversation;
  } catch {
    return undefined;
  }
}

/** 创建 conversation */
export async function createConversation(opts: { id?: string; title?: string }): Promise<Conversation> {
  const id = (opts.id ?? crypto.randomUUID()).trim();
  if (!id) throw new Error("id 缺失");
  const now = nowIso();
  const conv: Conversation = {
    id,
    title: opts.title ?? "新会话",
    createdAt: now,
    updatedAt: now,
    messages: []
  };
  const { storage } = await getStorage();
  await storage.setItemRaw(id, JSON.stringify(conv, null, 2));
  await persist(id);
  return conv;
}

/** 重命名 conversation */
export async function renameConversation(id: string, title: string): Promise<Conversation | undefined> {
  const c = await getConversation(id);
  if (!c) return undefined;
  c.title = title;
  c.updatedAt = nowIso();
  const { storage } = await getStorage();
  await storage.setItemRaw(id, JSON.stringify(c, null, 2));
  await persist(id);
  return c;
}

/** 删除 conversation */
export async function deleteConversation(id: string): Promise<void> {
  const { storage, dir } = await getStorage();
  await storage.removeItem(id);
  await fs.unlink(path.join(dir, `${id}.json`)).catch(() => {});
}

/** 读 messages */
export async function readMessages(id: string): Promise<ConversationMessage[]> {
  const c = await getConversation(id);
  return c?.messages ?? [];
}

/** 写 messages（替换整个 messages 数组） */
export async function writeMessages(id: string, messages: ConversationMessage[]): Promise<void> {
  const c = await getConversation(id);
  if (!c) throw new Error(`conversation ${id} 不存在`);
  c.messages = messages;
  c.updatedAt = nowIso();
  const { storage } = await getStorage();
  await storage.setItemRaw(id, JSON.stringify(c, null, 2));
  await persist(id);
}

/** 测试 helper：清空 cache（不影响磁盘文件） */
export function resetConversationsCacheForTests(): void {
  cached = undefined;
}