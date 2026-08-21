'use client';

import { useCallback, useRef, useState } from 'react';
import { revoke } from '@/lib/stockActions';

export interface UndoToastState {
  message: string;
  logId: string;
}

/**
 * 5 秒撤销 toast 状态机 (ADR-0003):showUndo 弹出并开始倒计时,
 * undo 跨 stockActions seam 撤销后回调 onSettled 刷新数据,
 * dismiss 直接关闭。
 */
export function useUndoToast(onSettled: () => void | Promise<void>) {
  const [toast, setToast] = useState<UndoToastState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSettledRef = useRef(onSettled);
  onSettledRef.current = onSettled;

  const showUndo = useCallback((message: string, logId: string) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast({ message, logId });
    timerRef.current = setTimeout(() => setToast(null), 5000);
  }, []);

  const dismiss = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast(null);
  }, []);

  const undo = useCallback(async () => {
    const current = toast;
    if (!current) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    try {
      await revoke({ logId: current.logId });
      setToast(null);
      await onSettledRef.current();
    } catch (err: any) {
      alert(err.message || '撤销操作失败');
    }
  }, [toast]);

  return { toast, showUndo, undo, dismiss };
}
