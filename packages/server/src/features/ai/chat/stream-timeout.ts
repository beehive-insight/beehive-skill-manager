/**
 * chat/stream-timeout.ts — chat 流式 chunk 的"分段超时"包装。
 *
 * 背景（详见 .trae/documents/plans/agent-copilot-plan.md Phase 4 第 2 条）：
 *   旧版 chat/service.ts 使用单一 15s timeout，对每个 chunk 重复 race。
 *   当用户提问需要先 listInstalledSkills / 读文档等工具调用时，模型侧的
 *   思考 + 工具决策 + 工具执行时间往往 > 15s，导致第一个 text chunk 还没来
 *   就被兜底报"AI 请求超时"——但底层模型其实还在跑。
 *
 * 设计：
 *   - 第一次 next() 使用 STREAM_FIRST_CHUNK_TIMEOUT_MS（更长，覆盖 model thinking +
 *     tool 决策 + tool 执行）；默认 120s。
 *   - 后续 next() 使用 STREAM_IDLE_CHUNK_TIMEOUT_MS（更短，覆盖流式生成中断）；
 *     默认 60s。
 *   - 超时统一抛 StreamChunkTimeoutError（带 phase / timeoutMs 元信息），
 *     上层可针对性写日志 / 给前端友好提示。
 *
 * 该模块不引入新依赖，不修改 chat/service.ts 之外的模块；纯异步生成器便于单测覆盖。
 */

/** 首包 / 工具决策 + 执行阶段超时（ms）。覆盖深度思考 + 多工具串行的常见情形。 */
export const STREAM_FIRST_CHUNK_TIMEOUT_MS = 120_000;

/** 已开流后的 idle chunk 间隔超时（ms）。模型流式生成中断时不应超过此值。 */
export const STREAM_IDLE_CHUNK_TIMEOUT_MS = 60_000;

/** 超时阶段标识。 */
export type StreamTimeoutPhase = "first-chunk" | "idle-chunk";

/**
 * 流式 chunk 超时异常。
 *  - phase: 命中的是首包阶段还是 idle 阶段
 *  - timeoutMs: 当时使用的超时值
 *
 * 调用方可以根据 phase 决定写哪条 debug log / 给前端返回什么文案。
 */
export class StreamChunkTimeoutError extends Error {
  readonly phase: StreamTimeoutPhase;
  readonly timeoutMs: number;

  constructor(phase: StreamTimeoutPhase, timeoutMs: number) {
    super(`stream ${phase} timeout after ${timeoutMs}ms`);
    this.name = "StreamChunkTimeoutError";
    this.phase = phase;
    this.timeoutMs = timeoutMs;
  }
}

export interface StreamTimeoutOptions {
  firstChunkTimeoutMs: number;
  idleChunkTimeoutMs: number;
  /**
   * 可注入的 sleep（默认 setTimeout）；测试用 fake clock，避免真等待。
   * 注意：必须返回一个 Promise<void>，用于和 iterator.next() race。
   */
  sleepFn?: (ms: number) => Promise<void>;
}

/**
 * 包装一个 AsyncIterable<string>（如 Vercel AI SDK 的 textStream），分段超时迭代。
 *
 * 用法：
 *   for await (const chunk of iterateStreamChunksWithTimeout(stream, opts)) { ... }
 *
 * 行为：
 *   - 第一次 next() 使用 firstChunkTimeoutMs
 *   - 后续 next() 使用 idleChunkTimeoutMs
 *   - 超时抛 StreamChunkTimeoutError，由调用方统一捕获并降级（写错误日志 / 推送错误消息给前端）
 *   - 正常 done / 抛错均透传
 */
export async function* iterateStreamChunksWithTimeout(
  source: AsyncIterable<string>,
  opts: StreamTimeoutOptions
): AsyncGenerator<string, void, void> {
  const sleepFn =
    opts.sleepFn ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  /** 用对象作为 sentinel，便于 TS 通过结构化 narrowing 推断 timeout 分支 */
  type TimeoutMarker = { __streamTimeout: true };
  const iter = source[Symbol.asyncIterator]();
  let isFirst = true;
  while (true) {
    const timeoutMs = isFirst ? opts.firstChunkTimeoutMs : opts.idleChunkTimeoutMs;
    const phase: StreamTimeoutPhase = isFirst ? "first-chunk" : "idle-chunk";
    const result = await Promise.race<IteratorResult<string> | TimeoutMarker>([
      iter.next(),
      sleepFn(timeoutMs).then<TimeoutMarker>(() => ({ __streamTimeout: true }))
    ]);
    if ("__streamTimeout" in result) {
      throw new StreamChunkTimeoutError(phase, timeoutMs);
    }
    if (result.done) return;
    isFirst = false;
    yield result.value;
  }
}