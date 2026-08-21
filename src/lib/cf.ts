import { getCloudflareContext } from '@opennextjs/cloudflare';
import { drizzle } from 'drizzle-orm/d1';
import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import * as schema from '@/db/schema';

export interface CloudflareEnv {
  DB: D1Database;
  BUCKET: R2Bucket;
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
  return drizzle(env.DB, { schema });
}
