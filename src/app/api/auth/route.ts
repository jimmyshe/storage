import { NextRequest, NextResponse } from 'next/server';
import { getUsers } from '@/lib/config';
import {
  getCurrentUser,
  isGatePassed,
  getGateCookieOptions,
  getSessionCookieOptions,
} from '@/lib/auth';
import { attemptGateAccess, attemptMemberLogin, AuthFlowResult } from '@/lib/authFlow';

// GET: Check gate status. If gate is passed, return public member list and current user.
export async function GET(req: NextRequest) {
  const gatePassed = await isGatePassed(req);

  if (!gatePassed) {
    return NextResponse.json({
      gatePassed: false,
      users: [],
      currentUser: null,
    });
  }

  const rawUsers = await getUsers();
  const users = rawUsers.map((u) => ({
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    avatar: u.avatar,
    hasPin: Boolean(u.pin && u.pin.trim().length > 0),
  }));

  const currentUser = await getCurrentUser(req);

  return NextResponse.json({
    gatePassed: true,
    users,
    currentUser: currentUser
      ? {
          id: currentUser.id,
          username: currentUser.username,
          displayName: currentUser.displayName,
          avatar: currentUser.avatar,
        }
      : null,
  });
}

/** 编排结果 → NextResponse:失败映射 status,成功种 cookie */
function respond(req: NextRequest, result: AuthFlowResult): NextResponse {
  if (!result.ok) {
    return NextResponse.json(result.body, { status: result.status });
  }

  const response = NextResponse.json(result.body);
  if (result.kind === 'gate') {
    const opts = getGateCookieOptions(req, result.remember);
    response.cookies.set(opts.name, result.token, opts);
  } else {
    const opts = getSessionCookieOptions(req);
    response.cookies.set(opts.name, result.token, opts);
  }
  return response;
}

// POST: (1) Household Gate Authentication or (2) Member Login — 编排见 lib/authFlow.ts
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as any;
    const { action, householdPassword, rememberDevice, userId, pin } = body;

    if (action === 'gate' || householdPassword !== undefined) {
      return respond(req, await attemptGateAccess(req, { householdPassword, rememberDevice }));
    }

    if (action === 'member' || userId !== undefined) {
      return respond(req, await attemptMemberLogin(req, { userId, pin }));
    }

    return NextResponse.json({ error: '无效的操作请求' }, { status: 400 });
  } catch (err: any) {
    console.error('Auth API Error:', err);
    return NextResponse.json(
      { error: err.message || '登录验证失败' },
      { status: typeof err?.status === 'number' ? err.status : 500 }
    );
  }
}

// DELETE: Logout
export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const scope = searchParams.get('scope');

  const response = NextResponse.json({ success: true });

  const memberOpts = getSessionCookieOptions(req);
  response.cookies.set(memberOpts.name, '', { ...memberOpts, maxAge: 0 });

  if (scope === 'all') {
    const gateOpts = getGateCookieOptions(req);
    response.cookies.set(gateOpts.name, '', { ...gateOpts, maxAge: 0 });
  }

  return response;
}
