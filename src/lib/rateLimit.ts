import { getDb } from './db';
import { authRateLimits } from '@/db/schema';
import { eq } from 'drizzle-orm';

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

export async function checkRateLimit(key: string, maxAttempts = 5): Promise<RateLimitCheckResult> {
  try {
    const db = getDb();
    const rows = await db.select().from(authRateLimits).where(eq(authRateLimits.key, key)).all();
    const row = rows[0];

    if (!row) {
      return { allowed: true, remainingAttempts: maxAttempts };
    }

    const now = Date.now();
    if (row.lockedUntil) {
      const lockedUntilTime = new Date(row.lockedUntil).getTime();
      if (lockedUntilTime > now) {
        const retryAfterSeconds = Math.max(1, Math.ceil((lockedUntilTime - now) / 1000));
        return {
          allowed: false,
          remainingAttempts: 0,
          retryAfterSeconds,
          lockedUntil: row.lockedUntil,
        };
      } else {
        // Lock expired, reset rate limit
        await resetRateLimit(key);
        return { allowed: true, remainingAttempts: maxAttempts };
      }
    }

    const failCount = Number(row.failCount || 0);
    const remaining = Math.max(0, maxAttempts - failCount);
    return {
      allowed: remaining > 0,
      remainingAttempts: remaining,
    };
  } catch (err) {
    console.error('checkRateLimit error:', err);
    return { allowed: true, remainingAttempts: maxAttempts };
  }
}

export async function recordFailedAttempt(
  key: string,
  maxAttempts = 5,
  lockDurationMinutes = 15
): Promise<RecordAttemptResult> {
  try {
    const db = getDb();
    const nowStr = new Date().toISOString();
    const rows = await db.select().from(authRateLimits).where(eq(authRateLimits.key, key)).all();
    const row = rows[0];

    let newFailCount = 1;
    if (row) {
      newFailCount = Number(row.failCount || 0) + 1;
    }

    if (newFailCount >= maxAttempts) {
      const lockedUntilDate = new Date(Date.now() + lockDurationMinutes * 60 * 1000);
      const lockedUntil = lockedUntilDate.toISOString();

      await db
        .insert(authRateLimits)
        .values({
          key,
          failCount: newFailCount,
          lockedUntil,
          updatedAt: nowStr,
        })
        .onConflictDoUpdate({
          target: authRateLimits.key,
          set: {
            failCount: newFailCount,
            lockedUntil,
            updatedAt: nowStr,
          },
        });

      return {
        locked: true,
        remainingAttempts: 0,
        retryAfterSeconds: lockDurationMinutes * 60,
        lockedUntil,
      };
    } else {
      await db
        .insert(authRateLimits)
        .values({
          key,
          failCount: newFailCount,
          lockedUntil: null,
          updatedAt: nowStr,
        })
        .onConflictDoUpdate({
          target: authRateLimits.key,
          set: {
            failCount: newFailCount,
            lockedUntil: null,
            updatedAt: nowStr,
          },
        });

      return {
        locked: false,
        remainingAttempts: Math.max(0, maxAttempts - newFailCount),
      };
    }
  } catch (err) {
    console.error('recordFailedAttempt error:', err);
    return {
      locked: false,
      remainingAttempts: 1,
    };
  }
}

export async function resetRateLimit(key: string): Promise<void> {
  try {
    const db = getDb();
    await db.delete(authRateLimits).where(eq(authRateLimits.key, key));
  } catch (err) {
    console.error('Failed to reset rate limit:', err);
  }
}

export async function delayJitter(minMs = 300, maxMs = 500): Promise<void> {
  const ms = minMs + Math.floor(Math.random() * (maxMs - minMs));
  return new Promise((resolve) => setTimeout(resolve, ms));
}
