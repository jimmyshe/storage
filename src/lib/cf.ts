import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { D1Database, R2Bucket } from '@cloudflare/workers-types';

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

export function extractImageKey(imagePathOrUrl: string): string | null {
  if (!imagePathOrUrl || typeof imagePathOrUrl !== 'string') return null;

  try {
    // Strip query string and hash
    const clean = imagePathOrUrl.split('?')[0].split('#')[0].trim();
    if (!clean) return null;

    // Decode URI components safely
    const decoded = decodeURIComponent(clean);

    // Extract the final segment after the last '/' or '\'
    const parts = decoded.split(/[/\\]/);
    const lastPart = parts[parts.length - 1]?.trim();

    if (!lastPart || lastPart === '.' || lastPart === '..') return null;

    // Disallow path separators or directory traversal characters
    if (lastPart.includes('/') || lastPart.includes('\\') || lastPart.includes('..')) {
      return null;
    }

    return lastPart;
  } catch {
    return null;
  }
}

export async function deleteR2Images(images: (string | null | undefined)[]): Promise<void> {
  if (!images || images.length === 0) return;
  const env = getCfEnv();
  if (!env.BUCKET || typeof env.BUCKET.delete !== 'function') {
    return;
  }

  const keys = Array.from(
    new Set(
      images
        .map((img) => (img ? extractImageKey(img) : null))
        .filter((k): k is string => Boolean(k))
    )
  );

  if (keys.length === 0) return;

  await Promise.all(
    keys.map(async (key) => {
      try {
        await env.BUCKET.delete(key);
      } catch (err) {
        console.error(`Failed to delete R2 image ${key}:`, err);
      }
    })
  );
}

