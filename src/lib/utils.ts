import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import dayjs from 'dayjs';
import { ExpiryStatusInfo } from '@/types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: string | null | undefined): string {
  if (!date) return '-';
  return dayjs(date).format('YYYY-MM-DD');
}

export function formatDateTime(date: string | null | undefined): string {
  if (!date) return '-';
  return dayjs(date).format('YYYY-MM-DD HH:mm');
}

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

export function calculateExpiryStatus(
  expiryDate: string | null | undefined,
  openedAt?: string | null | undefined,
  paoDays?: number | null | undefined
): ExpiryStatusInfo {
  const effectiveDate = calculateEffectiveExpiry(expiryDate, openedAt, paoDays);

  if (!effectiveDate) {
    return {
      status: 'none',
      daysRemaining: null,
      label: '无过期时间',
      colorClass: 'text-gray-500',
      badgeClass: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
    };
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

  const prefix = isPaoTriggered ? '开封' : '';

  if (diffDays < 0) {
    return {
      status: 'expired',
      daysRemaining: diffDays,
      label: `${prefix}已过期 ${Math.abs(diffDays)} 天`,
      colorClass: 'text-red-600 font-semibold',
      badgeClass: 'bg-red-100 text-red-700 border border-red-200',
    };
  }

  if (diffDays <= 7) {
    return {
      status: 'critical',
      daysRemaining: diffDays,
      label: diffDays === 0 ? `${prefix}今天到期` : `${prefix}${diffDays} 天后到期`,
      colorClass: 'text-rose-600 font-semibold',
      badgeClass: 'bg-rose-100 text-rose-800 border border-rose-200 animate-pulse',
    };
  }

  if (diffDays <= 30) {
    return {
      status: 'warning',
      daysRemaining: diffDays,
      label: `${prefix}${diffDays} 天后到期`,
      colorClass: 'text-amber-600 font-medium',
      badgeClass: 'bg-amber-100 text-amber-800 border border-amber-200',
    };
  }

  return {
    status: 'normal',
    daysRemaining: diffDays,
    label: `${prefix}${diffDays} 天有效`,
    colorClass: 'text-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  };
}

/**
 * Client-side canvas image compression to keep mobile uploads fast and lightweight.
 */
export async function compressImage(file: File, maxDimension = 1200, quality = 0.8): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxDimension) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          }
        } else {
          if (height > maxDimension) {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          return resolve(file);
        }

        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve(blob);
            } else {
              resolve(file);
            }
          },
          'image/jpeg',
          quality
        );
      };
      img.onerror = (err) => reject(err);
    };
    reader.onerror = (err) => reject(err);
  });
}

/**
 * Generate a client-side unique identifier for idempotency (e.g. item_1710000000000_abc123)
 */
export function generateClientEntityId(prefix = 'item'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Enhanced fetch with timeout support and friendly error messages for weak networks.
 */
export async function fetchWithTimeout(
  url: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<Response> {
  const { timeoutMs = 15000, ...fetchOptions } = options;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...fetchOptions,
      signal: fetchOptions.signal || controller.signal,
    });
    return response;
  } catch (error: any) {
    if (error.name === 'AbortError') {
      throw new Error('网络请求超时（15秒未响应），请检查网络连接后重试');
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

