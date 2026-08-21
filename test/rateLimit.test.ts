import { describe, expect, it } from 'vitest';
import { checkRateLimit, recordFailedAttempt, resetRateLimit } from '@/lib/rateLimit';

// 每个测试用独立 key,避免同一 D1 文件内串扰
let seq = 0;
const nextKey = () => `test_key_${++seq}`;

describe('rateLimit', () => {
  it('新 key 初始放行,剩余次数等于上限', async () => {
    const result = await checkRateLimit(nextKey(), 5);
    expect(result).toEqual({ allowed: true, remainingAttempts: 5 });
  });

  it('失败计数递增,剩余次数递减', async () => {
    const key = nextKey();
    const r1 = await recordFailedAttempt(key, 5, 15);
    expect(r1).toMatchObject({ locked: false, remainingAttempts: 4 });
    const r2 = await recordFailedAttempt(key, 5, 15);
    expect(r2).toMatchObject({ locked: false, remainingAttempts: 3 });

    const check = await checkRateLimit(key, 5);
    expect(check).toMatchObject({ allowed: true, remainingAttempts: 3 });
  });

  it('达到上限即锁定,之后 check 拒绝并带 retryAfterSeconds', async () => {
    const key = nextKey();
    for (let i = 0; i < 4; i++) {
      const r = await recordFailedAttempt(key, 5, 15);
      expect(r.locked).toBe(false);
    }
    const r5 = await recordFailedAttempt(key, 5, 15);
    expect(r5.locked).toBe(true);
    expect(r5.retryAfterSeconds).toBe(15 * 60);

    const check = await checkRateLimit(key, 5);
    expect(check.allowed).toBe(false);
    expect(check.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('锁定到期后 check 自动重置并放行', async () => {
    const key = nextKey();
    // 负时长 → lockedUntil 落在过去,模拟锁定期已结束
    const r = await recordFailedAttempt(key, 1, -15);
    expect(r.locked).toBe(true);

    const check = await checkRateLimit(key, 1);
    expect(check).toEqual({ allowed: true, remainingAttempts: 1 });

    // 重置后计数已清零,可以再失败一次才锁
    const r2 = await recordFailedAttempt(key, 2, 15);
    expect(r2).toMatchObject({ locked: false, remainingAttempts: 1 });
  });

  it('resetRateLimit 清除计数', async () => {
    const key = nextKey();
    await recordFailedAttempt(key, 5, 15);
    await recordFailedAttempt(key, 5, 15);
    await resetRateLimit(key);

    const check = await checkRateLimit(key, 5);
    expect(check).toEqual({ allowed: true, remainingAttempts: 5 });
  });

  it('resetRateLimit 也能解除锁定', async () => {
    const key = nextKey();
    await recordFailedAttempt(key, 1, 15);
    expect((await checkRateLimit(key, 1)).allowed).toBe(false);

    await resetRateLimit(key);
    expect((await checkRateLimit(key, 1)).allowed).toBe(true);
  });

  it('fail closed:DB 绑定缺失时向上抛,不静默放行', async () => {
    const original = (globalThis as any).DB;
    (globalThis as any).DB = undefined;
    try {
      await expect(checkRateLimit(nextKey(), 5)).rejects.toThrow('数据库绑定');
      await expect(recordFailedAttempt(nextKey(), 5, 15)).rejects.toThrow('数据库绑定');
      await expect(resetRateLimit(nextKey())).rejects.toThrow('数据库绑定');
    } finally {
      (globalThis as any).DB = original;
    }
  });
});
