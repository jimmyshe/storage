import dayjs from 'dayjs';
import { ExpiryStatusInfo, Item } from '@/types';

// 临期预警阈值(天数):<= CRITICAL_DAYS 为紧急,<= WARNING_DAYS 为预警
export const CRITICAL_DAYS = 7;
export const WARNING_DAYS = 30;

type ExpiryFields = Pick<Item, 'expiryDate' | 'openedAt' | 'paoDays'>;

/**
 * 实际有效截止日:min(未开封保质期, 开封日期 + 开封保质天数)。
 * 见 CONTEXT.md「实际有效截止日」。
 */
export function calculateEffectiveExpiry(
  expiryDate: string | null | undefined,
  openedAt?: string | null | undefined,
  paoDays?: number | null | undefined
): string | null {
  const hasExpiry = Boolean(expiryDate);
  const hasPao = Boolean(openedAt && paoDays && paoDays > 0);

  if (!hasExpiry && !hasPao) return null;
  if (!hasPao) return expiryDate || null;

  const paoExpiry = dayjs(openedAt).add(paoDays!, 'day').format('YYYY-MM-DD');
  if (!hasExpiry) return paoExpiry;

  // Min rule: the earliest expiration date prevails
  return dayjs(paoExpiry).isBefore(dayjs(expiryDate)) ? paoExpiry : expiryDate!;
}

/**
 * 临期预警判定:纯领域函数,不含文案与样式(表现层见 ExpiryBadge)。
 */
export function calculateExpiryStatus(
  expiryDate: string | null | undefined,
  openedAt?: string | null | undefined,
  paoDays?: number | null | undefined
): ExpiryStatusInfo {
  const effectiveDate = calculateEffectiveExpiry(expiryDate, openedAt, paoDays);

  if (!effectiveDate) {
    return { status: 'none', daysRemaining: null, isPaoTriggered: false };
  }

  const today = dayjs().startOf('day');
  const target = dayjs(effectiveDate).startOf('day');
  const diffDays = target.diff(today, 'day');

  const isPaoTriggered = Boolean(
    openedAt &&
    paoDays &&
    paoDays > 0 &&
    expiryDate &&
    effectiveDate !== expiryDate
  );

  if (diffDays < 0) {
    return { status: 'expired', daysRemaining: diffDays, isPaoTriggered };
  }
  if (diffDays <= CRITICAL_DAYS) {
    return { status: 'critical', daysRemaining: diffDays, isPaoTriggered };
  }
  if (diffDays <= WARNING_DAYS) {
    return { status: 'warning', daysRemaining: diffDays, isPaoTriggered };
  }
  return { status: 'normal', daysRemaining: diffDays, isPaoTriggered };
}

type ExpiryAlertLevel = 'expired' | 'critical' | 'warning';

/**
 * 物品是否命中某档临期预警。耗尽(DEPLETED)或无有效截止日的物品永不命中。
 */
export function matchesExpiryAlert(
  item: ExpiryFields & Pick<Item, 'effectiveExpiryDate' | 'status'>,
  level: ExpiryAlertLevel
): boolean {
  if (!item.effectiveExpiryDate || item.status === 'DEPLETED') return false;
  return calculateExpiryStatus(item.expiryDate, item.openedAt, item.paoDays).status === level;
}

/**
 * 按预警档位统计在库(非耗尽)物品数量。
 */
export function countExpiryAlerts(
  items: (ExpiryFields & Pick<Item, 'effectiveExpiryDate' | 'status'>)[]
): Record<ExpiryAlertLevel, number> {
  const counts: Record<ExpiryAlertLevel, number> = { expired: 0, critical: 0, warning: 0 };
  for (const item of items) {
    if (item.status === 'DEPLETED' || !item.effectiveExpiryDate) continue;
    const { status } = calculateExpiryStatus(item.expiryDate, item.openedAt, item.paoDays);
    if (status === 'expired' || status === 'critical' || status === 'warning') {
      counts[status]++;
    }
  }
  return counts;
}
