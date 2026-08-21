import { and, like, ne } from 'drizzle-orm';
import * as schema from '@/db/schema';
import { getCfEnv, getDb } from './cf';

/**
 * 图片生命周期 (Image Lifecycle)
 *
 * 物品图片从 R2 引用到孤儿清理的完整规则都在此 module:
 * URL→key 解析、孤儿检测(D1 引用扫描)、R2 删除、提交后尽力清理。
 */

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
    console.warn('R2 BUCKET binding not available, skipping image deletion (best-effort cleanup)');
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

/**
 * Find images among candidate URLs/keys that are no longer referenced by any other item in D1.
 * If excludeItemId is provided, references on that specific item are ignored (useful during update/delete).
 */
export async function getOrphanedR2Images(
  candidateImages: string[],
  excludeItemId?: string
): Promise<string[]> {
  if (!candidateImages || candidateImages.length === 0) return [];

  const db = getDb();
  const orphaned: string[] = [];

  for (const candidate of candidateImages) {
    const key = extractImageKey(candidate);
    if (!key) continue;

    // Search D1 for any items whose images JSON contains this key/filename
    const matchingItems = await db
      .select({ id: schema.items.id, images: schema.items.images })
      .from(schema.items)
      .where(
        excludeItemId
          ? and(ne(schema.items.id, excludeItemId), like(schema.items.images, `%${key}%`))
          : like(schema.items.images, `%${key}%`)
      )
      .all();

    // Verify exact key presence in parsed JSON array
    const isStillReferenced = matchingItems.some((item) => {
      try {
        const parsed: string[] = JSON.parse(item.images || '[]');
        return parsed.some((img) => extractImageKey(img) === key);
      } catch {
        return false;
      }
    });

    if (!isStillReferenced) {
      orphaned.push(candidate);
    }
  }

  return orphaned;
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
  try {
    const orphaned = await getOrphanedR2Images(candidateImages, excludeItemId);
    if (orphaned.length > 0) {
      await deleteR2Images(orphaned);
    }
  } catch (err) {
    console.error('Failed to clean up orphaned R2 images:', err);
  }
}
