// chat/service.test.ts — 单元测试
//
// 当前只覆盖纯函数 extractKeywordsFromMessage（v1.x L4 雏形：
// chat/service 主链路把 keywords 透传至 snapshot render 层）。
// streamText 主链路需要 AI provider / 真实 LLM 调用，不在单测范围。

import { describe, expect, it } from "vitest";

import { buildContextHint, buildTopologySegment, extractKeywordsFromMessage } from "./service.js";

describe("extractKeywordsFromMessage", () => {
  it("returns [] for empty / undefined input", () => {
    expect(extractKeywordsFromMessage(undefined)).toEqual([]);
    expect(extractKeywordsFromMessage("")).toEqual([]);
  });

  it("lowercases + dedupes tokens, keeping first-seen order", () => {
    const out = extractKeywordsFromMessage("Hello hello WORLD world Beta");
    expect(out).toEqual(["hello", "world", "beta"]);
  });

  it("splits on non-alphanumeric chars and drops noise", () => {
    const out = extractKeywordsFromMessage("fix: skill-foo, skill_bar; drift=true");
    // 标点 / 空白切分；token 长度 ≥ 2 才保留；下划线视为合法字符
    expect(out).toEqual(["fix", "skill", "foo", "skill_bar", "drift", "true"]);
  });

  it("drops single-character tokens", () => {
    const out = extractKeywordsFromMessage("a I am here");
    // 仅保留长度 ≥ 2 的 token
    expect(out).toEqual(["am", "here"]);
  });

  it("caps result at 8 tokens", () => {
    const out = extractKeywordsFromMessage("t1 t2 t3 t4 t5 t6 t7 t8 t9 t10");
    expect(out).toHaveLength(8);
    expect(out).toEqual(["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8"]);
  });

  it("drops tokens longer than 50 chars (matches renderWorkspaceSnapshot limit)", () => {
    const longToken = "x".repeat(60);
    const out = extractKeywordsFromMessage(`normal ${longToken} tail`);
    expect(out).toEqual(["normal", "tail"]);
  });

  it("treats non-[a-z0-9_] chars (incl. CJK / punctuation) as delimiters", () => {
    const out = extractKeywordsFromMessage("为什么 skill-foo 还是 drift=true？");
    // CJK / 标点 全部被当作分隔符消费掉；保留 [a-z0-9_] 段的 token。
    // 这是当前实现的口径（不做中文分词）；文档化行为，避免后续误以为支持中文。
    expect(out).toEqual(["skill", "foo", "drift", "true"]);
  });
});

describe("buildTopologySegment (agent-copilot-plan §Phase 4 #7 方案 A)", () => {
  it("返回非空字符串", () => {
    const seg = buildTopologySegment();
    expect(seg.length).toBeGreaterThan(0);
  });

  it("显式定义 Workspace（中心仓库 / packages/ + storage/）", () => {
    const seg = buildTopologySegment();
    expect(seg).toContain("## Topology (Workspace vs Project)");
    expect(seg).toMatch(/Workspace\s*=/);
    expect(seg).toContain("`workspace.dir`");
    expect(seg).toContain("`packages/<id>/`");
    expect(seg).toContain("`storage/<id>/<id>@v.tgz`");
  });

  it("显式定义 Project（下游消费者 / .trae/skills/ + beehive-manifest）", () => {
    const seg = buildTopologySegment();
    expect(seg).toMatch(/Project\s*=/);
    expect(seg).toContain("`.trae/skills/<id>/`");
    expect(seg).toContain("`beehive-manifest.(yaml|yml|json)`");
  });

  it("数据流：workspace → project 与 project → workspace 都标注", () => {
    const seg = buildTopologySegment();
    expect(seg).toContain("workspace → project");
    expect(seg).toContain("project → workspace");
    expect(seg).toContain("install / upgrade");
    expect(seg).toContain("push");
  });

  it("显式禁止错误类比（workspace 不是 project 的父级 / project 也不是子模块）", () => {
    const seg = buildTopologySegment();
    expect(seg).toContain("严禁错误类比");
    expect(seg).toContain("workspace 不是 project 的父级");
    expect(seg).toContain("project 也不是 workspace 的子模块");
  });

  it("工具与读侧映射：workspace 侧工具 / project 侧工具分清", () => {
    const seg = buildTopologySegment();
    expect(seg).toContain("`read_skill_doc`");
    expect(seg).toContain("`list_workspace_skills`");
    expect(seg).toContain('`search_skills(scope="projects")`');
  });

  it("纯函数：相同输入产生相同输出（无随机 / 无时间）", () => {
    const a = buildTopologySegment();
    const b = buildTopologySegment();
    expect(a).toBe(b);
  });
});

describe("buildContextHint (v1.x Phase 4 上下文注入)", () => {
  it("undefined / null context → 空字符串（不附加）", () => {
    expect(buildContextHint(undefined)).toBe("");
    // @ts-expect-error 测试运行时 null 输入
    expect(buildContextHint(null)).toBe("");
  });

  it("空对象 / 所有字段为空字符串 → 空字符串（不附加）", () => {
    expect(buildContextHint({})).toBe("");
    expect(buildContextHint({ projectId: "", skillId: "" })).toBe("");
    expect(buildContextHint({ projectId: "   ", skillId: "  " })).toBe("");
  });

  it("只填 projectId：hint 实体引用部分只包含 projectId（不出现 skillId=\"…\" 字段）", () => {
    const hint = buildContextHint({ projectId: "proj-abc" });
    expect(hint).toContain('projectId="proj-abc"');
    // 实体引用行：只应有 projectId 一项；不出现 `skillId="…"` 这种"携带了 skillId 字段"的形式
    expect(hint).not.toContain('skillId="');
    // 但工具指令里出现 `read_skill_doc(skillId=...)` 占位符是允许的
    expect(hint).toMatch(/^<context source="client-context">/);
    expect(hint).toMatch(/<\/context>$/);
  });

  it("只填 skillId：hint 实体引用部分只包含 skillId（不出现 projectId=\"…\" 字段）", () => {
    const hint = buildContextHint({ skillId: "skill-foo" });
    expect(hint).toContain('skillId="skill-foo"');
    expect(hint).not.toContain('projectId="');
  });

  it("两者都填：两行（projectId 在前 / skillId 在后）", () => {
    const hint = buildContextHint({ projectId: "proj-abc", skillId: "skill-foo" });
    expect(hint).toContain('projectId="proj-abc"');
    expect(hint).toContain('skillId="skill-foo"');
    const projectIdx = hint.indexOf("projectId");
    const skillIdx = hint.indexOf("skillId");
    expect(projectIdx).toBeLessThan(skillIdx);
  });

  it("自动 trim 两端空白", () => {
    const hint = buildContextHint({ projectId: "  proj-abc  ", skillId: "\tskill-foo\n" });
    expect(hint).toContain('projectId="proj-abc"');
    expect(hint).toContain('skillId="skill-foo"');
  });

  it("非字符串字段被忽略（防止运行时报错）", () => {
    const hint = buildContextHint({ projectId: 123 as unknown as string });
    expect(hint).toBe("");
  });

  it("projectId 时工具指令用 search_skills + read_skill_doc（不再用不接 projectId 的 listInstalledSkills）", () => {
    const hint = buildContextHint({ projectId: "proj-abc" });
    expect(hint).toContain("你必须主动调以下工具");
    // 关键修复：之前提示"调 listInstalledSkills 列举 project=... 下的 skill"，
    // 但 listInstalledSkills 的 inputSchema 是空 `{}`，不接受 projectId，模型照调必失败。
    expect(hint).not.toContain("listInstalledSkills");
    // 新口径：search_skills 列举 + read_skill_doc 读内容
    expect(hint).toContain('search_skills(scope="projects"');
    expect(hint).toContain('query="proj-abc"');
    expect(hint).toContain("read_skill_doc(skillId=");
    expect(hint).toContain("不要仅凭 <context>");
  });

  it("skillId 时只包含 read_skill_doc 指令", () => {
    const hint = buildContextHint({ skillId: "skill-foo" });
    expect(hint).toContain("你必须主动调以下工具");
    expect(hint).toContain('read_skill_doc(skillId="skill-foo"');
    expect(hint).not.toContain("listInstalledSkills");
    expect(hint).not.toContain("search_skills");
  });

  it("两者都填时 search_skills + read_skill_doc 都有", () => {
    const hint = buildContextHint({ projectId: "proj-abc", skillId: "skill-foo" });
    expect(hint).toContain('search_skills(scope="projects"');
    expect(hint).toContain('read_skill_doc(skillId="skill-foo"');
    expect(hint).not.toContain("listInstalledSkills");
    expect(hint).toContain("不要让用户重复说明");
  });

  it("source 命名：client-context（不再误指 URL 参数）", () => {
    const hint = buildContextHint({ projectId: "proj-abc" });
    expect(hint).toContain('source="client-context"');
    expect(hint).not.toContain("client-url-params");
  });
});