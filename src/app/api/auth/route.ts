import { NextRequest, NextResponse } from 'next/server';
import {
  ApiError,
  getCurrentUser,
  getGateCookieOptions,
  getSessionCookieOptions,
  isGatePassed,
  listMembers,
  withApiError,
} from '@/lib/auth';
import { attemptGateAccess, attemptMemberLogin, AuthFlowResult } from '@/lib/authFlow';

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

// GET: Check gate status. If gate is passed, return public member list and current user.
export const GET = withApiError(async (req) => {
  const gatePassed = await isGatePassed(req);

  if (!gatePassed) {
    return {
      gatePassed: false,
      users: [],
      currentUser: null,
    };
  }

  const [users, currentUser] = await Promise.all([listMembers(), getCurrentUser(req)]);

  return {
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
  };
});

// POST: (1) Household Gate Authentication or (2) Member Login — 编排见 lib/authFlow.ts
export const POST = withApiError(async (req) => {
  const body = (await req.json()) as any;
  const { action, householdPassword, rememberDevice, userId, pin } = body;

  if (action === 'gate' || householdPassword !== undefined) {
    return respond(req, await attemptGateAccess(req, { householdPassword, rememberDevice }));
  }

  if (action === 'member' || userId !== undefined) {
    return respond(req, await attemptMemberLogin(req, { userId, pin }));
  }

  throw new ApiError('无效的操作请求', 400);
});

// DELETE: Logout
export const DELETE = withApiError(async (req) => {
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
});
