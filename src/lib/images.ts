import { and, like, ne, or } from 'drizzle-orm';
import type { R2ObjectBody } from '@cloudflare/workers-types';
import * as schema from '@/db/schema';
import { getBucket, getCfEnv, getDb } from './cf';
import { ApiError } from './errors';
import { generateClientEntityId } from './utils';

/**
 * 图片生命周期 (Image Lifecycle)
 *
 * 全库唯一拥有 R2 图片「校验上传 → 安全读取 → 孤儿清理」规则的 module。
 * 路由层仅做 HTTP 适配;key 生成、安全位图白名单、体积上限与 D1 引用扫描
 * 全部收口在此 seam 内部。
 */

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const UNSUPPORTED_IMAGE_MSG = '仅支持 JPG、PNG、WebP、GIF、AVIF 格式图片';

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
};

const ALLOWED_EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
};

export interface StoredImageObject {
  body: R2ObjectBody['body'];
  size: number;
  contentType: string;
  etag: string;
  safeInline: boolean;
}

function normalizeMime(raw?: string | null): string {
  if (!raw) return '';
  const base = raw.split(';')[0].trim().toLowerCase();
  return base === 'image/jpg' ? 'image/jpeg' : base;
}

function extractExt(name?: string | null): string {
  const match = (name || '').match(/(\.[a-zA-Z0-9]+)$/);
  return match ? match[1].toLowerCase() : '';
}

function resolveUploadMedia(file: File): { contentType: string; ext: string } {
  const mime = normalizeMime(file.type);
  const ext = extractExt(file.name);

  if (mime === 'image/svg+xml') {
    throw new ApiError(UNSUPPORTED_IMAGE_MSG, 400);
  }

  if (mime && mime !== 'application/octet-stream') {
    const mappedExt = ALLOWED_MIME_TO_EXT[mime];
    if (!mappedExt) {
      throw new ApiError(UNSUPPORTED_IMAGE_MSG, 400);
    }
    return { contentType: mime, ext: mappedExt };
  }

  const fallbackMime = ALLOWED_EXT_TO_MIME[ext];
  if (!fallbackMime) {
    throw new ApiError(UNSUPPORTED_IMAGE_MSG, 400);
  }
  return { contentType: fallbackMime, ext: ALLOWED_MIME_TO_EXT[fallbackMime] };
}

function isSafeImageKey(key: string): boolean {
  if (!key || key === '.' || key === '..') return false;
  if (key.includes('/') || key.includes('\\') || key.includes('..')) return false;
  if (/[\x00-\x1f]/.test(key)) return false;
  return true;
}

function sanitizeRouteFilename(filename: string): string | null {
  if (!filename || typeof filename !== 'string') return null;
  try {
    const decoded = decodeURIComponent(filename.trim());
    return isSafeImageKey(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

function extractImageKey(imagePathOrUrl: string): string | null {
  if (!imagePathOrUrl || typeof imagePathOrUrl !== 'string') return null;
  try {
    const clean = imagePathOrUrl.split('?')[0].split('#')[0].trim();
    if (!clean) return null;

    const decoded = decodeURIComponent(clean);
    const parts = decoded.split(/[/\\]/);
    const lastPart = parts[parts.length - 1]?.trim();

    return lastPart && isSafeImageKey(lastPart) ? lastPart : null;
  } catch {
    return null;
  }
}

/** 校验并存储上传图片到 R2,返回代理访问 URL 列表 */
export async function storeImages(files: File[]): Promise<{ urls: string[]; url: string }> {
  if (!files || files.length === 0) {
    throw new ApiError('未选择任何图片', 400);
  }

  const bucket = getBucket();

  // 先全量校验再写入 R2,避免多图批次中后一张非法时留下孤儿文件
  const prepared: Array<{ key: string; bytes: ArrayBuffer; contentType: string }> = [];
  for (const file of files) {
    const { contentType, ext } = resolveUploadMedia(file);
    const bytes = await file.arrayBuffer();
    if (bytes.byteLength === 0) {
      throw new ApiError('图片文件为空', 400);
    }
    if (bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new ApiError('单张图片不能超过 10MB', 400);
    }
    const key = `${generateClientEntityId('img')}${ext}`;
    prepared.push({ key, bytes, contentType });
  }

  const urls: string[] = [];
  for (const item of prepared) {
    await bucket.put(item.key, item.bytes, {
      httpMetadata: { contentType: item.contentType },
    });
    urls.push(`/api/images/${item.key}`);
  }

  return { urls, url: urls[0] };
}

/** 从 R2 读取图片并执行安全 MIME 判定(禁止内联输出 SVG 等非白名单类型) */
export async function readImage(filename: string): Promise<StoredImageObject> {
  const safeKey = sanitizeRouteFilename(filename);
  if (!safeKey) {
    throw new ApiError('Invalid filename', 400);
  }

  const bucket = getBucket();
  const object = await bucket.get(safeKey);
  if (!object) {
    throw new ApiError('Image not found', 404);
  }

  const metaMime = normalizeMime(object.httpMetadata?.contentType);
  let resolvedMime = '';
  if (metaMime && metaMime !== 'application/octet-stream') {
    resolvedMime = ALLOWED_MIME_TO_EXT[metaMime] ? metaMime : '';
  } else {
    resolvedMime = ALLOWED_EXT_TO_MIME[extractExt(safeKey)] || '';
  }

  const safeInline = Boolean(resolvedMime);
  return {
    body: object.body,
    size: object.size,
    contentType: safeInline ? resolvedMime : 'application/octet-stream',
    etag: object.httpEtag,
    safeInline,
  };
}

async function findOrphanedKeys(keys: string[], excludeItemId?: string): Promise<string[]> {
  const db = getDb();
  const likeClauses = keys.map((k) => like(schema.items.images, `%${k}%`));
  const matchFilter = likeClauses.length === 1 ? likeClauses[0] : or(...likeClauses);
  const whereClause = excludeItemId
    ? and(ne(schema.items.id, excludeItemId), matchFilter)
    : matchFilter;

  const matchingItems = await db
    .select({ images: schema.items.images })
    .from(schema.items)
    .where(whereClause)
    .all();

  const referenced = new Set<string>();
  for (const item of matchingItems) {
    try {
      const parsed: string[] = JSON.parse(item.images || '[]');
      for (const img of parsed) {
        const key = extractImageKey(img);
        if (key) referenced.add(key);
      }
    } catch {
      // 忽略损坏 JSON,保守不将其当作有效引用
    }
  }

  return keys.filter((k) => !referenced.has(k));
}

async function deleteR2Keys(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const env = getCfEnv();
  if (!env.BUCKET || typeof env.BUCKET.delete !== 'function') {
    console.warn('R2 BUCKET binding not available, skipping image deletion (best-effort cleanup)');
    return;
  }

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

/**
 * 提交后清理:删除候选图中不再被任何其他物品引用的 R2 图片。
 * 尽力而为——清理失败仅记录日志,不影响已提交的主流程。
 */
export async function purgeUnreferencedImages(
  candidateImages: string[],
  excludeItemId?: string
): Promise<void> {
  if (!candidateImages || candidateImages.length === 0) return;

  const uniqueKeys = Array.from(
    new Set(
      candidateImages.map((img) => extractImageKey(img)).filter((k): k is string => Boolean(k))
    )
  );
  if (uniqueKeys.length === 0) return;

  try {
    const orphaned = await findOrphanedKeys(uniqueKeys, excludeItemId);
    if (orphaned.length > 0) {
      await deleteR2Keys(orphaned);
    }
  } catch (err) {
    console.error('Failed to clean up orphaned R2 images:', err);
  }
}
