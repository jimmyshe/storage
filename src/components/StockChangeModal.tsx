'use client';

import React, { useState } from 'react';
import { Check, PackageMinus, PackagePlus, Trash2, X } from 'lucide-react';
import { Item } from '@/types';
import { consume, discard, restock } from '@/lib/stockActions';

export type StockChangeMode = 'CONSUME' | 'DISCARD' | 'RESTOCK';

export interface StockChangeResult {
  item: Item;
  logId: string;
  undoMessage: string;
}

export interface StockChangeModalProps {
  item: Item;
  initialMode: StockChangeMode;
  onClose: () => void;
  onSuccess: (result: StockChangeResult) => void | Promise<void>;
}

const DEFAULT_REASONS: Record<StockChangeMode, string> = {
  CONSUME: '正常日常消耗',
  DISCARD: '过期或损坏丢弃',
  RESTOCK: '日常补货',
};

const PRESET_REASONS: Record<StockChangeMode, string[]> = {
  CONSUME: ['正常日常消耗', '烹饪使用', '家庭清洁', '转赠亲友', '借出他人'],
  DISCARD: ['已过保质期', '受潮变质', '包装破损', '不再需要丢弃'],
  RESTOCK: ['日常补货', '整箱/整提购入', '赠品/他人赠送'],
};

/**
 * 物品详情页的库存变更弹窗（消耗 / 丢弃 / 补货）。
 * 统一持有数量钳制、原因预设、stockActions 提交与撤销提示文案生成。
 */
export default function StockChangeModal({
  item,
  initialMode,
  onClose,
  onSuccess,
}: StockChangeModalProps) {
  const [mode, setMode] = useState<StockChangeMode>(initialMode);
  const [quantity, setQuantity] = useState<number | ''>(1);
  const [reason, setReason] = useState<string>(DEFAULT_REASONS[initialMode]);
  const [customReason, setCustomReason] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  const isRestock = mode === 'RESTOCK';

  const switchMode = (nextMode: StockChangeMode) => {
    setMode(nextMode);
    setReason(DEFAULT_REASONS[nextMode]);
    setCustomReason('');
  };

  const handleStepDecrease = () => {
    const current = quantity === '' ? 1 : quantity;
    setQuantity(Math.max(1, current - 1));
  };

  const handleStepIncrease = () => {
    const current = quantity === '' ? 0 : quantity;
    const next = current + 1;
    setQuantity(isRestock ? next : Math.min(item.quantity, next));
  };

  const handleQuantityInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.value === '') {
      setQuantity('');
      return;
    }
    const parsed = Math.max(1, Number(e.target.value));
    setQuantity(isRestock ? parsed : Math.min(item.quantity, parsed));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (quantity === '' || !Number.isFinite(quantity) || quantity <= 0) {
      alert('数量必须大于 0');
      return;
    }

    setSubmitting(true);
    try {
      const actualReason = customReason.trim() || reason;
      const actionFn =
        mode === 'RESTOCK' ? restock : mode === 'DISCARD' ? discard : consume;
      const result = await actionFn({
        itemId: item.id,
        quantity,
        reason: actualReason,
      });

      const verb =
        mode === 'RESTOCK' ? '已补货' : mode === 'DISCARD' ? '已丢弃' : '已消耗';

      await onSuccess({
        item: result.item,
        logId: result.logId,
        undoMessage: `${verb} ${quantity} ${item.unit} ${item.name}`,
      });
    } catch (err: any) {
      alert(err?.message || '操作失败');
    } finally {
      setSubmitting(false);
    }
  };

  const activePresetClass = isRestock
    ? 'bg-emerald-600 text-white font-medium shadow-sm'
    : 'bg-rose-600 text-white font-medium shadow-sm';

  const submitLabel = submitting
    ? '正在提交...'
    : mode === 'RESTOCK'
      ? `确认补货 (+${quantity} ${item.unit})`
      : `确认${mode === 'CONSUME' ? '消耗' : '丢弃'} (${quantity} ${item.unit})`;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800 max-w-md w-full p-5 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-800">
          <h3 className="font-bold text-base text-gray-900 dark:text-white flex items-center space-x-2">
            {isRestock ? (
              <PackagePlus className="w-5 h-5 text-emerald-500" />
            ) : (
              <PackageMinus className="w-5 h-5 text-rose-500" />
            )}
            <span>
              {isRestock ? '记录补货' : '扣减库存记录'} - {item.name}
            </span>
          </h3>
          <button
            type="button"
            aria-label="关闭弹窗"
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isRestock && (
            <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 dark:bg-gray-800 rounded-2xl">
              <button
                type="button"
                onClick={() => switchMode('CONSUME')}
                className={`py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5 ${
                  mode === 'CONSUME'
                    ? 'bg-white dark:bg-gray-700 text-emerald-700 dark:text-emerald-300 shadow-sm'
                    : 'text-gray-500'
                }`}
              >
                <PackageMinus className="w-4 h-4" />
                <span>日常消耗</span>
              </button>

              <button
                type="button"
                onClick={() => switchMode('DISCARD')}
                className={`py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5 ${
                  mode === 'DISCARD'
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'text-gray-500'
                }`}
              >
                <Trash2 className="w-4 h-4" />
                <span>过期/损坏丢弃</span>
              </button>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="stock-change-qty"
                className="text-xs font-bold text-gray-700 dark:text-gray-300"
              >
                {mode === 'RESTOCK'
                  ? '补货数量'
                  : mode === 'CONSUME'
                    ? '消耗数量'
                    : '丢弃数量'}{' '}
                (当前剩余:{' '}
                <span className="text-emerald-600 font-extrabold">
                  {item.quantity} {item.unit}
                </span>
                )
              </label>
              {!isRestock && (
                <button
                  type="button"
                  onClick={() => setQuantity(item.quantity)}
                  className="text-xs text-rose-600 font-semibold hover:underline"
                >
                  全部{mode === 'CONSUME' ? '用完' : '丢弃'} ({item.quantity})
                </button>
              )}
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                aria-label="减少数量"
                onClick={handleStepDecrease}
                className="w-11 h-11 shrink-0 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 text-lg font-bold flex items-center justify-center active:scale-95"
              >
                -
              </button>
              <input
                id="stock-change-qty"
                type="number"
                min="1"
                max={isRestock ? undefined : item.quantity}
                step="any"
                required
                value={quantity}
                onChange={handleQuantityInputChange}
                className={`flex-1 min-w-0 h-11 text-center font-bold text-base rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 focus:outline-none ${
                  isRestock ? 'focus:border-emerald-500' : 'focus:border-rose-500'
                }`}
              />
              <button
                type="button"
                aria-label="增加数量"
                onClick={handleStepIncrease}
                className="w-11 h-11 shrink-0 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 text-lg font-bold flex items-center justify-center active:scale-95"
              >
                +
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
              {mode === 'RESTOCK'
                ? '补货原因'
                : mode === 'CONSUME'
                  ? '消耗原因'
                  : '报废原因'}
            </label>

            <div className="flex flex-wrap gap-1.5">
              {PRESET_REASONS[mode].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setReason(r);
                    setCustomReason('');
                  }}
                  className={`text-xs px-2.5 py-1 rounded-lg transition ${
                    reason === r && !customReason
                      ? activePresetClass
                      : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            <input
              type="text"
              placeholder="自定义原因备注..."
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-xs focus:outline-none ${
                isRestock ? 'focus:border-emerald-500' : 'focus:border-rose-500'
              }`}
            />
          </div>

          <div className="flex space-x-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="py-2.5 px-4 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-600 dark:text-gray-300"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`flex-1 py-2.5 rounded-xl disabled:opacity-50 text-white font-bold text-xs shadow-md active:scale-[0.98] transition flex items-center justify-center space-x-1.5 ${
                isRestock
                  ? 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/30'
                  : 'bg-rose-600 hover:bg-rose-500 shadow-rose-600/30'
              }`}
            >
              <Check className="w-4 h-4" />
              <span>{submitLabel}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
