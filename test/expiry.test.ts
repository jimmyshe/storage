import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  calculateEffectiveExpiry,
  calculateExpiryStatus,
  countExpiryAlerts,
  matchesExpiryAlert,
  CRITICAL_DAYS,
  WARNING_DAYS,
} from '@/lib/expiry';
import { Item } from '@/types';

// 固定 "今天" 为 2026-08-21 正午,避免时区跨日导致的边界抖动
const TODAY = new Date('2026-08-21T12:00:00');

function datePlus(days: number): string {
  const d = new Date(TODAY);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function itemWith(overrides: Partial<Item>): Item {
  return {
    status: 'ACTIVE',
    expiryDate: null,
    openedAt: null,
    paoDays: null,
    effectiveExpiryDate: null,
    ...overrides,
  } as Item;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(TODAY);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('calculateEffectiveExpiry', () => {
  it('无任何效期信息时返回 null', () => {
    expect(calculateEffectiveExpiry(null)).toBeNull();
    expect(calculateEffectiveExpiry(undefined, undefined, undefined)).toBeNull();
  });

  it('仅有保质期时直接返回保质期', () => {
    expect(calculateEffectiveExpiry('2026-09-01')).toBe('2026-09-01');
  });

  it('仅有 PAO 时返回 开封日期 + paoDays', () => {
    expect(calculateEffectiveExpiry(null, '2026-08-01', 30)).toBe('2026-08-31');
  });

  it('两者并存时取 min(PAO 更早)', () => {
    expect(calculateEffectiveExpiry('2027-01-01', '2026-08-01', 30)).toBe('2026-08-31');
  });

  it('两者并存时取 min(保质期更早)', () => {
    expect(calculateEffectiveExpiry('2026-08-10', '2026-08-01', 30)).toBe('2026-08-10');
  });

  it('paoDays 为 0 或缺失时忽略 PAO', () => {
    expect(calculateEffectiveExpiry('2026-09-01', '2026-08-01', 0)).toBe('2026-09-01');
    expect(calculateEffectiveExpiry('2026-09-01', '2026-08-01', null)).toBe('2026-09-01');
  });
});

describe('calculateExpiryStatus 阈值边界', () => {
  it('无有效截止日 → none', () => {
    expect(calculateExpiryStatus(null)).toEqual({
      status: 'none',
      daysRemaining: null,
      isPaoTriggered: false,
    });
  });

  it('已过期 → expired,daysRemaining 为负', () => {
    const info = calculateExpiryStatus(datePlus(-3));
    expect(info.status).toBe('expired');
    expect(info.daysRemaining).toBe(-3);
  });

  it.each([0, 6, CRITICAL_DAYS])('diffDays=%i → critical', (days) => {
    const info = calculateExpiryStatus(datePlus(days));
    expect(info.status).toBe('critical');
    expect(info.daysRemaining).toBe(days);
  });

  it.each([CRITICAL_DAYS + 1, 29, WARNING_DAYS])('diffDays=%i → warning', (days) => {
    expect(calculateExpiryStatus(datePlus(days)).status).toBe('warning');
  });

  it(`diffDays=${WARNING_DAYS + 1} → normal`, () => {
    const info = calculateExpiryStatus(datePlus(WARNING_DAYS + 1));
    expect(info.status).toBe('normal');
    expect(info.daysRemaining).toBe(WARNING_DAYS + 1);
  });
});

describe('calculateExpiryStatus PAO 标记', () => {
  it('PAO 生效(PAO 截止早于保质期)→ isPaoTriggered=true', () => {
    const info = calculateExpiryStatus('2027-01-01', '2026-08-19', 30);
    expect(info.isPaoTriggered).toBe(true);
  });

  it('保质期更早(PAO 未生效)→ isPaoTriggered=false', () => {
    const info = calculateExpiryStatus(datePlus(3), '2026-08-01', 365);
    expect(info.isPaoTriggered).toBe(false);
  });

  it('仅有 PAO 无保质期 → isPaoTriggered=false(无"开封"前缀语义)', () => {
    const info = calculateExpiryStatus(null, '2026-08-19', 30);
    expect(info.isPaoTriggered).toBe(false);
  });
});

describe('matchesExpiryAlert', () => {
  it('命中对应档位', () => {
    const item = itemWith({
      expiryDate: datePlus(3),
      effectiveExpiryDate: datePlus(3),
    });
    expect(matchesExpiryAlert(item, 'critical')).toBe(true);
    expect(matchesExpiryAlert(item, 'warning')).toBe(false);
  });

  it('耗尽物品永不命中', () => {
    const item = itemWith({
      status: 'DEPLETED',
      expiryDate: datePlus(-1),
      effectiveExpiryDate: datePlus(-1),
    });
    expect(matchesExpiryAlert(item, 'expired')).toBe(false);
  });

  it('无有效截止日永不命中', () => {
    expect(matchesExpiryAlert(itemWith({}), 'expired')).toBe(false);
  });
});

describe('countExpiryAlerts', () => {
  it('按档位计数,跳过耗尽与无效期物品', () => {
    const items = [
      itemWith({ expiryDate: datePlus(-2), effectiveExpiryDate: datePlus(-2) }), // expired
      itemWith({ expiryDate: datePlus(5), effectiveExpiryDate: datePlus(5) }), // critical
      itemWith({ expiryDate: datePlus(20), effectiveExpiryDate: datePlus(20) }), // warning
      itemWith({ expiryDate: datePlus(90), effectiveExpiryDate: datePlus(90) }), // normal 不计
      itemWith({ status: 'DEPLETED', expiryDate: datePlus(-1), effectiveExpiryDate: datePlus(-1) }),
      itemWith({}), // 无效期
    ];
    expect(countExpiryAlerts(items)).toEqual({ expired: 1, critical: 1, warning: 1 });
  });
});
