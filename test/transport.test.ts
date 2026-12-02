import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchWithTimeout, HttpError, requestJson } from '@/lib/transport';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('transport (fetchWithTimeout / requestJson)', () => {
  it('自定义 timeoutMs 超时后中止请求并按秒数格式化友好提示', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener(
              'abort',
              () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })),
              { once: true }
            );
          })
      )
    );

    await expect(fetchWithTimeout('/api/slow', { timeoutMs: 25 })).rejects.toThrow(
      '网络请求超时（1秒未响应），请检查网络连接后重试'
    );

    vi.useFakeTimers();
    const pending = fetchWithTimeout('/api/slow-30s', { timeoutMs: 30000 });
    const expectation = expect(pending).rejects.toThrow(
      '网络请求超时（30秒未响应），请检查网络连接后重试'
    );
    await vi.advanceTimersByTimeAsync(30000);
    await expectation;
  });

  it('尊重调用方 AbortSignal：主动取消不误报为超时，未取消时仍受 timeoutMs 约束', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener(
              'abort',
              () => reject(Object.assign(new Error('Caller aborted'), { name: 'AbortError' })),
              { once: true }
            );
          })
      )
    );

    const callerController = new AbortController();
    const req = fetchWithTimeout('/api/cancelable', {
      signal: callerController.signal,
      timeoutMs: 5000,
    });
    callerController.abort();

    try {
      await req;
      throw new Error('should reject');
    } catch (err: any) {
      expect(err.name).toBe('AbortError');
      expect(err.message).not.toContain('网络请求超时');
    }

    // 调用方未主动取消时，仍按 timeoutMs 触发超时
    const activeCaller = new AbortController();
    await expect(
      fetchWithTimeout('/api/hang', { signal: activeCaller.signal, timeoutMs: 25 })
    ).rejects.toThrow('网络请求超时（1秒未响应）');
  });

  it('非 JSON 的 502 HTML 错误响应抛出 HttpError 保留状态码与友好兜底文案', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError('Unexpected token < in JSON');
        },
      } as unknown as Response)
    );

    try {
      await requestJson('/api/broken', { fallbackError: '上传失败' });
      throw new Error('should throw');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      const httpErr = err as HttpError;
      expect(httpErr.status).toBe(502);
      expect(httpErr.message).toBe('上传失败');
      expect(httpErr.data).toBeNull();
    }
  });

  it('HttpError 透传服务端 status 与完整 JSON 载荷（如 429 retryAfterSeconds）', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        json: async () => ({
          error: 'PIN 码连续输错 5 次，已被锁定 15 分钟',
          locked: true,
          retryAfterSeconds: 900,
        }),
      } as unknown as Response)
    );

    try {
      await requestJson('/api/auth', { method: 'POST', json: { action: 'member' } });
      throw new Error('should throw');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      const httpErr = err as HttpError;
      expect(httpErr.status).toBe(429);
      expect(httpErr.message).toBe('PIN 码连续输错 5 次，已被锁定 15 分钟');
      expect(httpErr.data).toEqual({
        error: 'PIN 码连续输错 5 次，已被锁定 15 分钟',
        locked: true,
        retryAfterSeconds: 900,
      });
    }
  });
});
