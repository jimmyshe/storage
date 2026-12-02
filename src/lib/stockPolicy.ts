import { StockLogType } from '@/types';

export const REVOKABLE_LOG_TYPES: readonly StockLogType[] = ['CONSUME', 'DISCARD', 'RESTOCK'];

/** 仅无保质期（无到期日且无开封后保质期）的物品允许直接补货，有保质期须走入库新建批次 */
export function canRestock(item: {
  expiryDate?: string | null;
  paoDays?: number | null;
}): boolean {
  return item.expiryDate == null && item.paoDays == null;
}

/** 仅日常消耗、丢弃与补货流水支持撤销回滚 */
export function canRevokeLog(log: { type: StockLogType | (string & {}) }): boolean {
  return log.type === 'CONSUME' || log.type === 'DISCARD' || log.type === 'RESTOCK';
}
