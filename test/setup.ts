import { env } from 'cloudflare:workers';
import { beforeAll } from 'vitest';

// Vite 在打包时内联迁移 SQL(workerd 内没有真实文件系统)
const migrations = import.meta.glob('../drizzle/migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
});

beforeAll(async () => {
  // 存储按测试文件隔离,每个文件拿到全新 D1;在此应用全部迁移
  for (const key of Object.keys(migrations).sort()) {
    const sql = migrations[key] as string;
    for (const stmt of sql.split('--> statement-breakpoint')) {
      // miniflare 的 D1 exec 会在换行处截断语句,先折叠成单行
      const trimmed = stmt.replace(/\s*\n\s*/g, ' ').trim();
      if (trimmed) await env.DB.exec(trimmed);
    }
  }

  // getCfEnv() 的 dev/test 回退路径从 globalThis 读取绑定
  (globalThis as any).DB = env.DB;
  (globalThis as any).BUCKET = env.BUCKET;
});
