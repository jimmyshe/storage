import { NextRequest, NextResponse } from 'next/server';
import { getUsers, verifyUserPin, getUserById } from '@/lib/config';
import { createSessionToken, getCurrentUser, getSessionCookieOptions } from '@/lib/auth';

// GET: Returns list of public user profiles and current session user
export async function GET() {
  const users = getUsers().map((u) => ({
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    avatar: u.avatar,
    hasPin: Boolean(u.pin && u.pin.trim().length > 0),
  }));

  const currentUser = await getCurrentUser();

  return NextResponse.json({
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

// POST: Login with userId and PIN
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { userId, pin } = body;

    if (!userId) {
      return NextResponse.json({ error: '请选择家庭成员' }, { status: 400 });
    }

    const verifiedUser = verifyUserPin(userId, pin || '');
    if (!verifiedUser) {
      return NextResponse.json({ error: 'PIN 码错误，请重新输入' }, { status: 401 });
    }

    const token = await createSessionToken(verifiedUser);
    const response = NextResponse.json({
      success: true,
      user: {
        id: verifiedUser.id,
        username: verifiedUser.username,
        displayName: verifiedUser.displayName,
        avatar: verifiedUser.avatar,
      },
    });

    const cookieOpts = getSessionCookieOptions();
    response.cookies.set(cookieOpts.name, token, cookieOpts);

    return response;
  } catch (err: any) {
    return NextResponse.json({ error: err.message || '登录失败' }, { status: 500 });
  }
}

// DELETE: Logout
export async function DELETE() {
  const response = NextResponse.json({ success: true });
  const cookieOpts = getSessionCookieOptions();
  response.cookies.set(cookieOpts.name, '', { ...cookieOpts, maxAge: 0 });
  return response;
}
