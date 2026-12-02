import { afterEach, describe, expect, it, vi } from 'vitest';
import { consume, discard, restock, revoke, toggleOpened } from '@/lib/stockActions';
import { HttpError } from '@/lib/transport';

// 每个测试用独立 itemId,避免模块级幂等键槽位串扰
let seq = 0;
const nextItemId = () => `item_test_${++seq}`;

function okResponse(body: unknown) {
  return { ok: true, json: async () => body } as Response;
}

function errResponse(message: string, status = 400) {
  return { ok: false, status, json: async () => ({ error: message }) } as Response;
}

function lastRequestBody(mock: ReturnType<typeof vi.fn>) {
  return JSON.parse(mock.mock.calls[mock.mock.calls.length - 1][1].body as string);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('stockActions', () => {
  it('consume 发送正确载荷并返回 logId', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ item: { id: 'x' }, logId: 'L1' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await consume({ itemId: nextItemId(), quantity: 1, reason: '快捷消耗 1 件' });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/stock/consume',
      expect.objectContaining({ method: 'POST' })
    );
    const body = lastRequestBody(fetchMock);
    expect(body).toMatchObject({ quantity: 1, type: 'CONSUME', reason: '快捷消耗 1 件' });
    expect(body.logId).toMatch(/^log_/);
    expect(result.logId).toBe('L1');
  });

  it('成功后幂等键轮换:下一次点击是新意图', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ item: {}, logId: 'L' }));
    vi.stubGlobal('fetch', fetchMock);
    const itemId = nextItemId();

    await consume({ itemId, quantity: 1 });
    await consume({ itemId, quantity: 1 });

    const first = JSON.parse(fetchMock.mock.calls[0][1].body as string).logId;
    const second = JSON.parse(fetchMock.mock.calls[1][1].body as string).logId;
    expect(second).not.toBe(first);
  });

  it('失败后重试复用同一 logId (ADR-0006):服务端幂等挡重复扣减', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('网络请求超时（15秒未响应），请检查网络连接后重试'))
      .mockResolvedValue(okResponse({ item: {}, logId: 'L' }));
    vi.stubGlobal('fetch', fetchMock);
    const itemId = nextItemId();

    await expect(consume({ itemId, quantity: 1 })).rejects.toThrow('网络请求超时');
    await consume({ itemId, quantity: 1 });

    const first = JSON.parse(fetchMock.mock.calls[0][1].body as string).logId;
    const second = JSON.parse(fetchMock.mock.calls[1][1].body as string).logId;
    expect(second).toBe(first);
  });

  it('服务端错误消息透出', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(errResponse('该物品已无库存')));
    await expect(consume({ itemId: nextItemId(), quantity: 1 })).rejects.toThrow('该物品已无库存');
  });

  it('discard 使用 DISCARD type', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ item: {}, logId: 'L' }));
    vi.stubGlobal('fetch', fetchMock);

    await discard({ itemId: nextItemId(), quantity: 3 });
    expect(lastRequestBody(fetchMock)).toMatchObject({ type: 'DISCARD', quantity: 3 });
  });

  it('revoke 发到撤销端点并返回恢复数量', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(okResponse({ item: {}, restoredQuantity: 5 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await revoke({ logId: 'L9' });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/stock/logs/revoke',
      expect.objectContaining({ method: 'POST' })
    );
    expect(lastRequestBody(fetchMock)).toEqual({ logId: 'L9' });
    expect(result.restoredQuantity).toBe(5);
  });

  it('restock 发送正确载荷到补货端点并返回 logId', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ item: { id: 'x' }, logId: 'L1' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await restock({ itemId: nextItemId(), quantity: 2, reason: '日常补货' });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/stock/restock',
      expect.objectContaining({ method: 'POST' })
    );
    const body = lastRequestBody(fetchMock);
    expect(body).toMatchObject({ quantity: 2, reason: '日常补货' });
    expect(body.logId).toMatch(/^log_/);
    expect(result.logId).toBe('L1');
  });

  it('restock 成功后幂等键轮换:下一次点击是新意图', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ item: {}, logId: 'L' }));
    vi.stubGlobal('fetch', fetchMock);
    const itemId = nextItemId();

    await restock({ itemId, quantity: 1 });
    await restock({ itemId, quantity: 1 });

    const first = JSON.parse(fetchMock.mock.calls[0][1].body as string).logId;
    const second = JSON.parse(fetchMock.mock.calls[1][1].body as string).logId;
    expect(second).not.toBe(first);
  });

  it('restock 失败后重试复用同一 logId (ADR-0006)', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('网络请求超时（15秒未响应），请检查网络连接后重试'))
      .mockResolvedValue(okResponse({ item: {}, logId: 'L' }));
    vi.stubGlobal('fetch', fetchMock);
    const itemId = nextItemId();

    await expect(restock({ itemId, quantity: 1 })).rejects.toThrow('网络请求超时');
    await restock({ itemId, quantity: 1 });

    const first = JSON.parse(fetchMock.mock.calls[0][1].body as string).logId;
    const second = JSON.parse(fetchMock.mock.calls[1][1].body as string).logId;
    expect(second).toBe(first);
  });

  it('restock 与 consume 的幂等键槽位互不影响', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('网络请求超时（15秒未响应），请检查网络连接后重试'))
      .mockResolvedValue(okResponse({ item: {}, logId: 'L' }));
    vi.stubGlobal('fetch', fetchMock);
    const itemId = nextItemId();

    await expect(restock({ itemId, quantity: 1 })).rejects.toThrow('网络请求超时');
    await consume({ itemId, quantity: 1 });
    await restock({ itemId, quantity: 1 });

    const consumeKey = JSON.parse(fetchMock.mock.calls[1][1].body as string).logId;
    const restockRetryKey = JSON.parse(fetchMock.mock.calls[2][1].body as string).logId;
    const restockFirstKey = JSON.parse(fetchMock.mock.calls[0][1].body as string).logId;
    expect(restockRetryKey).toBe(restockFirstKey);
    expect(consumeKey).not.toBe(restockFirstKey);
  });

  it('502 非 JSON 响应透出友好错误并保留幂等重试槽位', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError('Unexpected token <');
        },
      } as unknown as Response)
      .mockResolvedValueOnce(okResponse({ item: { id: 'x' }, logId: 'L_ok' }));
    vi.stubGlobal('fetch', fetchMock);
    const itemId = nextItemId();

    await expect(consume({ itemId, quantity: 1 })).rejects.toMatchObject({
      status: 502,
      message: '消耗记录失败',
    });

    const retry = await consume({ itemId, quantity: 1 });
    expect(retry.logId).toBe('L_ok');

    const firstKey = JSON.parse(fetchMock.mock.calls[0][1].body as string).logId;
    const retryKey = JSON.parse(fetchMock.mock.calls[1][1].body as string).logId;
    expect(retryKey).toBe(firstKey);
  });

  it('toggleOpened 发送开封与未开封状态、透传 openedAt 与错误状态', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(okResponse({ item: { id: 'item_o', openedAt: '2026-08-19' } }))
      .mockResolvedValueOnce(okResponse({ item: { id: 'item_o', openedAt: null } }))
      .mockResolvedValueOnce(errResponse('物品不存在', 404));
    vi.stubGlobal('fetch', fetchMock);

    const opened = await toggleOpened({
      itemId: 'item_o',
      opened: true,
      openedAt: '2026-08-19',
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/items/item_o/open',
      expect.objectContaining({ method: 'POST' })
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({
      opened: true,
      openedAt: '2026-08-19',
    });
    expect(opened.item.openedAt).toBe('2026-08-19');

    const unopened = await toggleOpened({ itemId: 'item_o', opened: false });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toEqual({ opened: false });
    expect(unopened.item.openedAt).toBeNull();

    await expect(toggleOpened({ itemId: 'item_o', opened: true })).rejects.toBeInstanceOf(
      HttpError
    );
  });
});
