import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as cf from '@/lib/cf';
import { createCategory } from '@/lib/db';
import { storeImages } from '@/lib/images';
import { recognizeItemPhotos } from '@/lib/photoRecognition';

afterEach(() => vi.restoreAllMocks());

describe('照片识别', () => {
  it('读取私有照片并返回已有分类及经过验证的到期日', async () => {
    const category = await createCategory({ name: '食品' });
    const { urls } = await storeImages([
      new File([new Uint8Array([1, 2, 3])], 'front.jpg', { type: 'image/jpeg' }),
      new File([new Uint8Array([4, 5, 6])], 'label.png', { type: 'image/png' }),
    ]);
    const run = vi.fn().mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              name: '示例牧场纯牛奶',
              categoryId: category.id,
              expiryText: '有效期至 2028.02.29',
            }),
          },
        },
      ],
    });
    vi.spyOn(cf, 'getCfEnv').mockReturnValue({
      DB: env.DB,
      BUCKET: env.BUCKET,
      AI: { run },
    } as cf.CloudflareEnv);

    await expect(recognizeItemPhotos(urls)).resolves.toEqual({
      name: '示例牧场纯牛奶',
      category: { id: category.id, name: '食品' },
      expiry: { date: '2028-02-29', text: '有效期至 2028.02.29' },
    });
    const content = run.mock.calls[0][1].messages[1].content;
    expect(content.slice(1)).toEqual([
      { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AQID' } },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,BAUG' } },
    ]);
    await expect(recognizeItemPhotos(['https://example.com/photo.jpg'])).rejects.toMatchObject({
      status: 400,
    });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it.each(['生产日期 2027-09-18', 'EXP 2027-02-29', '有效期至 09.18', '2027-09-18'])(
    '忽略无法确认的到期日 %s 及未知分类',
    async (expiryText) => {
      const { url } = await storeImages([
        new File([new Uint8Array([1, 2, 3])], 'label.jpg', { type: 'image/jpeg' }),
      ]);
      const run = vi.fn().mockResolvedValue({
        choices: [{ message: { content: JSON.stringify({ categoryId: 'invented', expiryText }) } }],
      });
      vi.spyOn(cf, 'getCfEnv').mockReturnValue({
        DB: env.DB,
        BUCKET: env.BUCKET,
        AI: { run },
      } as cf.CloudflareEnv);

      await expect(recognizeItemPhotos([url])).resolves.toEqual({
        name: null,
        category: null,
        expiry: null,
      });
    }
  );
});
