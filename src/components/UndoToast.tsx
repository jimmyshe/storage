'use client';

import { CheckCircle2, X } from 'lucide-react';
import { UndoToastState } from './useUndoToast';

/**
 * 5 秒撤销 toast (ADR-0003)。状态机见 useUndoToast。
 */
export default function UndoToast({
  toast,
  onUndo,
  onDismiss,
}: {
  toast: UndoToastState | null;
  onUndo: () => void;
  onDismiss: () => void;
}) {
  if (!toast) return null;

  return (
    <div className="fixed bottom-20 left-4 right-4 max-w-md mx-auto z-50 bg-gray-900/95 dark:bg-gray-800/95 text-white backdrop-blur px-4 py-3 rounded-2xl shadow-xl border border-gray-700 flex items-center justify-between animate-in slide-in-from-bottom-3">
      <div className="flex items-center space-x-2 text-xs truncate mr-2">
        <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
        <span className="truncate">{toast.message}</span>
      </div>
      <div className="flex items-center space-x-2 flex-shrink-0">
        <button
          onClick={onUndo}
          className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-amber-300 font-bold text-xs active:scale-95 transition"
        >
          撤销
        </button>
        <button onClick={onDismiss} className="p-1 text-gray-400 hover:text-white">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
