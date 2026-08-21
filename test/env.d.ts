declare module 'cloudflare:workers' {
  import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
  export const env: { DB: D1Database; BUCKET: R2Bucket };
}

interface ImportMeta {
  glob(
    pattern: string,
    options: { query: string; import: string; eager: true }
  ): Record<string, unknown>;
}
