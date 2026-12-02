import { env } from 'cloudflare:workers';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getMemberById, listMembers } from '@/lib/auth';
import { attemptGateAccess, attemptMemberLogin } from '@/lib/authFlow';
import { createGateToken, verifyGateToken, GATE_COOKIE_NAME } from '@/lib/gate';

// 每个测试用独立 IP,限流 key 天然隔离
let seq = 0;
const nextIp = () => `10.0.0.${++seq}`;

function fakeReq(ip: string, cookies: Record<string, string> = {}) {
  return {
    headers: new Headers({ 'x-forwarded-for': ip }),
    cookies: {
      get: (name: string) => (cookies[name] ? { value: cookies[name] } : undefined),
    },
    url: 'https://test.local/api/auth',
  } as any;
}

const ORIGINAL_PW = process.env.HOUSEHOLD_PASSWORD;
const ORIGINAL_SECRET = process.env.JWT_SECRET;

beforeAll(async () => {
  // 成员登录要走 D1 users 表(config.getUsers)
  await env.DB.exec(
    "INSERT OR REPLACE INTO users (id, username, display_name, pin, avatar, created_at) VALUES ('u_flow_test', 'flow', '流程测试', '1234', '👤', '2026-01-01T00:00:00.000Z')"
  );
});

beforeEach(() => {
  process.env.HOUSEHOLD_PASSWORD = 'test-gate-pw';
  process.env.JWT_SECRET = 'test-secret';
});

afterEach(() => {
  if (ORIGINAL_PW === undefined) delete process.env.HOUSEHOLD_PASSWORD;
  else process.env.HOUSEHOLD_PASSWORD = ORIGINAL_PW;
  if (ORIGINAL_SECRET === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = ORIGINAL_SECRET;
});

describe('attemptGateAccess', () => {
  it('口令正确 → 签发可验证的门禁 token,remember 默认为 true', async () => {
    const result = await attemptGateAccess(fakeReq(nextIp()), { householdPassword: 'test-gate-pw' });

    expect(result.ok).toBe(true);
    if (result.ok && result.kind === 'gate') {
      expect(result.body).toEqual({ success: true, gatePassed: true });
      expect(result.remember).toBe(true);
      expect(await verifyGateToken(result.token)).toBe(true);
    }
  });

  it('口令错误 → 401 且剩余次数经编排层落库递减', async () => {
    const ip = nextIp();
    const r1 = await attemptGateAccess(fakeReq(ip), { householdPassword: 'wrong' });
    expect(r1).toMatchObject({ ok: false, status: 401, body: { remainingAttempts: 4 } });

    const r2 = await attemptGateAccess(fakeReq(ip), { householdPassword: 'wrong' });
    expect(r2).toMatchObject({ ok: false, status: 401, body: { remainingAttempts: 3 } });
  });

  it('未配置 HOUSEHOLD_PASSWORD 时直接抛错 (fail fast),不回退默认口令', async () => {
    delete process.env.HOUSEHOLD_PASSWORD;
    await expect(
      attemptGateAccess(fakeReq(nextIp()), { householdPassword: 'family-secret' })
    ).rejects.toThrow('HOUSEHOLD_PASSWORD 未配置');
  });

  it('连续 5 次错误锁定 15 分钟,第 6 次直接被限流拦截', async () => {
    const ip = nextIp();
    for (let i = 0; i < 4; i++) {
      await attemptGateAccess(fakeReq(ip), { householdPassword: 'wrong' });
    }
    const r5 = await attemptGateAccess(fakeReq(ip), { householdPassword: 'wrong' });
    expect(r5).toMatchObject({
      ok: false,
      status: 429,
      body: { error: '门禁密码连续输错 5 次，已被锁定 15 分钟', locked: true },
    });

    // 即使口令正确,锁定期间也拒绝
    const r6 = await attemptGateAccess(fakeReq(ip), { householdPassword: 'test-gate-pw' });
    expect(r6.ok).toBe(false);
    if (!r6.ok) {
      expect(r6.status).toBe(429);
      expect(r6.body.locked).toBe(true);
    }
  });
});

describe('attemptMemberLogin', () => {
  it('未通过门禁 → 401 gatePassed:false', async () => {
    const result = await attemptMemberLogin(fakeReq(nextIp()), { userId: 'u_flow_test', pin: '1234' });
    expect(result).toMatchObject({ ok: false, status: 401, body: { gatePassed: false } });
  });

  it('门禁 + PIN 正确 → 签发成员会话并返回公开用户信息', async () => {
    const gateToken = await createGateToken(true);
    const req = fakeReq(nextIp(), { [GATE_COOKIE_NAME]: gateToken });

    const result = await attemptMemberLogin(req, { userId: 'u_flow_test', pin: '1234' });

    expect(result.ok).toBe(true);
    if (result.ok && result.kind === 'member') {
      expect(result.token).toBeTruthy();
      expect(result.body).toMatchObject({
        success: true,
        user: { id: 'u_flow_test', username: 'flow', displayName: '流程测试' },
      });
    }
  });

  it('PIN 错误 → 401 且剩余次数按成员档递减', async () => {
    const gateToken = await createGateToken(true);
    const req = fakeReq(nextIp(), { [GATE_COOKIE_NAME]: gateToken });

    const result = await attemptMemberLogin(req, { userId: 'u_flow_test', pin: '0000' });
    expect(result).toMatchObject({ ok: false, status: 401, body: { remainingAttempts: 4 } });
  });
});

describe('操作成员脱敏查询 (listMembers / getMemberById)', () => {
  it('listMembers 返回 PublicUser 且绝不泄露 pin 字段', async () => {
    const members = await listMembers();
    const target = members.find((m) => m.id === 'u_flow_test');

    expect(target).toEqual({
      id: 'u_flow_test',
      username: 'flow',
      displayName: '流程测试',
      avatar: '👤',
      hasPin: true,
    });
    expect('pin' in target!).toBe(false);
  });

  it('getMemberById 单行查询返回无 pin 的 User，不存在时返回 null', async () => {
    const found = await getMemberById('u_flow_test');
    expect(found).toEqual({
      id: 'u_flow_test',
      username: 'flow',
      displayName: '流程测试',
      avatar: '👤',
    });
    expect('pin' in found!).toBe(false);

    expect(await getMemberById('missing_member_id')).toBeNull();
  });
});
