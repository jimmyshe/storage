import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { drizzle } from 'drizzle-orm/d1';
import * as schema from '@/db/schema';
import { purgeUnreferencedImages, readImage, storeImages } from '@/lib/images';

const db = () => drizzle(env.DB, { schema });

async function clearBucket() {
  const listed = await env.BUCKET.list();
  if (listed.objects.length > 0) {
    await Promise.all(listed.objects.map((o) => env.BUCKET.delete(o.key)));
  }
}

async function seedItem(id: string, images: string[]) {
  const now = new Date().toISOString();
  await db()
    .insert(schema.items)
    .values({
      id,
      name: '测试物品',
      categoryId: 'cat1',
      locationId: 'loc1',
      quantity: 1,
      unit: '件',
      images: JSON.stringify(images),
      status: 'ACTIVE',
      createdBy: 'u1',
      createdAt: now,
      updatedAt: now,
    });
}

function keyFromUrl(url: string): string {
  return url.replace('/api/images/', '');
}

beforeEach(async () => {
  await env.DB.exec('DELETE FROM items');
  await env.DB.exec('DELETE FROM categories');
  await env.DB.exec('DELETE FROM locations');

  await db()
    .insert(schema.categories)
    .values({ id: 'cat1', name: '食品', icon: '🍎', color: '#f00', sortOrder: 1 });
  await db()
    .insert(schema.locations)
    .values({ id: 'loc1', name: '厨房', parentId: null, icon: '🍳', sortOrder: 1 });
});

afterEach(async () => {
  await clearBucket();
});

describe('上传与读取 (storeImages / readImage)', () => {
  it('存入 JPEG 与 PNG 后返回规范 URL，并可通过 readImage 原样读回', async () => {
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 4, 5, 6]);
    const files = [
      new File([jpegBytes], 'milk.jpg', { type: 'image/jpeg' }),
      new File([pngBytes], 'label.png', { type: 'image/png' }),
    ];

    const result = await storeImages(files);

    expect(result.urls).toHaveLength(2);
    expect(result.url).toBe(result.urls[0]);
    expect(result.urls[0]).toMatch(/^\/api\/images\/img_.*\.jpg$/);
    expect(result.urls[1]).toMatch(/^\/api\/images\/img_.*\.png$/);

    const img0 = await readImage(keyFromUrl(result.urls[0]));
    expect(img0.contentType).toBe('image/jpeg');
    expect(img0.safeInline).toBe(true);
    expect(img0.etag).toBeTruthy();
    const readBuf0 = new Uint8Array(
      await new Response(img0.body as unknown as BodyInit).arrayBuffer()
    );
    expect(Array.from(readBuf0)).toEqual(Array.from(jpegBytes));

    const img1 = await readImage(keyFromUrl(result.urls[1]));
    expect(img1.contentType).toBe('image/png');
    expect(img1.safeInline).toBe(true);
    const readBuf1 = new Uint8Array(
      await new Response(img1.body as unknown as BodyInit).arrayBuffer()
    );
    expect(Array.from(readBuf1)).toEqual(Array.from(pngBytes));
  });

  it('MIME 优先策略：前端压缩后的 JPEG (.HEIC 文件名) 存为 .jpg；空 MIME 按安全扩展名兜底', async () => {
    const res = await storeImages([
      new File([new Uint8Array([1, 2, 3])], 'IMG_001.HEIC', { type: 'image/jpeg' }),
      new File([new Uint8Array([4, 5, 6])], 'photo.webp', { type: '' }),
    ]);

    expect(res.urls[0]).toMatch(/\.jpg$/);
    expect(res.urls[1]).toMatch(/\.webp$/);

    const first = await readImage(keyFromUrl(res.urls[0]));
    expect(first.contentType).toBe('image/jpeg');
    await new Response(first.body as unknown as BodyInit).arrayBuffer();

    const second = await readImage(keyFromUrl(res.urls[1]));
    expect(second.contentType).toBe('image/webp');
    await new Response(second.body as unknown as BodyInit).arrayBuffer();
  });

  it('拦截空列表、空文件、SVG、非图片类型与超过 10MB 文件，多图批次原子失败不留孤儿', async () => {
    await expect(storeImages([])).rejects.toMatchObject({ status: 400, message: '未选择任何图片' });

    await expect(
      storeImages([new File([], 'empty.jpg', { type: 'image/jpeg' })])
    ).rejects.toMatchObject({ status: 400, message: '图片文件为空' });

    await expect(
      storeImages([new File(['<svg/>'], 'xss.svg', { type: 'image/svg+xml' })])
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      storeImages([new File(['<svg/>'], 'xss.svg', { type: '' })])
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      storeImages([new File(['<h1>hi</h1>'], 'page.html', { type: 'text/html' })])
    ).rejects.toMatchObject({ status: 400 });

    const oversized = new Uint8Array(10 * 1024 * 1024 + 1);
    await expect(
      storeImages([new File([oversized], 'huge.jpg', { type: 'image/jpeg' })])
    ).rejects.toMatchObject({ status: 400, message: '单张图片不能超过 10MB' });

    // 多图批次中混入一张 .svg：整批拒绝且 R2 保持 0 对象
    await expect(
      storeImages([
        new File([new Uint8Array([1, 2, 3])], 'ok.jpg', { type: 'image/jpeg' }),
        new File(['<svg/>'], 'bad.svg', { type: 'image/svg+xml' }),
      ])
    ).rejects.toMatchObject({ status: 400 });
    expect((await env.BUCKET.list()).objects).toHaveLength(0);
  });

  it('BUCKET 绑定缺失时上传报 503 ApiError', async () => {
    const original = (globalThis as any).BUCKET;
    (globalThis as any).BUCKET = undefined;
    try {
      await expect(
        storeImages([new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' })])
      ).rejects.toMatchObject({ status: 503 });
    } finally {
      (globalThis as any).BUCKET = original;
    }
  });
});

describe('读取安全与错误处理 (readImage)', () => {
  it('拒绝路径遍历、斜杠、空字符串并返回 400；缺失 key 返回 404', async () => {
    for (const bad of ['../secret.jpg', 'dir/a.jpg', '..%2Fsecret.jpg', '..', '']) {
      await expect(readImage(bad)).rejects.toMatchObject({ status: 400 });
    }

    await expect(readImage('not_exists.jpg')).rejects.toMatchObject({ status: 404 });
  });

  it('历史遗留 SVG 对象降级为 application/octet-stream 与 safeInline=false', async () => {
    await env.BUCKET.put('legacy.svg', '<svg><script>alert(1)</script></svg>', {
      httpMetadata: { contentType: 'image/svg+xml' },
    });

    const image = await readImage('legacy.svg');
    expect(image.contentType).toBe('application/octet-stream');
    expect(image.safeInline).toBe(false);
    await new Response(image.body as unknown as BodyInit).text();
  });
});

describe('孤儿清理 (purgeUnreferencedImages)', () => {
  it('单次查询精准清理无引用与被排除物品的图片，保留其他物品共用图与前缀相似图', async () => {
    await env.BUCKET.put('img_shared.jpg', 'shared');
    await env.BUCKET.put('img_only_excluded.jpg', 'excluded');
    await env.BUCKET.put('img_unreferenced.jpg', 'unreferenced');
    await env.BUCKET.put('img_ref_1.jpg', 'prefix-victim');
    await env.BUCKET.put('img_ref_10.jpg', 'prefix-holder');

    await seedItem('item_excluded', ['/api/images/img_shared.jpg', '/api/images/img_only_excluded.jpg']);
    await seedItem('item_keeper', ['/api/images/img_shared.jpg', '/api/images/img_ref_10.jpg']);

    await purgeUnreferencedImages(
      [
        '/api/images/img_shared.jpg',
        '/api/images/img_only_excluded.jpg',
        '/api/images/img_unreferenced.jpg',
        '/api/images/img_ref_1.jpg',
      ],
      'item_excluded'
    );

    expect(await env.BUCKET.get('img_only_excluded.jpg')).toBeNull();
    expect(await env.BUCKET.get('img_unreferenced.jpg')).toBeNull();
    expect(await env.BUCKET.get('img_ref_1.jpg')).toBeNull();

    const keptShared = await env.BUCKET.get('img_shared.jpg');
    expect(keptShared).not.toBeNull();
    await keptShared!.text();

    const keptPrefix = await env.BUCKET.get('img_ref_10.jpg');
    expect(keptPrefix).not.toBeNull();
    await keptPrefix!.text();
  });

  it('BUCKET 绑定缺失时尽力清理不抛出异常', async () => {
    const original = (globalThis as any).BUCKET;
    (globalThis as any).BUCKET = undefined;
    try {
      await expect(purgeUnreferencedImages(['/api/images/any.jpg'])).resolves.toBeUndefined();
    } finally {
      (globalThis as any).BUCKET = original;
    }
  });
});
