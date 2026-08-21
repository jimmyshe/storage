'use client';

import React from 'react';
import { calculateExpiryStatus } from '@/lib/expiry';
import { ExpiryStatusInfo } from '@/types';
import { Clock, AlertTriangle, AlertCircle, CheckCircle2 } from 'lucide-react';

// 临期预警的表现层映射:领域判定见 lib/expiry.ts,文案与样式只属于这里。
function present(info: ExpiryStatusInfo): { label: string; badgeClass: string } {
  const prefix = info.isPaoTriggered ? '开封' : '';
  const days = info.daysRemaining ?? 0;

  switch (info.status) {
    case 'expired':
      return {
        label: `${prefix}已过期 ${Math.abs(days)} 天`,
        badgeClass: 'bg-red-100 text-red-700 border border-red-200',
      };
    case 'critical':
      return {
        label: days === 0 ? `${prefix}今天到期` : `${prefix}${days} 天后到期`,
        badgeClass: 'bg-rose-100 text-rose-800 border border-rose-200 animate-pulse',
      };
    case 'warning':
      return {
        label: `${prefix}${days} 天后到期`,
        badgeClass: 'bg-amber-100 text-amber-800 border border-amber-200',
      };
    case 'normal':
      return {
        label: `${prefix}${days} 天有效`,
        badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
      };
    default:
      return {
        label: '无过期时间',
        badgeClass: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
      };
  }
}

interface Props {
  expiryDate: string | null | undefined;
  openedAt?: string | null | undefined;
  paoDays?: number | null | undefined;
  showIcon?: boolean;
}

export default function ExpiryBadge({ expiryDate, openedAt, paoDays, showIcon = true }: Props) {
  const info = calculateExpiryStatus(expiryDate, openedAt, paoDays);

  if (info.status === 'none') {
    return null;
  }

  const { label, badgeClass } = present(info);

  const renderIcon = () => {
    if (!showIcon) return null;
    switch (info.status) {
      case 'expired':
        return <AlertCircle className="w-3 h-3 text-red-600 flex-shrink-0" />;
      case 'critical':
        return <AlertTriangle className="w-3 h-3 text-rose-600 flex-shrink-0" />;
      case 'warning':
        return <Clock className="w-3 h-3 text-amber-600 flex-shrink-0" />;
      default:
        return <CheckCircle2 className="w-3 h-3 text-emerald-600 flex-shrink-0" />;
    }
  };

  return (
    <span
      className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${badgeClass}`}
    >
      {renderIcon()}
      <span>{label}</span>
    </span>
  );
}
