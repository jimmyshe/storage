import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import { getUserById } from './config';
import { User } from '@/types';

const SECRET_KEY = process.env.JWT_SECRET || 'home-inventory-family-secret-key-2026';
const encodedSecret = new TextEncoder().encode(SECRET_KEY);
const COOKIE_NAME = 'family_session';
const TOKEN_EXPIRY = '30d'; // 30 days session for family members

export async function createSessionToken(user: User): Promise<string> {
  return new SignJWT({
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatar: user.avatar,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(TOKEN_EXPIRY)
    .sign(encodedSecret);
}

export async function verifySessionToken(token: string): Promise<User | null> {
  try {
    const { payload } = await jwtVerify(token, encodedSecret);
    const userId = payload.id as string;
    const user = getUserById(userId);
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

export async function getCurrentUser(): Promise<User | null> {
  try {
    const cookieStore = cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!token) return null;
    return await verifySessionToken(token);
  } catch {
    return null;
  }
}

export function getSessionCookieOptions() {
  return {
    name: COOKIE_NAME,
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === 'true', // Allow HTTP on local home LAN
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 30 * 24 * 60 * 60, // 30 days
  };
}
