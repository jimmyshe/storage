/**
 * 客户端 HTTP 传输 seam：
 * 统一超时熔断（合成 caller signal 而不吞掉外部取消）、安全 JSON 解析（避免 502/HTML 暴露 raw SyntaxError）
 * 与 401 门禁失效统一跳转。
 */

export class HttpError extends Error {
  status: number;
  data: Record<string, any> | null;

  constructor(message: string, status = 500, data: Record<string, any> | null = null) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.data = data;
  }
}

export interface RequestJsonOptions extends RequestInit {
  timeoutMs?: number;
  fallbackError?: string;
  json?: unknown;
}

function mergeJsonHeaders(headers?: HeadersInit): HeadersInit {
  if (!headers) {
    return { 'Content-Type': 'application/json' };
  }
  const merged = new Headers(headers);
  if (!merged.has('Content-Type')) {
    merged.set('Content-Type', 'application/json');
  }
  return merged;
}

/**
 * Enhanced fetch with timeout support and caller signal composition for weak networks.
 */
export async function fetchWithTimeout(
  url: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<Response> {
  const { timeoutMs = 15000, signal: callerSignal, ...fetchOptions } = options;
  const controller = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => {
    controller.abort((callerSignal as any)?.reason);
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      onCallerAbort();
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, {
      ...fetchOptions,
      signal: controller.signal,
    });
  } catch (error: any) {
    if (timedOut) {
      const seconds = Math.max(1, Math.round(timeoutMs / 1000));
      throw new Error(`网络请求超时（${seconds}秒未响应），请检查网络连接后重试`);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    if (callerSignal) {
      callerSignal.removeEventListener('abort', onCallerAbort);
    }
  }
}

/**
 * 统一的 JSON HTTP 请求 seam：自动序列化 json、限时中止、容错解析非 JSON 错误响应并在 401 门禁失效时跳回登录页。
 */
export async function requestJson<T = any>(
  url: string,
  options: RequestJsonOptions = {}
): Promise<T> {
  const { timeoutMs, fallbackError, json, headers, body, ...rest } = options;

  const fetchInit: RequestInit & { timeoutMs?: number } = {
    ...rest,
    timeoutMs,
    headers: json !== undefined ? mergeJsonHeaders(headers) : headers,
    body: json !== undefined ? JSON.stringify(json) : body,
  };

  const res = await fetchWithTimeout(url, fetchInit);

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  const status = typeof res.status === 'number' ? res.status : res.ok ? 200 : 500;

  if (!res.ok) {
    if (
      status === 401 &&
      data?.gatePassed === false &&
      typeof window !== 'undefined' &&
      window.location &&
      window.location.pathname !== '/login'
    ) {
      window.location.href = '/login';
    }
    throw new HttpError(data?.error || fallbackError || `请求失败 (${status})`, status, data);
  }

  if (data === null) {
    throw new HttpError(fallbackError || '服务响应格式异常，请稍后重试', status, null);
  }

  return data as T;
}
