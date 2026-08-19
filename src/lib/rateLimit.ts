import { getDb } from './db';

export interface RateLimitCheckResult {
  allowed: boolean;
  remainingAttempts: number;
  retryAfterSeconds?: number;
  lockedUntil?: string;
}

export interface RecordAttemptResult {
  locked: boolean;
  remainingAttempts: number;
  retryAfterSeconds?: number;
  lockedUntil?: string;
}

export function checkRateLimit(key: string, maxAttempts = 5): RateLimitCheckResult {
  const db = getDb();
  const row = db.prepare('SELECT * FROM auth_rate_limits WHERE key = ?').get(key) as any;

  if (!row) {
    return { allowed: true, remainingAttempts: maxAttempts };
  }

  const now = Date.now();
  if (row.locked_until) {
    const lockedUntilTime = new Date(row.locked_until).getTime();
    if (lockedUntilTime > now) {
      const retryAfterSeconds = Math.max(1, Math.ceil((lockedUntilTime - now) / 1000));
      return {
        allowed: false,
        remainingAttempts: 0,
        retryAfterSeconds,
        lockedUntil: row.locked_until,
      };
    } else {
      // Lock expired, reset rate limit
      resetRateLimit(key);
      return { allowed: true, remainingAttempts: maxAttempts };
    }
  }

  const failCount = Number(row.fail_count || 0);
  const remaining = Math.max(0, maxAttempts - failCount);
  return {
    allowed: remaining > 0,
    remainingAttempts: remaining,
  };
}

export function recordFailedAttempt(
  key: string,
  maxAttempts = 5,
  lockDurationMinutes = 15
): RecordAttemptResult {
  const db = getDb();
  const nowStr = new Date().toISOString();
  const row = db.prepare('SELECT * FROM auth_rate_limits WHERE key = ?').get(key) as any;

  let newFailCount = 1;
  if (row) {
    newFailCount = Number(row.fail_count || 0) + 1;
  }

  if (newFailCount >= maxAttempts) {
    const lockedUntilDate = new Date(Date.now() + lockDurationMinutes * 60 * 1000);
    const lockedUntil = lockedUntilDate.toISOString();

    db.prepare(`
      INSERT INTO auth_rate_limits (key, fail_count, locked_until, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        fail_count = ?,
        locked_until = ?,
        updated_at = ?
    `).run(key, newFailCount, lockedUntil, nowStr, newFailCount, lockedUntil, nowStr);

    return {
      locked: true,
      remainingAttempts: 0,
      retryAfterSeconds: lockDurationMinutes * 60,
      lockedUntil,
    };
  } else {
    db.prepare(`
      INSERT INTO auth_rate_limits (key, fail_count, locked_until, updated_at)
      VALUES (?, ?, NULL, ?)
      ON CONFLICT(key) DO UPDATE SET
        fail_count = ?,
        locked_until = NULL,
        updated_at = ?
    `).run(key, newFailCount, nowStr, newFailCount, nowStr);

    return {
      locked: false,
      remainingAttempts: Math.max(0, maxAttempts - newFailCount),
    };
  }
}

export function resetRateLimit(key: string): void {
  try {
    const db = getDb();
    db.prepare('DELETE FROM auth_rate_limits WHERE key = ?').run(key);
  } catch (err) {
    console.error('Failed to reset rate limit:', err);
  }
}

export async function delayJitter(minMs = 300, maxMs = 500): Promise<void> {
  const ms = minMs + Math.floor(Math.random() * (maxMs - minMs));
  return new Promise((resolve) => setTimeout(resolve, ms));
}
