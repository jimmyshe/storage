// Cloudflare Workers Type Definitions
import type {
  Ai,
  D1Database as CfD1Database,
  R2Bucket as CfR2Bucket,
} from '@cloudflare/workers-types';

declare global {
  interface CloudflareEnv {
    DB: CfD1Database;
    BUCKET: CfR2Bucket;
    AI?: Pick<Ai, 'run'>;
    HOUSEHOLD_PASSWORD?: string;
    JWT_SECRET?: string;
    COOKIE_SECURE?: string;
  }
}
