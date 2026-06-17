// use-action-handler.test.ts — 单元测试
//
// 覆盖纯函数 buildClarificationReply（v1.x Phase 3A 验收收口）；
// useActionHandler hook 本身依赖 React 运行时，不在单测范围。

import { describe, expect, it } from "vitest";

import { buildClarificationReply } from "./use-action-handler";
import type { ActionItem } from "../components";

function makeClarificationAction(overrides?: Partial<ActionItem>): ActionItem {
  return {
    id: "clarify-id-1",
    label: "Please select a project",
    actionType: "request_clarification",
    payload: { skillId: "skill-foo" },
    requiresConfirm: false,
    options: ["proj-a", "proj-b", "proj-abc"],
    ...overrides
  };
}

describe("buildClarificationReply", () => {
  it("将响应包装为 ```json action 块", () => {
    const action = makeClarificationAction();
    const result = buildClarificationReply(action, "proj-abc");
    expect(result.startsWith("```json")).toBe(true);
    expect(result.endsWith("```")).toBe(true);
  });

  it("JSON 块中包含 actionType=clarification_reply 与所选 value", () => {
    const action = makeClarificationAction();
    const result = buildClarificationReply(action, "proj-abc");
    const block = result.replace(/^```json\n?/, "").replace(/\n?```$/, "");
    const parsed = JSON.parse(block);
    expect(parsed.type).toBe("action");
    expect(parsed.data.actionType).toBe("clarification_reply");
    expect(parsed.data.payload.value).toBe("proj-abc");
    expect(parsed.data.payload.question).toBe("Please select a project");
  });

  it("保留原 action 的 options（转扁平字符串数组）", () => {
    const action = makeClarificationAction({ options: ["a", "b", "c"] });
    const result = buildClarificationReply(action, "b");
    const block = result.replace(/^```json\n?/, "").replace(/\n?```$/, "");
    const parsed = JSON.parse(block);
    expect(parsed.data.payload.options).toEqual(["a", "b", "c"]);
  });

  it("支持 {label, value} 类型选项 → 转为 value 列表", () => {
    const action = makeClarificationAction({
      options: [
        { label: "Project A", value: "proj-a" },
        { label: "Project B", value: "proj-b" }
      ]
    });
    const result = buildClarificationReply(action, "proj-b");
    const block = result.replace(/^```json\n?/, "").replace(/\n?```$/, "");
    const parsed = JSON.parse(block);
    expect(parsed.data.payload.options).toEqual(["proj-a", "proj-b"]);
  });

  it("继承原 action.payload 中的字段（如 skillId / projectId）", () => {
    const action = makeClarificationAction({
      payload: { projectId: "my-proj", skillId: "my-skill" }
    });
    const result = buildClarificationReply(action, "my-proj");
    const block = result.replace(/^```json\n?/, "").replace(/\n?```$/, "");
    const parsed = JSON.parse(block);
    expect(parsed.data.payload.projectId).toBe("my-proj");
    expect(parsed.data.payload.skillId).toBe("my-skill");
  });

  it("options 为空时不生成 options 字段", () => {
    const action = makeClarificationAction({ options: undefined });
    const result = buildClarificationReply(action, "yes");
    const block = result.replace(/^```json\n?/, "").replace(/\n?```$/, "");
    const parsed = JSON.parse(block);
    expect(parsed.data.payload.options).toBeUndefined();
  });

  it("payload 中未知字段透传到 reply（保留上下文，便于模型理解）", () => {
    const action = makeClarificationAction({
      payload: { skillId: "skill-foo", extra: "noise", hint: { nested: 1 } } as unknown as Record<string, unknown>
    });
    const result = buildClarificationReply(action, "proj-abc");
    const block = result.replace(/^```json\n?/, "").replace(/\n?```$/, "");
    const parsed = JSON.parse(block);
    // buildClarificationReply 使用 Object.assign(payload, action.payload)，
    // 因此 action.payload 中的未知字段应原样透传到 reply.payload。
    expect(parsed.data.payload.skillId).toBe("skill-foo");
    expect(parsed.data.payload.extra).toBe("noise");
    expect(parsed.data.payload.hint).toEqual({ nested: 1 });
    // 但 reply 顶层结构仍是 action + actionType=clarification_reply
    expect(parsed.type).toBe("action");
    expect(parsed.data.actionType).toBe("clarification_reply");
  });

  it("options 含重复 value 时仍按原顺序扁平化（不去重，由模型侧判断）", () => {
    const action = makeClarificationAction({ options: ["proj-a", "proj-a", "proj-b"] });
    const result = buildClarificationReply(action, "proj-b");
    const block = result.replace(/^```json\n?/, "").replace(/\n?```$/, "");
    const parsed = JSON.parse(block);
    // 当前实现不做去重 —— 反映"保持原顺序、不擅自修改用户输入"的最小语义。
    expect(parsed.data.payload.options).toEqual(["proj-a", "proj-a", "proj-b"]);
  });

  it("每次调用生成不同的 id（含随机后缀）", () => {
    const action = makeClarificationAction();
    const r1 = buildClarificationReply(action, "proj-a");
    const r2 = buildClarificationReply(action, "proj-b");
    const p1 = JSON.parse(r1.replace(/^```json\n?/, "").replace(/\n?```$/, ""));
    const p2 = JSON.parse(r2.replace(/^```json\n?/, "").replace(/\n?```$/, ""));
    expect(p1.data.id).not.toBe(p2.data.id);
  });
});
