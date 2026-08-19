import { NextRequest, NextResponse } from 'next/server';
import { getUsers, verifyUserPin, verifyHouseholdPassword } from '@/lib/config';
import {
  createGateToken,
  createSessionToken,
  getCurrentUser,
  isGatePassed,
  getGateCookieOptions,
  getSessionCookieOptions,
  getClientIp,
} from '@/lib/auth';
import { checkRateLimit, recordFailedAttempt, resetRateLimit, delayJitter } from '@/lib/rateLimit';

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

  const users = getUsers().map((u) => ({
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

// POST: Handles (1) Household Gate Authentication or (2) Member Login
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const body = await req.json();
    const { action, householdPassword, rememberDevice, userId, pin } = body;

    // ----------------- Scenario 1: Household Gate Verification -----------------
    if (action === 'gate' || householdPassword !== undefined) {
      const ipKey = `ip:${ip}:gate`;
      const globalKey = 'gate:global';

      const ipLimit = checkRateLimit(ipKey, 5);
      const globalLimit = checkRateLimit(globalKey, 20);

      if (!ipLimit.allowed || !globalLimit.allowed) {
        const retryAfter = ipLimit.retryAfterSeconds || globalLimit.retryAfterSeconds || 900;
        return NextResponse.json(
          {
            error: `门禁密码输错次数过多，已被临时锁定，请在 ${Math.ceil(retryAfter / 60)} 分钟后再试`,
            locked: true,
            retryAfterSeconds: retryAfter,
          },
          { status: 429 }
        );
      }

      await delayJitter(300, 450);

      const isValid = verifyHouseholdPassword(householdPassword || '');
      if (!isValid) {
        const result = recordFailedAttempt(ipKey, 5, 15);
        recordFailedAttempt(globalKey, 20, 15);

        if (result.locked) {
          return NextResponse.json(
            {
              error: '门禁密码连续输错 5 次，已被锁定 15 分钟',
              locked: true,
              retryAfterSeconds: result.retryAfterSeconds,
            },
            { status: 429 }
          );
        }

        return NextResponse.json(
          {
            error: `家庭门禁口令错误，还剩 ${result.remainingAttempts} 次机会`,
            remainingAttempts: result.remainingAttempts,
          },
          { status: 401 }
        );
      }

      // Gate success! Reset rate limit and issue gate token
      resetRateLimit(ipKey);
      const remember = rememberDevice !== false;
      const gateToken = await createGateToken(remember);

      const response = NextResponse.json({
        success: true,
        gatePassed: true,
      });

      const gateCookieOpts = getGateCookieOptions(req, remember);
      response.cookies.set(gateCookieOpts.name, gateToken, gateCookieOpts);
      return response;
    }

    // ----------------- Scenario 2: Active Member Login -----------------
    if (action === 'member' || userId !== undefined) {
      // Must pass gate first!
      const gatePassed = await isGatePassed(req);
      if (!gatePassed) {
        return NextResponse.json(
          { error: '请先完成家庭门禁验证', gatePassed: false },
          { status: 401 }
        );
      }

      if (!userId) {
        return NextResponse.json({ error: '请选择家庭成员' }, { status: 400 });
      }

      const userKey = `user:${userId}`;
      const ipKey = `ip:${ip}:member`;

      const userLimit = checkRateLimit(userKey, 5);
      const ipLimit = checkRateLimit(ipKey, 10);

      if (!userLimit.allowed || !ipLimit.allowed) {
        const retryAfter = userLimit.retryAfterSeconds || ipLimit.retryAfterSeconds || 900;
        return NextResponse.json(
          {
            error: `PIN 码输错次数过多，已被临时锁定，请在 ${Math.ceil(retryAfter / 60)} 分钟后再试`,
            locked: true,
            retryAfterSeconds: retryAfter,
          },
          { status: 429 }
        );
      }

      await delayJitter(250, 400);

      const verifiedUser = verifyUserPin(userId, pin || '');
      if (!verifiedUser) {
        const result = recordFailedAttempt(userKey, 5, 15);
        recordFailedAttempt(ipKey, 10, 15);

        if (result.locked) {
          return NextResponse.json(
            {
              error: 'PIN 码连续输错 5 次，已被锁定 15 分钟',
              locked: true,
              retryAfterSeconds: result.retryAfterSeconds,
            },
            { status: 429 }
          );
        }

        return NextResponse.json(
          {
            error: `PIN 码错误，还剩 ${result.remainingAttempts} 次机会`,
            remainingAttempts: result.remainingAttempts,
          },
          { status: 401 }
        );
      }

      // Member login success! Reset rate limit and issue session token
      resetRateLimit(userKey);
      resetRateLimit(ipKey);

      const sessionToken = await createSessionToken(verifiedUser);
      const response = NextResponse.json({
        success: true,
        user: {
          id: verifiedUser.id,
          username: verifiedUser.username,
          displayName: verifiedUser.displayName,
          avatar: verifiedUser.avatar,
        },
      });

      const memberCookieOpts = getSessionCookieOptions(req);
      response.cookies.set(memberCookieOpts.name, sessionToken, memberCookieOpts);
      return response;
    }

    return NextResponse.json({ error: '无效的操作请求' }, { status: 400 });
  } catch (err: any) {
    console.error('Auth API Error:', err);
    return NextResponse.json({ error: err.message || '登录验证失败' }, { status: 500 });
  }
}

// DELETE: Logout
// If ?scope=all, clear both household_gate and family_session.
// Otherwise, clear only family_session (switching active member).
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
