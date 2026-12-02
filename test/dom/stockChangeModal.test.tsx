import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import StockChangeModal from '@/components/StockChangeModal';
import StockLogBadge, {
  formatRevokeConfirmMessage,
  getStockLogDefaultReason,
} from '@/components/StockLogBadge';
import { Item, StockLogType } from '@/types';

let seq = 0;
function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: `item_modal_${++seq}`,
    name: '抽纸',
    categoryId: 'cat1',
    locationId: 'loc1',
    quantity: 3,
    unit: '提',
    images: [],
    productionDate: null,
    expiryDate: null,
    paoDays: null,
    openedAt: null,
    price: null,
    notes: null,
    status: 'ACTIVE',
    createdBy: 'u1',
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('StockChangeModal 深弹窗 module', () => {
  it('消耗/丢弃模式：数量钳制到余量、支持全部用完、切换丢弃与自定义原因覆盖预设', async () => {
    const item = makeItem({ quantity: 3 });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ item: { ...item, quantity: 0, status: 'DEPLETED' }, logId: 'log_d1' }),
    } as Response);
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    const onSuccess = vi.fn();

    render(
      <StockChangeModal
        item={item}
        initialMode="CONSUME"
        onClose={vi.fn()}
        onSuccess={onSuccess}
      />
    );

    // 步进增加不超过余量 3
    const incBtn = screen.getByRole('button', { name: '增加数量' });
    fireEvent.click(incBtn); // 2
    fireEvent.click(incBtn); // 3
    fireEvent.click(incBtn); // 钳制在 3
    const qtyInput = screen.getByLabelText(/消耗数量/) as HTMLInputElement;
    expect(qtyInput.value).toBe('3');

    // 减少再点全部用完
    fireEvent.click(screen.getByRole('button', { name: '减少数量' }));
    expect(qtyInput.value).toBe('2');
    fireEvent.click(screen.getByRole('button', { name: '全部用完 (3)' }));
    expect(qtyInput.value).toBe('3');

    // 切换到丢弃 tab：预设切换并提交 type='DISCARD' 与自定义原因
    fireEvent.click(screen.getByRole('button', { name: '过期/损坏丢弃' }));
    expect(screen.getByRole('button', { name: '受潮变质' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '受潮变质' }));
    fireEvent.change(screen.getByPlaceholderText('自定义原因备注...'), {
      target: { value: '阳台漏水打湿' },
    });

    fireEvent.click(screen.getByRole('button', { name: /确认丢弃/ }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/stock/consume',
      expect.objectContaining({ method: 'POST' })
    );
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body).toMatchObject({
      itemId: item.id,
      quantity: 3,
      type: 'DISCARD',
      reason: '阳台漏水打湿',
    });
    expect(onSuccess).toHaveBeenCalledWith(
      expect.objectContaining({
        logId: 'log_d1',
        undoMessage: '已丢弃 3 提 抽纸',
      })
    );
  });

  it('清空数量后提交弹窗提示并阻断请求', async () => {
    const item = makeItem({ quantity: 5 });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

    render(
      <StockChangeModal
        item={item}
        initialMode="CONSUME"
        onClose={vi.fn()}
        onSuccess={vi.fn()}
      />
    );

    const qtyInput = screen.getByLabelText(/消耗数量/) as HTMLInputElement;
    fireEvent.change(qtyInput, { target: { value: '' } });
    expect(qtyInput.value).toBe('');

    fireEvent.submit(qtyInput.closest('form')!);
    expect(alertSpy).toHaveBeenCalledWith('数量必须大于 0');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('补货模式：不设数量上限、提交到 /api/stock/restock 并输出已补货撤销文案', async () => {
    const item = makeItem({ quantity: 2 });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ item: { ...item, quantity: 6 }, logId: 'log_r1' }),
    } as Response);
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    const onSuccess = vi.fn();

    render(
      <StockChangeModal
        item={item}
        initialMode="RESTOCK"
        onClose={vi.fn()}
        onSuccess={onSuccess}
      />
    );

    // 可突破当前余量 2，继续步进到 4
    const incBtn = screen.getByRole('button', { name: '增加数量' });
    fireEvent.click(incBtn); // 2
    fireEvent.click(incBtn); // 3
    fireEvent.click(incBtn); // 4
    expect((screen.getByLabelText(/补货数量/) as HTMLInputElement).value).toBe('4');

    fireEvent.click(screen.getByRole('button', { name: '整箱/整提购入' }));
    fireEvent.click(screen.getByRole('button', { name: /确认补货 \(\+4 提\)/ }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/stock/restock',
      expect.objectContaining({ method: 'POST' })
    );
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body).toMatchObject({
      itemId: item.id,
      quantity: 4,
      reason: '整箱/整提购入',
    });
    expect(onSuccess).toHaveBeenCalledWith(
      expect.objectContaining({
        logId: 'log_r1',
        undoMessage: '已补货 4 提 抽纸',
      })
    );
  });
});

describe('StockLogBadge 与撤销确认文案', () => {
  it('覆盖全部 6 种流水类型的中文徽章与默认说明', () => {
    const cases: Array<[StockLogType, string]> = [
      ['INBOUND', '入库'],
      ['CONSUME', '消耗'],
      ['DISCARD', '丢弃'],
      ['TRANSFER', '移位'],
      ['RESTOCK', '补货'],
      ['ADJUST', '调整'],
    ];

    render(
      <div>
        {cases.map(([type]) => (
          <StockLogBadge key={type} type={type} />
        ))}
      </div>
    );

    for (const [type, label] of cases) {
      expect(screen.getByText(label)).toBeTruthy();
      expect(screen.queryByText(type)).toBeNull();
      expect(getStockLogDefaultReason(type)).toBeTruthy();
    }
  });

  it('RESTOCK 撤销提示扣回数量，CONSUME/DISCARD 提示恢复数量', () => {
    expect(
      formatRevokeConfirmMessage({
        type: 'RESTOCK',
        itemName: '抽纸',
        changeQuantity: 3,
        reason: '日常补货',
      })
    ).toBe('确定撤销此条【日常补货】记录，并将【抽纸】库存扣回 -3 吗？');

    expect(
      formatRevokeConfirmMessage({
        type: 'CONSUME',
        itemName: '牛奶',
        changeQuantity: -2,
        reason: null,
      })
    ).toBe('确定撤销此条【消耗】记录，并将【牛奶】库存恢复 +2 吗？');
  });
});
