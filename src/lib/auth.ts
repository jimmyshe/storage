import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { SignJWT, jwtVerify } from 'jose';
import { getUserById } from './config';
import { getCfEnv } from './cf';
import { User } from '@/types';

export function getJwtSecret(): Uint8Array {
  const env = getCfEnv();
  const secret = env.JWT_SECRET || process.env.JWT_SECRET || 'home-inventory-family-secret-key-2026';
  return new TextEncoder().encode(secret);
}

export const GATE_COOKIE_NAME = 'household_gate';
export const MEMBER_COOKIE_NAME = 'family_session';

export const GATE_EXPIRY_LONG = 90 * 24 * 60 * 60; // 90 days
export const GATE_EXPIRY_SESSION = 24 * 60 * 60; // 1 day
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

export async function createGateToken(rememberDevice = true): Promise<string> {
  const expiry = rememberDevice ? '90d' : '1d';
  return new SignJWT({
    role: 'household_member',
    remember: rememberDevice,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(expiry)
    .sign(getJwtSecret());
}

export async function verifyGateToken(token: string): Promise<boolean> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    return payload.role === 'household_member';
  } catch {
    return false;
  }
}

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
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    const userId = payload.id as string;
    const user = await getUserById(userId);
    if (user) return user;
    return {
      id: userId,
      username: payload.username as string,
      displayName: payload.displayName as string,
      avatar: (payload.avatar as string) || '👤',
    };
  } catch (err) {
    return null;
  }
}

export async function getCurrentUser(req?: NextRequest | Request): Promise<User | null> {
  try {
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
  } catch {
    return null;
  }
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

// ------------------- Deep Route Wrapper: Active Member Seam -------------------

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export type MemberContext<TParams = any> = {
  user: User;
  params: TParams;
};

export type OptionalMemberContext<TParams = any> = {
  user: User | null;
  params: TParams;
};

export type MemberHandler<TParams = any> = (
  req: NextRequest,
  ctx: MemberContext<TParams>
) => Promise<Response | NextResponse | Record<string, any> | void> | Response | NextResponse | Record<string, any> | void;

export type OptionalMemberHandler<TParams = any> = (
  req: NextRequest,
  ctx: OptionalMemberContext<TParams>
) => Promise<Response | NextResponse | Record<string, any> | void> | Response | NextResponse | Record<string, any> | void;

/**
 * Deep wrapper for API route handlers requiring an authenticated Active Member.
 * Handles token verification, 401 interception, user injection, and uniform JSON error handling.
 */
export function withMember<TParams = any>(handler: MemberHandler<TParams>) {
  return async (req: NextRequest, routeCtx?: { params: TParams }): Promise<NextResponse | Response> => {
    try {
      const user = await getCurrentUser(req);
      if (!user) {
        return NextResponse.json({ error: '未登录，请先选择家庭成员' }, { status: 401 });
      }

      const rawParams = routeCtx?.params ? await Promise.resolve(routeCtx.params) : {};
      const params = rawParams as TParams;
      const result = await handler(req, { user, params });

      if (result instanceof Response || result instanceof NextResponse) {
        return result;
      }

      return NextResponse.json(result ?? { success: true });
    } catch (error: any) {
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
 * Deep wrapper for API route handlers with optional member context.
 */
export function withOptionalMember<TParams = any>(handler: OptionalMemberHandler<TParams>) {
  return async (req: NextRequest, routeCtx?: { params: TParams }): Promise<NextResponse | Response> => {
    try {
      const user = await getCurrentUser(req);
      const rawParams = routeCtx?.params ? await Promise.resolve(routeCtx.params) : {};
      const params = rawParams as TParams;
      const result = await handler(req, { user, params });

      if (result instanceof Response || result instanceof NextResponse) {
        return result;
      }

      return NextResponse.json(result ?? { success: true });
    } catch (error: any) {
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

