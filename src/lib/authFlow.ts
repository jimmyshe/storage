import { eq } from 'drizzle-orm';
import * as schema from '@/db/schema';
import { getDb } from './cf';
import {
  checkRateLimit,
  recordFailedAttempt,
  resetRateLimit,
  delayJitter,
  RecordAttemptResult,
} from './rateLimit';
import { createGateToken, verifyHouseholdPassword } from './gate';
import { createSessionToken, getClientIp, isGatePassed } from './auth';
import { User } from '@/types';

async function verifyMemberPin(userId: string, pin: string): Promise<User | null> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .all();

  const row = rows[0];
  if (!row) return null;

  if (!row.pin || row.pin.trim() === '' || row.pin.trim() === pin.trim()) {
    return {
      id: row.id,
      username: row.username,
      displayName: row.displayName,
      avatar: row.avatar,
    };
  }
  return null;
}

/**
 * 登录编排 (Auth Flow)
 *
 * 门禁验证与成员登录共用的认证流骨架:限流检查 → 反 timing 抖动 →
 * 凭证校验 → 失败计数/锁定、成功重置 + 签发 token。限流语义 fail closed,
 * D1 故障以 ApiError(503) 向上抛。module 不碰 Next——路由层负责
 * NextResponse 映射与 cookie 写入。
 */

export interface AuthFlowFailure {
  ok: false;
  status: number;
  body: Record<string, unknown>;
}

export interface AuthFlowGateSuccess {
  ok: true;
  kind: 'gate';
  remember: boolean;
  token: string;
  body: Record<string, unknown>;
}

export interface AuthFlowMemberSuccess {
  ok: true;
  kind: 'member';
  token: string;
  body: Record<string, unknown>;
}

export type AuthFlowResult = AuthFlowFailure | AuthFlowGateSuccess | AuthFlowMemberSuccess;

interface LimitKey {
  key: string;
  maxAttempts: number;
}

interface LimitedAttemptParams {
  /** 按优先级排列;命中第一个不允许的即拒绝 */
  checkKeys: LimitKey[];
  /** 凭证校验失败时逐key计数,消息取第一个key的结果 */
  recordKeys: (LimitKey & { lockMinutes: number })[];
  /** 凭证校验成功后重置的key(重置失败仅记录日志,不阻断登录) */
  resetKeys: string[];
  jitter: [minMs: number, maxMs: number];
  lockedMessage: (retryAfterSeconds: number) => string;
  justLockedMessage: string;
  invalidMessage: (remainingAttempts: number) => string;
  verify: () => Promise<boolean>;
}

async function runLimitedAttempt(
  params: LimitedAttemptParams
): Promise<AuthFlowFailure | { ok: true }> {
  for (const { key, maxAttempts } of params.checkKeys) {
    const limit = await checkRateLimit(key, maxAttempts);
    if (!limit.allowed) {
      const retryAfterSeconds = limit.retryAfterSeconds || 900;
      return {
        ok: false,
        status: 429,
        body: {
          error: params.lockedMessage(retryAfterSeconds),
          locked: true,
          retryAfterSeconds,
        },
      };
    }
  }

  await delayJitter(params.jitter[0], params.jitter[1]);

  if (await params.verify()) {
    // 登录已成功,限流重置失败不阻断主流程,仅记录日志
    await Promise.all(
      params.resetKeys.map((key) =>
        resetRateLimit(key).catch((err) => console.error(`resetRateLimit(${key}) failed:`, err))
      )
    );
    return { ok: true };
  }

  let primary: RecordAttemptResult | undefined;
  for (const { key, maxAttempts, lockMinutes } of params.recordKeys) {
    const result = await recordFailedAttempt(key, maxAttempts, lockMinutes);
    if (!primary) primary = result;
  }
  const result = primary!;

  if (result.locked) {
    return {
      ok: false,
      status: 429,
      body: {
        error: params.justLockedMessage,
        locked: true,
        retryAfterSeconds: result.retryAfterSeconds,
      },
    };
  }
  return {
    ok: false,
    status: 401,
    body: {
      error: params.invalidMessage(result.remainingAttempts),
      remainingAttempts: result.remainingAttempts,
    },
  };
}

/** 场景一:家庭门禁验证 */
export async function attemptGateAccess(
  req: Request,
  input: { householdPassword?: string; rememberDevice?: boolean }
): Promise<AuthFlowResult> {
  const ip = getClientIp(req);
  const ipKey = `ip:${ip}:gate`;
  const globalKey = 'gate:global';

  const attempt = await runLimitedAttempt({
    checkKeys: [
      { key: ipKey, maxAttempts: 5 },
      { key: globalKey, maxAttempts: 20 },
    ],
    recordKeys: [
      { key: ipKey, maxAttempts: 5, lockMinutes: 15 },
      { key: globalKey, maxAttempts: 20, lockMinutes: 15 },
    ],
    resetKeys: [ipKey],
    jitter: [300, 450],
    lockedMessage: (retry) =>
      `门禁密码输错次数过多，已被临时锁定，请在 ${Math.ceil(retry / 60)} 分钟后再试`,
    justLockedMessage: '门禁密码连续输错 5 次，已被锁定 15 分钟',
    invalidMessage: (remaining) => `家庭门禁口令错误，还剩 ${remaining} 次机会`,
    verify: async () => verifyHouseholdPassword(input.householdPassword || ''),
  });
  if (!attempt.ok) return attempt;

  const remember = input.rememberDevice !== false;
  const token = await createGateToken(remember);
  return { ok: true, kind: 'gate', remember, token, body: { success: true, gatePassed: true } };
}

/** 场景二:操作成员登录(须先通过门禁) */
export async function attemptMemberLogin(
  req: Request,
  input: { userId?: string; pin?: string }
): Promise<AuthFlowResult> {
  if (!(await isGatePassed(req))) {
    return { ok: false, status: 401, body: { error: '请先完成家庭门禁验证', gatePassed: false } };
  }

  const { userId } = input;
  if (!userId) {
    return { ok: false, status: 400, body: { error: '请选择家庭成员' } };
  }

  const ip = getClientIp(req);
  const userKey = `user:${userId}`;
  const ipKey = `ip:${ip}:member`;

  let verifiedUser: User | null = null;
  const attempt = await runLimitedAttempt({
    checkKeys: [
      { key: userKey, maxAttempts: 5 },
      { key: ipKey, maxAttempts: 10 },
    ],
    recordKeys: [
      { key: userKey, maxAttempts: 5, lockMinutes: 15 },
      { key: ipKey, maxAttempts: 10, lockMinutes: 15 },
    ],
    resetKeys: [userKey, ipKey],
    jitter: [250, 400],
    lockedMessage: (retry) =>
      `PIN 码输错次数过多，已被临时锁定，请在 ${Math.ceil(retry / 60)} 分钟后再试`,
    justLockedMessage: 'PIN 码连续输错 5 次，已被锁定 15 分钟',
    invalidMessage: (remaining) => `PIN 码错误，还剩 ${remaining} 次机会`,
    verify: async () => {
      verifiedUser = await verifyMemberPin(userId, input.pin || '');
      return Boolean(verifiedUser);
    },
  });
  if (!attempt.ok) return attempt;

  const user = verifiedUser!;
  const token = await createSessionToken(user);
  return {
    ok: true,
    kind: 'member',
    token,
    body: {
      success: true,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        avatar: user.avatar,
      },
    },
  };
}
