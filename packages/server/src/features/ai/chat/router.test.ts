// chat/router.test.ts — 单元测试
//
// 当前覆盖纯函数 extractChatContext（v1.x Phase 4 验收收口）：
// - router 必须真实透传 `body.context` 给 startChat.request.context，
//   抽成纯函数便于单测，避免引入 supertest / streamText / AIConfig。
// - 与 chat/service.test.ts 的 buildContextHint 配套：
//   router 负责"安全提取"，service 负责"翻译成 system 提示"。

import { describe, expect, it } from "vitest";

import { extractChatContext } from "./router.js";

describe("extractChatContext", () => {
  it("body 不是 object → undefined（不向下传）", () => {
    expect(extractChatContext(undefined)).toBeUndefined();
    expect(extractChatContext(null)).toBeUndefined();
    expect(extractChatContext("string")).toBeUndefined();
    expect(extractChatContext(42)).toBeUndefined();
    expect(extractChatContext([])).toBeUndefined();
  });

  it("body.context 缺失 / 非对象 → undefined", () => {
    expect(extractChatContext({ message: "hi" })).toBeUndefined();
    expect(extractChatContext({ context: null })).toBeUndefined();
    expect(extractChatContext({ context: "oops" })).toBeUndefined();
    expect(extractChatContext({ context: [] })).toBeUndefined();
  });

  it("context 字段全空 / 空白 → undefined（不向下传）", () => {
    expect(extractChatContext({ context: {} })).toBeUndefined();
    expect(extractChatContext({ context: { projectId: "", skillId: "" } })).toBeUndefined();
    expect(extractChatContext({ context: { projectId: "   ", skillId: "\t\n" } })).toBeUndefined();
  });

  it("只填 projectId：只透传 projectId", () => {
    expect(extractChatContext({ context: { projectId: "proj-abc" } })).toEqual({ projectId: "proj-abc" });
  });

  it("只填 skillId：只透传 skillId", () => {
    expect(extractChatContext({ context: { skillId: "skill-foo" } })).toEqual({ skillId: "skill-foo" });
  });

  it("两者都填：都透传（不丢字段）", () => {
    expect(
      extractChatContext({ context: { projectId: "proj-abc", skillId: "skill-foo" } })
    ).toEqual({ projectId: "proj-abc", skillId: "skill-foo" });
  });

  it("自动 trim 两端空白", () => {
    expect(
      extractChatContext({ context: { projectId: "  proj-abc  ", skillId: "\tskill-foo\n" } })
    ).toEqual({ projectId: "proj-abc", skillId: "skill-foo" });
  });

  it("非字符串字段被忽略（防止运行时报错）", () => {
    expect(
      extractChatContext({ context: { projectId: 123, skillId: true } })
    ).toBeUndefined();
    expect(
      extractChatContext({ context: { projectId: null, skillId: { nested: 1 } } })
    ).toBeUndefined();
  });

  it("多余字段被忽略（不向下传未知字段，避免污染 server 端 ChatRequest.context）", () => {
    const out = extractChatContext({
      context: { projectId: "proj-abc", skillId: "skill-foo", evil: "<script>" } as Record<string, unknown>
    });
    expect(out).toEqual({ projectId: "proj-abc", skillId: "skill-foo" });
    expect(out).not.toHaveProperty("evil");
  });

  it("不动 message / 其它顶层字段（只关心 context）", () => {
    expect(
      extractChatContext({ message: "hi", conversationId: "conv-1", extra: 1, context: { projectId: "p" } })
    ).toEqual({ projectId: "p" });
  });
});