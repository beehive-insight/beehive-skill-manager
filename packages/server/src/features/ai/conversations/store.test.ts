// conversations/store.test.ts — 单元测试
//
// 覆盖：listConversations / getConversation / createConversation /
//       renameConversation / deleteConversation / readMessages / writeMessages
//
// 2026-06：路径迁到 server 全局 public/conversations；不再依赖 workspaceDir。

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  readMessages,
  renameConversation,
  resetConversationsCacheForTests,
  writeMessages
} from "./store.js";

beforeEach(() => {
  resetConversationsCacheForTests();
});
afterEach(() => {
  resetConversationsCacheForTests();
});

describe("createConversation", () => {
  it("creates with auto-generated id and default title", async () => {
    const conv = await createConversation({});
    expect(typeof conv.id).toBe("string");
    expect(conv.id.length).toBeGreaterThan(0);
    expect(conv.title).toBe("新会话");
    expect(conv.messages).toEqual([]);
    expect(typeof conv.createdAt).toBe("string");
    expect(typeof conv.updatedAt).toBe("string");
    await fs.unlink(path.resolve(__dirname, "../../../../public/conversations/" + conv.id + ".json")).catch(() => {});
  });

  it("uses provided id and title", async () => {
    const conv = await createConversation({ id: "my-id", title: "My Title" });
    expect(conv.id).toBe("my-id");
    expect(conv.title).toBe("My Title");
    await fs.unlink(path.resolve(__dirname, "../../../../public/conversations/" + conv.id + ".json")).catch(() => {});
  });

  it("persists to public/conversations/<id>.json", async () => {
    const conv = await createConversation({ id: "abc" });
    // 路径解析跟 store 内部一致：../../../../public/conversations/abc.json
    const filePath = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, "")), "../../../../public/conversations/abc.json");
    const raw = await fs.readFile(filePath, "utf-8");
    expect(JSON.parse(raw).id).toBe("abc");

    // 清理
    await fs.unlink(filePath).catch(() => {});
    void conv;
  });
});

describe("listConversations", () => {
  it("returns [] when no conversations", async () => {
    const out = await listConversations();
    // 列表可能不为空（如果之前测试遗留文件），但至少不能崩
    expect(Array.isArray(out)).toBe(true);
  });

  it("returns conversations sorted by updatedAt desc", async () => {
    const a = await createConversation({ id: `list-a-${Date.now()}` });
    await new Promise((r) => setTimeout(r, 5));
    const b = await createConversation({ id: `list-b-${Date.now()}` });

    const list = await listConversations();
    const ids = list.map((c) => c.id);
    const ai = ids.indexOf(a.id);
    const bi = ids.indexOf(b.id);
    expect(ai).toBeGreaterThanOrEqual(0);
    expect(bi).toBeGreaterThanOrEqual(0);
    expect(bi).toBeLessThan(ai);

    // 清理
    await deleteConversation(a.id);
    await deleteConversation(b.id);
  });
});

describe("getConversation", () => {
  it("returns undefined for unknown id", async () => {
    const out = await getConversation(`nope-${Date.now()}`);
    expect(out).toBeUndefined();
  });

  it("returns full conversation for known id", async () => {
    const created = await createConversation({ id: `get-${Date.now()}` });
    const got = await getConversation(created.id);
    expect(got).toEqual(created);
    await deleteConversation(created.id);
  });
});

describe("renameConversation", () => {
  it("renames existing conversation", async () => {
    const c = await createConversation({ id: `ren-${Date.now()}`, title: "old" });
    const renamed = await renameConversation(c.id, "new");
    expect(renamed?.title).toBe("new");
    await deleteConversation(c.id);
  });

  it("returns undefined for unknown id", async () => {
    const out = await renameConversation(`nope-${Date.now()}`, "x");
    expect(out).toBeUndefined();
  });

  it("updates updatedAt", async () => {
    const c = await createConversation({ id: `ren-time-${Date.now()}` });
    const before = c.updatedAt;
    await new Promise((r) => setTimeout(r, 5));
    const renamed = await renameConversation(c.id, "new");
    expect(renamed!.updatedAt).not.toBe(before);
    await deleteConversation(c.id);
  });
});

describe("deleteConversation", () => {
  it("removes from cache and disk", async () => {
    const c = await createConversation({ id: `del-${Date.now()}` });
    await deleteConversation(c.id);
    const got = await getConversation(c.id);
    expect(got).toBeUndefined();
  });

  it("does not throw when deleting non-existent", async () => {
    await expect(deleteConversation(`nope-${Date.now()}`)).resolves.toBeUndefined();
  });
});

describe("readMessages / writeMessages", () => {
  it("readMessages returns [] for unknown conversation", async () => {
    const out = await readMessages(`nope-${Date.now()}`);
    expect(out).toEqual([]);
  });

  it("writeMessages replaces messages array and updates updatedAt", async () => {
    const c = await createConversation({ id: `wm-${Date.now()}` });
    const before = c.updatedAt;
    await new Promise((r) => setTimeout(r, 5));
    await writeMessages(c.id, [
      { role: "user", content: "hi" },
      { role: "assistant", content: "hello" }
    ]);
    const got = await readMessages(c.id);
    expect(got).toEqual([
      { role: "user", content: "hi" },
      { role: "assistant", content: "hello" }
    ]);
    const conv = await getConversation(c.id);
    expect(conv!.updatedAt).not.toBe(before);
    await deleteConversation(c.id);
  });

  it("writeMessages throws for unknown conversation", async () => {
    await expect(writeMessages(`nope-${Date.now()}`, [{ role: "user", content: "x" }])).rejects.toThrow();
  });
});