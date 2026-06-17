// chat/stream-timeout.test.ts — 单测覆盖"分段超时"迭代器。
//
// 背景：旧版 chat/service 用单一 15s 超时对每个 chunk race，导致需要先调用
// listInstalledSkills / read_skill_doc 的提问在模型思考 + 工具执行阶段被误杀。
// 新版拆成 STREAM_FIRST_CHUNK_TIMEOUT_MS / STREAM_IDLE_CHUNK_TIMEOUT_MS，
// 并通过 iterateStreamChunksWithTimeout 把超时控制抽成可测的纯函数。
//
// 测试策略：通过 fake sleep 完全消除 wall-clock 依赖，单测在 ms 级完成。

import { describe, expect, it } from "vitest";

import {
  iterateStreamChunksWithTimeout,
  STREAM_FIRST_CHUNK_TIMEOUT_MS,
  STREAM_IDLE_CHUNK_TIMEOUT_MS,
  StreamChunkTimeoutError
} from "./stream-timeout.js";

/** 立即 resolve 的 fake sleep（默认实现）：通过"等到本轮 microtask 再 resolve"模拟超时触发 */
function instantSleep(): { fn: (ms: number) => Promise<void>; calls: number[] } {
  const calls: number[] = [];
  const fn = (_ms: number) => {
    calls.push(_ms);
    return Promise.resolve();
  };
  return { fn, calls };
}

/** 一个不可终止的 AsyncIterable<string>（永不产出）—— 用于触发超时 */
async function* neverYield(): AsyncGenerator<string, void, void> {
  await new Promise<never>(() => {});
}

/** 收集 generator 所有 yield；遇到 throw 时把 error 一起返回 */
async function collect<T>(gen: AsyncGenerator<T, void, void>): Promise<{ values: T[]; error: unknown }> {
  const values: T[] = [];
  let error: unknown;
  try {
    for await (const v of gen) values.push(v);
  } catch (err) {
    error = err;
  }
  return { values, error };
}

describe("iterateStreamChunksWithTimeout — 正常流", () => {
  it("source 全量 yield 时，generator 把所有 chunk 透传出去", async () => {
    async function* gen(): AsyncGenerator<string, void, void> {
      yield "hello";
      yield " ";
      yield "world";
    }
    const { values, error } = await collect(
      iterateStreamChunksWithTimeout(gen(), { firstChunkTimeoutMs: 100, idleChunkTimeoutMs: 100 })
    );
    expect(error).toBeUndefined();
    expect(values).toEqual(["hello", " ", "world"]);
  });

  it("空 source（永不 yield）若不被 fake sleep 触发则视为 done — 这里用立即返回的 source", async () => {
    async function* empty(): AsyncGenerator<string, void, void> {
      // 立即 return
    }
    const { values, error } = await collect(
      iterateStreamChunksWithTimeout(empty(), { firstChunkTimeoutMs: 50, idleChunkTimeoutMs: 50 })
    );
    expect(error).toBeUndefined();
    expect(values).toEqual([]);
  });
});

describe("iterateStreamChunksWithTimeout — 首包超时", () => {
  it("source 永不 yield + fake sleep 立即 resolve → 抛首包超时（phase=first-chunk, timeoutMs=firstChunkTimeoutMs）", async () => {
    const { fn, calls } = instantSleep();
    const { values, error } = await collect(
      iterateStreamChunksWithTimeout(neverYield(), {
        firstChunkTimeoutMs: 42,
        idleChunkTimeoutMs: 99,
        sleepFn: fn
      })
    );
    expect(values).toEqual([]);
    expect(calls).toEqual([42]); // fake sleep 仅被调用一次，使用 firstChunkTimeoutMs
    expect(error).toBeInstanceOf(StreamChunkTimeoutError);
    const e = error as StreamChunkTimeoutError;
    expect(e.phase).toBe("first-chunk");
    expect(e.timeoutMs).toBe(42);
  });

  it("首包超时抛错后错误信息包含 phase + timeoutMs，便于上层 debug", () => {
    const e = new StreamChunkTimeoutError("first-chunk", 120_000);
    expect(e.name).toBe("StreamChunkTimeoutError");
    expect(e.message).toContain("first-chunk");
    expect(e.message).toContain("120000");
    expect(e).toBeInstanceOf(Error);
  });
});

describe("iterateStreamChunksWithTimeout — idle 超时", () => {
  it("首个 chunk 立即到达 + 之后永不 yield → 抛 idle 超时（phase=idle-chunk, timeoutMs=idleChunkTimeoutMs）", async () => {
    async function* oneThenStall(): AsyncGenerator<string, void, void> {
      yield "first";
      await new Promise<never>(() => {}); // 之后 stall
    }
    const { fn, calls } = instantSleep();
    const { values, error } = await collect(
      iterateStreamChunksWithTimeout(oneThenStall(), {
        firstChunkTimeoutMs: 100,
        idleChunkTimeoutMs: 77,
        sleepFn: fn
      })
    );
    expect(values).toEqual(["first"]); // 已产出的 chunk 仍要透传
    // Promise.race 每次 next 都会同时启动 iter.next() 与 sleepFn(timeoutMs)；
    // 即便 iter.next() 先赢，sleepFn 也已经被调用过。
    // - 第一次 next：sleepFn(100)，被 iter.next() 抢赢 → yield "first"
    // - 第二次 next：sleepFn(77)，本次 sleepFn 抢赢 → 抛 idle 超时
    expect(calls).toEqual([100, 77]);
    expect(error).toBeInstanceOf(StreamChunkTimeoutError);
    const e = error as StreamChunkTimeoutError;
    expect(e.phase).toBe("idle-chunk");
    expect(e.timeoutMs).toBe(77);
  });

  it("idle 超时抛出后，generator 不再继续 next（防止 sleepFn 被反复调用）", async () => {
    async function* oneThenStall(): AsyncGenerator<string, void, void> {
      yield "first";
      await new Promise<never>(() => {});
    }
    const { fn, calls } = instantSleep();
    const { values, error } = await collect(
      iterateStreamChunksWithTimeout(oneThenStall(), {
        firstChunkTimeoutMs: 100,
        idleChunkTimeoutMs: 10,
        sleepFn: fn
      })
    );
    expect(values).toEqual(["first"]);
    // 只触发两次 sleep 调用：第一次 firstChunkTimeoutMs、第二次 idleChunkTimeoutMs（命中）
    expect(calls).toEqual([100, 10]);
    expect(error).toBeInstanceOf(StreamChunkTimeoutError);
    expect((error as StreamChunkTimeoutError).phase).toBe("idle-chunk");
  });
});

describe("iterateStreamChunksWithTimeout — 错误透传", () => {
  it("source 抛非超时错误时透传，不包装成 StreamChunkTimeoutError", async () => {
    async function* gen(): AsyncGenerator<string, void, void> {
      yield "ok";
      throw new Error("boom");
    }
    const { values, error } = await collect(
      iterateStreamChunksWithTimeout(gen(), { firstChunkTimeoutMs: 100, idleChunkTimeoutMs: 100 })
    );
    expect(values).toEqual(["ok"]);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("boom");
    expect(error).not.toBeInstanceOf(StreamChunkTimeoutError);
  });
});

describe("StreamChunkTimeoutError", () => {
  it("name / phase / timeoutMs / message 均正确", () => {
    const e = new StreamChunkTimeoutError("first-chunk", 120_000);
    expect(e.name).toBe("StreamChunkTimeoutError");
    expect(e.phase).toBe("first-chunk");
    expect(e.timeoutMs).toBe(120_000);
    expect(e.message).toContain("first-chunk");
    expect(e.message).toContain("120000");
    expect(e).toBeInstanceOf(Error);
  });

  it("idle-chunk 也能正确构造", () => {
    const e = new StreamChunkTimeoutError("idle-chunk", 60_000);
    expect(e.phase).toBe("idle-chunk");
    expect(e.timeoutMs).toBe(60_000);
    expect(e.message).toContain("idle-chunk");
  });
});

describe("默认超时常量（防御性回归）", () => {
  it("FIRST ≥ 60s、IDLE ≥ 30s、FIRST > IDLE", () => {
    // 防止未来"调小"成低于工具执行典型耗时的值
    expect(STREAM_FIRST_CHUNK_TIMEOUT_MS).toBeGreaterThanOrEqual(60_000);
    expect(STREAM_IDLE_CHUNK_TIMEOUT_MS).toBeGreaterThanOrEqual(30_000);
    expect(STREAM_FIRST_CHUNK_TIMEOUT_MS).toBeGreaterThan(STREAM_IDLE_CHUNK_TIMEOUT_MS);
  });
});