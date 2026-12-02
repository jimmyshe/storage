'use client';

import React from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  MoveRight,
  Package,
  Sliders,
  Trash2,
} from 'lucide-react';
import { StockLog, StockLogType } from '@/types';

const LOG_META: Record<
  StockLogType,
  { label: string; defaultReason: string; badgeClass: string }
> = {
  INBOUND: {
    label: '入库',
    defaultReason: '初始入库',
    badgeClass: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
  },
  CONSUME: {
    label: '消耗',
    defaultReason: '日常消耗',
    badgeClass: 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300',
  },
  DISCARD: {
    label: '丢弃',
    defaultReason: '过期或损坏丢弃',
    badgeClass: 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300',
  },
  TRANSFER: {
    label: '移位',
    defaultReason: '存放位置移位',
    badgeClass: 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
  },
  RESTOCK: {
    label: '补货',
    defaultReason: '补充库存',
    badgeClass: 'bg-teal-100 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300',
  },
  ADJUST: {
    label: '调整',
    defaultReason: '盘点调整',
    badgeClass: 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300',
  },
};

export function getStockLogLabel(type: StockLogType): string {
  return LOG_META[type]?.label ?? '调整';
}

export function getStockLogDefaultReason(type: StockLogType): string {
  return LOG_META[type]?.defaultReason ?? '盘点调整';
}

export function formatRevokeConfirmMessage(
  log: Pick<StockLog, 'type' | 'itemName' | 'changeQuantity' | 'reason'>
): string {
  const qty = Math.abs(log.changeQuantity);
  const label = log.reason || getStockLogLabel(log.type);
  if (log.type === 'RESTOCK') {
    return `确定撤销此条【${label}】记录，并将【${log.itemName}】库存扣回 -${qty} 吗？`;
  }
  return `确定撤销此条【${label}】记录，并将【${log.itemName}】库存恢复 +${qty} 吗？`;
}

function renderIcon(type: StockLogType) {
  switch (type) {
    case 'INBOUND':
      return <ArrowDownRight className="w-3 h-3 mr-0.5" />;
    case 'CONSUME':
      return <ArrowUpRight className="w-3 h-3 mr-0.5" />;
    case 'DISCARD':
      return <Trash2 className="w-3 h-3 mr-0.5" />;
    case 'TRANSFER':
      return <MoveRight className="w-3 h-3 mr-0.5" />;
    case 'RESTOCK':
      return <Package className="w-3 h-3 mr-0.5" />;
    default:
      return <Sliders className="w-3 h-3 mr-0.5" />;
  }
}

export default function StockLogBadge({ type }: { type: StockLogType }) {
  const meta = LOG_META[type] ?? LOG_META.ADJUST;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${meta.badgeClass}`}
    >
      {renderIcon(type)}
      <span>{meta.label}</span>
    </span>
  );
}
