/**
 * 可取消的轮询。attempt 返回 null 表示"未就绪，继续重试"。
 */
export type PollOutcome<T> =
  | { ok: true; value: T }
  | { ok: false; reason: 'timeout' | 'cancelled' };

export interface PollOptions<T> {
  /** 单次尝试；返回 null 表示未就绪 */
  attempt: () => Promise<T | null>;
  /** 每轮尝试前的生命周期检查；返回 false 则以 cancelled 结束 */
  shouldContinue?: () => boolean;
  intervalMs?: number;
  timeoutMs?: number;
  /** 等待函数（默认 setTimeout），测试可注入 */
  sleep?: (ms: number) => Promise<void>;
}

export const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export async function pollUntil<T>(opts: PollOptions<T>): Promise<PollOutcome<T>> {
  const intervalMs = opts.intervalMs ?? 800;
  const timeoutMs = opts.timeoutMs ?? 12000;
  const doSleep = opts.sleep ?? defaultSleep;
  const start = Date.now();

  for (;;) {
    if (opts.shouldContinue && !opts.shouldContinue()) {
      return { ok: false, reason: 'cancelled' };
    }
    const value = await opts.attempt();
    if (value != null) {
      return { ok: true, value };
    }
    if (Date.now() - start >= timeoutMs) {
      return { ok: false, reason: 'timeout' };
    }
    await doSleep(intervalMs);
  }
}
