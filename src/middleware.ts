import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

const SECRET_KEY = process.env.JWT_SECRET || 'home-inventory-family-secret-key-2026';
const encodedSecret = new TextEncoder().encode(SECRET_KEY);
const GATE_COOKIE_NAME = 'household_gate';

// List of exact or prefix paths that bypass the gate
function isPublicPath(pathname: string): boolean {
  if (pathname === '/login') return true;
  if (pathname.startsWith('/api/auth')) return true;
  if (pathname.startsWith('/_next')) return true;
  if (pathname.startsWith('/icons/')) return true;
  if (pathname === '/manifest.json') return true;
  if (pathname === '/favicon.ico') return true;
  if (pathname.startsWith('/public/')) return true;

  // Static assets directly under public (like standard icon files)
  if (pathname.match(/\.(svg|png|jpg|jpeg|gif|webp|ico|json)$/) && !pathname.startsWith('/api/')) {
    return true;
  }

  return false;
}

function attachSecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set('X-Frame-Options', 'SAMEORIGIN');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  return response;
}

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  // 1. If it's a public path, allow through with security headers
  if (isPublicPath(pathname)) {
    const res = NextResponse.next();
    return attachSecurityHeaders(res);
  }

  // 2. Validate Household Gate Token
  const gateToken = req.cookies.get(GATE_COOKIE_NAME)?.value;
  let gatePassed = false;

  if (gateToken) {
    try {
      const { payload } = await jwtVerify(gateToken, encodedSecret);
      if (payload && payload.role === 'household_member') {
        gatePassed = true;
      }
    } catch {
      gatePassed = false;
    }
  }

  // 3. Handle unauthenticated requests
  if (!gatePassed) {
    // For API routes, return 401 JSON
    if (pathname.startsWith('/api/')) {
      const res = NextResponse.json(
        { error: '请先完成家庭门禁验证', gatePassed: false },
        { status: 401 }
      );
      return attachSecurityHeaders(res);
    }

    // For Pages, redirect to /login with redirect parameter
    const loginUrl = new URL('/login', req.url);
    const destination = pathname + (search || '');
    if (destination && destination !== '/') {
      loginUrl.searchParams.set('redirect', destination);
    }
    const res = NextResponse.redirect(loginUrl);
    return attachSecurityHeaders(res);
  }

  // 4. If gate is passed and user visits /login, we can let them proceed or redirect to home
  const response = NextResponse.next();
  return attachSecurityHeaders(response);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     */
    '/((?!_next/static|_next/image).*)',
  ],
};
