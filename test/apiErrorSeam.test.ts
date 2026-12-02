import { NextRequest, NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ApiError,
  createSessionToken,
  MEMBER_COOKIE_NAME,
  withApiError,
  withMember,
} from '@/lib/auth';
import { GET as getItemsRoute } from '@/app/api/items/route';
import { GET as getItemRoute } from '@/app/api/items/[id]/route';
import { GET as getLocationsRoute } from '@/app/api/locations/route';
import { GET as getCategoriesRoute } from '@/app/api/categories/route';
import { GET as getLogsRoute } from '@/app/api/stock/logs/route';

const ORIGINAL_SECRET = process.env.JWT_SECRET;

function makeNextRequest(url: string, cookies: Record<string, string> = {}): NextRequest {
  const cookieHeader = Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
  return new NextRequest(url, {
    headers: cookieHeader ? { cookie: cookieHeader } : undefined,
  });
}

async function withDbDisabled<T>(fn: () => Promise<T>): Promise<T> {
  const savedDb = (globalThis as any).DB;
  (globalThis as any).DB = undefined;
  try {
    return await fn();
  } finally {
    (globalThis as any).DB = savedDb;
  }
}

beforeEach(() => {
  process.env.JWT_SECRET = 'test-secret';
});

afterEach(() => {
  if (ORIGINAL_SECRET === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = ORIGINAL_SECRET;
});

describe('withApiError & withMember 统一错误 seam', () => {
  it('withApiError 映射 ApiError 状态码、透传 NextResponse 并包装普通对象为 200 JSON', async () => {
    const okHandler = withApiError(async (_req, { params }) => ({ id: params.id, ok: true }));
    const okRes = await okHandler(makeNextRequest('https://test.local/api/test'), {
      params: { id: 'abc' },
    });
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ id: 'abc', ok: true });

    const passthroughHandler = withApiError(async () =>
      NextResponse.json({ raw: true }, { status: 201 })
    );
    const rawRes = await passthroughHandler(makeNextRequest('https://test.local/api/test'));
    expect(rawRes.status).toBe(201);
    expect(await rawRes.json()).toEqual({ raw: true });

    const notFoundHandler = withApiError(async () => {
      throw new ApiError('物品不存在', 404);
    });
    const nfRes = await notFoundHandler(makeNextRequest('https://test.local/api/test'));
    expect(nfRes.status).toBe(404);
    expect(await nfRes.json()).toEqual({ error: '物品不存在' });

    const unavailableHandler = withApiError(async () => {
      throw new ApiError('D1 暂不可用', 503);
    });
    const unavailRes = await unavailableHandler(makeNextRequest('https://test.local/api/test'));
    expect(unavailRes.status).toBe(503);
    expect(await unavailRes.json()).toEqual({ error: 'D1 暂不可用' });

    const dynamicBailoutHandler = withApiError(async () => {
      throw Object.assign(new Error('Dynamic server usage'), {
        digest: 'DYNAMIC_SERVER_USAGE',
      });
    });
    await expect(
      dynamicBailoutHandler(makeNextRequest('https://test.local/api/test'))
    ).rejects.toMatchObject({ digest: 'DYNAMIC_SERVER_USAGE' });
  });

  it('withMember 未登录返回 401；持有效 JWT 但 D1 绑定缺失时返回 503 而非误报 401', async () => {
    const protectedHandler = withMember(async (_req, { user }) => ({ userId: user.id }));

    const unauthRes = await protectedHandler(makeNextRequest('https://test.local/api/protected'));
    expect(unauthRes.status).toBe(401);
    expect(await unauthRes.json()).toEqual({ error: '未登录，请先选择家庭成员' });

    const sessionToken = await createSessionToken({
      id: 'u1',
      username: 'u1',
      displayName: '测试员',
      avatar: '👤',
    });

    const dbDownRes = await withDbDisabled(() =>
      protectedHandler(
        makeNextRequest('https://test.local/api/protected', {
          [MEMBER_COOKIE_NAME]: sessionToken,
        })
      )
    );
    expect(dbDownRes.status).toBe(503);
    const body = (await dbDownRes.json()) as { error: string };
    expect(body.error).toContain('D1');
  });

  it('全部只读 GET 路由在 D1 绑定缺失时返回 503 JSON 而非裸 500', async () => {
    await withDbDisabled(async () => {
      const checks = await Promise.all([
        getItemsRoute(makeNextRequest('https://test.local/api/items')),
        getItemRoute(makeNextRequest('https://test.local/api/items/item_1'), {
          params: { id: 'item_1' },
        }),
        getLocationsRoute(makeNextRequest('https://test.local/api/locations')),
        getCategoriesRoute(makeNextRequest('https://test.local/api/categories')),
        getLogsRoute(makeNextRequest('https://test.local/api/stock/logs')),
      ]);

      for (const res of checks) {
        expect(res.status).toBe(503);
        const json = (await res.json()) as { error: string };
        expect(json.error).toContain('D1');
      }
    });
  });
});

const ROUTE_SOURCES = import.meta.glob('../src/app/api/**/route.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

describe('API 路由契约守卫', () => {
  it('除二进制图片流路由外，全部路由导出均经由 withApiError/withMember 且只读静态路径 GET 声明 force-dynamic', () => {
    const entries = Object.entries(ROUTE_SOURCES);
    expect(entries.length).toBeGreaterThanOrEqual(10);

    for (const [routePath, source] of entries) {
      const exportedConsts = Array.from(
        source.matchAll(/export\s+const\s+(GET|POST|PUT|DELETE|PATCH)\s*=\s*([^\s<(]+)/g)
      );
      const exportedFuncs = Array.from(
        source.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|DELETE|PATCH)\b/g)
      );

      const methods = [...exportedConsts.map((m) => m[1]), ...exportedFuncs.map((m) => m[1])];
      expect(methods.length, `${routePath} 应至少导出一个 HTTP 方法`).toBeGreaterThan(0);

      if (!routePath.endsWith('/api/images/[filename]/route.ts')) {
        expect(source, `${routePath} 不应裸写 export async function HTTP handler`).not.toMatch(
          /export\s+(?:async\s+)?function\s+(GET|POST|PUT|DELETE|PATCH)\b/
        );
        expect(exportedConsts.length, `${routePath} 应通过 withApiError/withMember 导出`).toBe(
          methods.length
        );
        for (const [, method, wrapper] of exportedConsts) {
          expect(
            ['withApiError', 'withMember'].includes(wrapper),
            `${routePath} (${method}) 必须由 withApiError 或 withMember 包装，实际为 ${wrapper}`
          ).toBe(true);
        }
      }

      const hasDynamicSegment = /\[[^\]]+\]/.test(routePath);
      const hasGet = methods.includes('GET');
      const hasMutation = methods.some((m) => ['POST', 'PUT', 'DELETE', 'PATCH'].includes(m));
      if (!hasDynamicSegment && hasGet && !hasMutation) {
        expect(
          source,
          `${routePath} 为无动态段的只读 GET 路由，须声明 export const dynamic = 'force-dynamic'`
        ).toMatch(/export\s+const\s+dynamic\s*=\s*['"]force-dynamic['"]/);
      }
    }
  });
});
