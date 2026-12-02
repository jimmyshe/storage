import { getCloudflareContext } from '@opennextjs/cloudflare';
import { drizzle } from 'drizzle-orm/d1';
import type { Ai, D1Database, R2Bucket } from '@cloudflare/workers-types';
import * as schema from '@/db/schema';
import { ApiError } from './errors';

export interface CloudflareEnv {
  DB: D1Database;
  BUCKET: R2Bucket;
  AI?: Pick<Ai, 'run'>;
  HOUSEHOLD_PASSWORD?: string;
  JWT_SECRET?: string;
  COOKIE_SECURE?: string;
  [key: string]: any;
}

export function getCfEnv(): CloudflareEnv {
  try {
    const ctx = getCloudflareContext();
    if (ctx && ctx.env) {
      return ctx.env as CloudflareEnv;
    }
  } catch (e) {
    // Ignore context error when outside edge request cycle
  }

  return {
    DB: (globalThis as any).DB,
    BUCKET: (globalThis as any).BUCKET,
    HOUSEHOLD_PASSWORD: process.env.HOUSEHOLD_PASSWORD,
    JWT_SECRET: process.env.JWT_SECRET,
    COOKIE_SECURE: process.env.COOKIE_SECURE,
  } as unknown as CloudflareEnv;
}

export function getDb() {
  const env = getCfEnv();
  if (!env.DB || typeof env.DB.prepare !== 'function') {
    throw new ApiError('数据库绑定 (DB) 不可用，请检查 Cloudflare D1 配置', 503);
  }
  return drizzle(env.DB, { schema });
}

export function getBucket(): R2Bucket {
  const env = getCfEnv();
  if (!env.BUCKET || typeof env.BUCKET.put !== 'function') {
    throw new ApiError('图片存储绑定 (BUCKET) 不可用，请检查 Cloudflare R2 配置', 503);
  }
  return env.BUCKET;
}
