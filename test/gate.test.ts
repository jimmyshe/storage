import { afterEach, describe, expect, it } from 'vitest';
import { SignJWT } from 'jose';
import { createGateToken, getJwtSecret, verifyGateToken } from '@/lib/gate';

// getCfEnv() 的 test 回退路径从 process.env 读 JWT_SECRET
const ORIGINAL = process.env.JWT_SECRET;

afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = ORIGINAL;
});

async function signWith(secret: string, payload: Record<string, unknown>): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('1d')
    .sign(new TextEncoder().encode(secret));
}

describe('家庭门禁 (Household Gate)', () => {
  it('签发与校验 roundtrip', async () => {
    process.env.JWT_SECRET = 'test-secret';
    const token = await createGateToken(true);
    expect(await verifyGateToken(token)).toBe(true);
  });

  it('拒绝用其他 secret 签发的 token', async () => {
    process.env.JWT_SECRET = 'real-secret';
    const forged = await signWith('wrong-secret', { role: 'household_member' });
    expect(await verifyGateToken(forged)).toBe(false);
  });

  it('拒绝没有门禁 role 的 token', async () => {
    process.env.JWT_SECRET = 'test-secret';
    const token = await signWith('test-secret', { role: 'stranger' });
    expect(await verifyGateToken(token)).toBe(false);
  });

  it('未配置 JWT_SECRET 时签发直接抛错 (fail fast)', async () => {
    delete process.env.JWT_SECRET;
    expect(() => getJwtSecret()).toThrow('JWT_SECRET 未配置');
    await expect(createGateToken()).rejects.toThrow('JWT_SECRET 未配置');
  });

  it('未配置 JWT_SECRET 时校验一律拒绝 (fail closed)', async () => {
    delete process.env.JWT_SECRET;
    expect(await verifyGateToken('whatever')).toBe(false);
  });
});
