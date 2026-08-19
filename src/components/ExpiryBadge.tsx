'use client';

import React from 'react';
import { calculateExpiryStatus } from '@/lib/utils';
import { Clock, AlertTriangle, AlertCircle, CheckCircle2 } from 'lucide-react';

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
      className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${info.badgeClass}`}
    >
      {renderIcon()}
      <span>{info.label}</span>
    </span>
  );
}
