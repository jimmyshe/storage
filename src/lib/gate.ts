import { SignJWT, jwtVerify } from 'jose';
import { getCfEnv } from './cf';

/**
 * 家庭门禁 (Household Gate) 口令校验与 token 签发/校验。
 * Edge-safe:只依赖 jose 与 cf,middleware、auth.ts 与 authFlow.ts 共用此 seam。
 */

export const GATE_COOKIE_NAME = 'household_gate';

export const GATE_EXPIRY_LONG = 90 * 24 * 60 * 60; // 90 days
export const GATE_EXPIRY_SESSION = 24 * 60 * 60; // 1 day

/**
 * 唯一的 JWT secret 解析入口。未配置时直接抛错 (fail fast)——
 * 宁可登录报错,也不回退到任何默认值裸奔。
 */
export function getJwtSecret(): Uint8Array {
  const env = getCfEnv();
  const secret = env.JWT_SECRET || process.env.JWT_SECRET;
  if (!secret || !secret.trim()) {
    throw new Error('JWT_SECRET 未配置:请通过 wrangler secret 或 .dev.vars 设置后再访问');
  }
  return new TextEncoder().encode(secret.trim());
}

/**
 * 家庭门禁口令。Fail fast:未配置时直接抛错——
 * 宁可登录报错,也不回退到任何默认口令裸奔(与 getJwtSecret 同原则)。
 */
export function getHouseholdPassword(): string {
  const env = getCfEnv();
  const password = env.HOUSEHOLD_PASSWORD || process.env.HOUSEHOLD_PASSWORD;
  if (!password || !password.trim()) {
    throw new Error('HOUSEHOLD_PASSWORD 未配置:请通过 wrangler secret 或 .dev.vars 设置后再访问');
  }
  return password.trim();
}

export function verifyHouseholdPassword(password: string): boolean {
  if (!password) return false;
  const expected = getHouseholdPassword();
  return password.trim() === expected;
}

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

/**
 * 校验门禁 token。secret 未配置或 token 无效一律返回 false (fail closed);
 * 配置错误的明确报错会在登录签发 (createGateToken) 时抛出。
 */
export async function verifyGateToken(token: string): Promise<boolean> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    return payload.role === 'household_member';
  } catch {
    return false;
  }
}
