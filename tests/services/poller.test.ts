import { describe, expect, it } from 'vitest';
import { pollUntil } from '../../src/services/poller';

describe('poller', () => {
  it('首次尝试成功直接返回', async () => {
    const outcome = await pollUntil({
      attempt: async () => 'value',
      intervalMs: 5,
      timeoutMs: 100,
    });
    expect(outcome).toEqual({ ok: true, value: 'value' });
  });

  it('失败后按间隔重试直至成功', async () => {
    let calls = 0;
    const outcome = await pollUntil({
      attempt: async () => {
        calls++;
        return calls >= 3 ? 'ok' : null;
      },
      intervalMs: 5,
      timeoutMs: 1000,
    });
    expect(outcome).toEqual({ ok: true, value: 'ok' });
    expect(calls).toBe(3);
  });

  it('超时返回 timeout', async () => {
    const outcome = await pollUntil({
      attempt: async () => null,
      intervalMs: 5,
      timeoutMs: 20,
    });
    expect(outcome).toEqual({ ok: false, reason: 'timeout' });
  });

  it('shouldContinue 为 false 时返回 cancelled（且不再尝试）', async () => {
    let calls = 0;
    let alive = true;
    const outcomePromise = pollUntil({
      attempt: async () => {
        calls++;
        return null;
      },
      shouldContinue: () => alive,
      intervalMs: 5,
      timeoutMs: 1000,
    });
    await new Promise((r) => setTimeout(r, 1)); // 第一轮尝试完成，进入等待
    alive = false; // 等待期间生命周期结束
    const outcome = await outcomePromise;
    expect(outcome).toEqual({ ok: false, reason: 'cancelled' });
    expect(calls).toBe(1);
  });
});
