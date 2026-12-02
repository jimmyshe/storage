import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { SignJWT, jwtVerify } from 'jose';
import { eq } from 'drizzle-orm';
import * as schema from '@/db/schema';
import { getCfEnv, getDb } from './cf';
import { ApiError } from './errors';
import { getJwtSecret, verifyGateToken, GATE_COOKIE_NAME, GATE_EXPIRY_LONG } from './gate';
import { PublicUser, User } from '@/types';

export const MEMBER_COOKIE_NAME = 'family_session';
export const MEMBER_EXPIRY = 30 * 24 * 60 * 60; // 30 days

export function isHttps(req?: NextRequest | Request): boolean {
  const env = getCfEnv();
  if (env.COOKIE_SECURE === 'true' || process.env.COOKIE_SECURE === 'true') return true;
  if (env.COOKIE_SECURE === 'false' || process.env.COOKIE_SECURE === 'false') return false;
  if (req) {
    const proto = req.headers.get('x-forwarded-proto');
    if (proto) {
      const p = proto.split(',')[0].trim().toLowerCase();
      if (p === 'https') return true;
      if (p === 'http') return false;
    }
    const cfVisitor = req.headers.get('cf-visitor');
    if (cfVisitor && cfVisitor.includes('"scheme":"https"')) {
      return true;
    }
    if ('nextUrl' in req && req.nextUrl?.protocol) {
      if (req.nextUrl.protocol === 'https:') return true;
      if (req.nextUrl.protocol === 'http:') return false;
    }
    if ('url' in req && typeof req.url === 'string') {
      if (req.url.startsWith('https://')) return true;
      if (req.url.startsWith('http://')) return false;
    }
  }
  return process.env.NODE_ENV === 'production';
}

export function getClientIp(req?: NextRequest | Request): string {
  if (!req) return '127.0.0.1';
  const cfIp = req.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim();
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  const realIp = req.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return '127.0.0.1';
}

// ------------------- Level 1: Household Gate -------------------
// token 签发/校验在 ./gate;这里只保留依赖 next/headers 的封装

export async function isGatePassed(req?: NextRequest | Request): Promise<boolean> {
  try {
    let token: string | undefined;
    if (req && 'cookies' in req && typeof (req as any).cookies?.get === 'function') {
      token = (req as any).cookies.get(GATE_COOKIE_NAME)?.value;
    }
    if (!token) {
      try {
        const cookieStore = cookies();
        token = cookieStore.get(GATE_COOKIE_NAME)?.value;
      } catch {}
    }
    if (!token) return false;
    return await verifyGateToken(token);
  } catch {
    return false;
  }
}

export function getGateCookieOptions(req?: NextRequest | Request, rememberDevice = true) {
  return {
    name: GATE_COOKIE_NAME,
    httpOnly: true,
    secure: isHttps(req),
    sameSite: 'lax' as const,
    path: '/',
    maxAge: rememberDevice ? GATE_EXPIRY_LONG : undefined,
  };
}

// ------------------- Level 2: Active Member -------------------

/**
 * 读取脱敏后的家庭成员列表（绝不向调用方暴露原始 pin）。
 * Fail closed:D1 故障向上抛 ApiError(503);空表提示运行 seed 初始化。
 */
export async function listMembers(): Promise<PublicUser[]> {
  const db = getDb();
  const rows = await db.select().from(schema.users).all();
  if (!rows || rows.length === 0) {
    throw new Error('用户表为空:请先运行 npm run db:seed 初始化家庭成员');
  }
  return rows.map((r) => ({
    id: r.id,
    username: r.username,
    displayName: r.displayName,
    avatar: r.avatar,
    hasPin: Boolean(r.pin && r.pin.trim().length > 0),
  }));
}

/** 按 ID 单行查询脱敏后的操作成员；D1 故障向上抛 ApiError(503)。 */
export async function getMemberById(id: string): Promise<User | null> {
  const db = getDb();
  const rows = await db
    .select({
      id: schema.users.id,
      username: schema.users.username,
      displayName: schema.users.displayName,
      avatar: schema.users.avatar,
    })
    .from(schema.users)
    .where(eq(schema.users.id, id))
    .all();

  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    avatar: row.avatar,
  };
}

export async function createSessionToken(user: User): Promise<string> {
  return new SignJWT({
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatar: user.avatar,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<User | null> {
  let payload: Record<string, unknown>;
  try {
    const verified = await jwtVerify(token, getJwtSecret());
    payload = verified.payload as Record<string, unknown>;
  } catch {
    return null;
  }

  const userId = payload.id as string;
  // 若 D1 绑定异常（ApiError 503），不吞掉异常，让 withApiError 返回 503 而非误报 401
  const user = await getMemberById(userId);
  if (user) return user;

  return {
    id: userId,
    username: payload.username as string,
    displayName: payload.displayName as string,
    avatar: (payload.avatar as string) || '👤',
  };
}

export async function getCurrentUser(req?: NextRequest | Request): Promise<User | null> {
  let token: string | undefined;
  if (req && 'cookies' in req && typeof (req as any).cookies?.get === 'function') {
    token = (req as any).cookies.get(MEMBER_COOKIE_NAME)?.value;
  }
  if (!token) {
    try {
      const cookieStore = cookies();
      token = cookieStore.get(MEMBER_COOKIE_NAME)?.value;
    } catch {}
  }
  if (!token) return null;
  return await verifySessionToken(token);
}

export function getSessionCookieOptions(req?: NextRequest | Request) {
  return {
    name: MEMBER_COOKIE_NAME,
    httpOnly: true,
    secure: isHttps(req),
    sameSite: 'lax' as const,
    path: '/',
    maxAge: MEMBER_EXPIRY,
  };
}

// ------------------- Deep Route Wrappers: HTTP Error & Active Member Seams -------------------

export { ApiError };

export type ApiRouteContext<TParams = any> = {
  params: TParams;
};

export type ApiRouteHandler<TParams = any> = (
  req: NextRequest,
  ctx: ApiRouteContext<TParams>
) =>
  | Promise<Response | NextResponse | Record<string, any> | void>
  | Response
  | NextResponse
  | Record<string, any>
  | void;

export type MemberContext<TParams = any> = {
  user: User;
  params: TParams;
};

export type MemberHandler<TParams = any> = (
  req: NextRequest,
  ctx: MemberContext<TParams>
) =>
  | Promise<Response | NextResponse | Record<string, any> | void>
  | Response
  | NextResponse
  | Record<string, any>
  | void;

/**
 * 统一的 JSON API 路由错误与响应 seam：
 * 自动解析动态 params，透传 Response/NextResponse，并将 ApiError(如 503/404/400) 与未捕获异常映射为标准 JSON 错误。
 */
export function withApiError<TParams = any>(handler: ApiRouteHandler<TParams>) {
  return async (
    req: NextRequest,
    routeCtx?: { params: TParams }
  ): Promise<NextResponse | Response> => {
    try {
      const rawParams = routeCtx?.params ? await Promise.resolve(routeCtx.params) : {};
      const params = rawParams as TParams;
      const result = await handler(req, { params });

      if (result instanceof Response || result instanceof NextResponse) {
        return result;
      }

      return NextResponse.json(result ?? { success: true });
    } catch (error: any) {
      if (error?.digest === 'DYNAMIC_SERVER_USAGE') {
        throw error;
      }
      if (error instanceof ApiError) {
        return NextResponse.json({ error: error.message }, { status: error.status });
      }
      console.error('API Route Error:', error);
      return NextResponse.json(
        { error: error?.message || '服务器内部错误' },
        { status: typeof error?.status === 'number' ? error.status : 500 }
      );
    }
  };
}

/**
 * Deep wrapper for API route handlers requiring an authenticated Active Member.
 * Handles token verification, 401 interception, user injection, and delegates JSON/error mapping to withApiError.
 */
export function withMember<TParams = any>(handler: MemberHandler<TParams>) {
  return withApiError<TParams>(async (req, { params }) => {
    const user = await getCurrentUser(req);
    if (!user) {
      throw new ApiError('未登录，请先选择家庭成员', 401);
    }
    return handler(req, { user, params });
  });
}
