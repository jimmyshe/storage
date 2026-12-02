'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ClockAlert,
  AlertTriangle,
  AlertCircle,
  Calendar,
  PackageMinus,
  Trash2,
  MapPin,
  CheckCircle2,
  ChevronRight,
  Filter,
} from 'lucide-react';
import { Item } from '@/types';
import ExpiryBadge from '@/components/ExpiryBadge';
import UndoToast from '@/components/UndoToast';
import { useUndoToast } from '@/components/useUndoToast';
import { discard } from '@/lib/stockActions';
import { requestJson } from '@/lib/transport';

function ExpiryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') || 'critical';

  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchItems = async () => {
    setLoading(true);
    try {
      let alertParam = '';
      if (activeTab === 'critical') alertParam = 'critical';
      else if (activeTab === 'expired') alertParam = 'expired';
      else if (activeTab === 'warning') alertParam = 'warning';

      const url = alertParam
        ? `/api/items?expiryAlert=${alertParam}&status=ACTIVE`
        : `/api/items?status=ACTIVE`;

      const data = await requestJson<{ items?: Item[] }>(url);

      let list: Item[] = data.items || [];
      // Filter out items without any expiry information if viewing all
      if (activeTab === 'all') {
        list = list.filter((i) => Boolean(i.effectiveExpiryDate || i.expiryDate));
      }

      // Sort by dynamic effective expiry date ascending
      list.sort((a, b) => {
        const dateA = a.effectiveExpiryDate || a.expiryDate;
        const dateB = b.effectiveExpiryDate || b.expiryDate;
        if (!dateA) return 1;
        if (!dateB) return -1;
        return dateA.localeCompare(dateB);
      });

      setItems(list);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const { toast: undoToast, showUndo, undo: undoAction, dismiss: dismissUndo } = useUndoToast(fetchItems);

  const handleDiscardItem = async (e: React.MouseEvent, item: Item) => {
    e.stopPropagation();
    if (!confirm(`确认将【${item.name}】(${item.quantity} ${item.unit}) 记录为过期/变质丢弃？`)) return;

    setActionLoadingId(item.id);
    try {
      const { logId } = await discard({
        itemId: item.id,
        quantity: item.quantity,
        reason: '过期清理丢弃',
      });
      await fetchItems();
      showUndo(`已丢弃 ${item.quantity} ${item.unit} ${item.name}`, logId);
    } catch (err: any) {
      alert(err.message || '操作失败');
    } finally {
      setActionLoadingId(null);
    }
  };

  useEffect(() => {
    fetchItems();
  }, [activeTab]);

  return (
    <div className="p-4 max-w-2xl mx-auto space-y-4">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-gray-900 dark:text-white flex items-center space-x-2">
          <ClockAlert className="w-6 h-6 text-amber-500" />
          <span>保质期与临期看板</span>
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">智能监控物品过期倒计时，避免家庭浪费与误食过期品</p>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-4 gap-1.5 p-1 bg-gray-200/70 dark:bg-gray-800 rounded-2xl text-xs font-semibold">
        <button
          onClick={() => setActiveTab('critical')}
          className={`py-2 rounded-xl transition ${
            activeTab === 'critical'
              ? 'bg-white dark:bg-gray-700 text-rose-600 dark:text-rose-300 shadow-sm'
              : 'text-gray-600 dark:text-gray-400'
          }`}
        >
          7天内临期
        </button>
        <button
          onClick={() => setActiveTab('expired')}
          className={`py-2 rounded-xl transition ${
            activeTab === 'expired'
              ? 'bg-white dark:bg-gray-700 text-red-600 dark:text-red-300 shadow-sm'
              : 'text-gray-600 dark:text-gray-400'
          }`}
        >
          已过期
        </button>
        <button
          onClick={() => setActiveTab('warning')}
          className={`py-2 rounded-xl transition ${
            activeTab === 'warning'
              ? 'bg-white dark:bg-gray-700 text-amber-600 dark:text-amber-300 shadow-sm'
              : 'text-gray-600 dark:text-gray-400'
          }`}
        >
          30天内
        </button>
        <button
          onClick={() => setActiveTab('all')}
          className={`py-2 rounded-xl transition ${
            activeTab === 'all'
              ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm'
              : 'text-gray-600 dark:text-gray-400'
          }`}
        >
          全部效期
        </button>
      </div>

      {/* Item List */}
      {loading ? (
        <div className="py-16 text-center text-sm text-gray-400">正在分析效期数据...</div>
      ) : items.length === 0 ? (
        <div className="py-16 text-center bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800 p-8 space-y-3">
          <div className="w-14 h-14 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center mx-auto text-2xl">
            ✨
          </div>
          <h4 className="font-bold text-gray-900 dark:text-white">太棒了！暂无此状态的物品</h4>
          <p className="text-xs text-gray-500">当前没有处于该预警区间的在库物品</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
                key={item.id}
                onClick={() => router.push(`/items/${item.id}`)}
                className="bg-white dark:bg-gray-900 p-3.5 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm flex items-center justify-between cursor-pointer hover:border-amber-400 transition"
              >
                <div className="flex items-center space-x-3 truncate mr-2">
                  <div className="w-14 h-14 rounded-xl overflow-hidden bg-gray-100 dark:bg-gray-800 flex-shrink-0 border border-gray-200 dark:border-gray-700">
                    {item.images && item.images.length > 0 ? (
                      <img src={item.images[0]} alt={item.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xl">
                        {item.categoryIcon || '📦'}
                      </div>
                    )}
                  </div>

                  <div className="truncate">
                    <h3 className="font-bold text-sm text-gray-900 dark:text-white truncate">{item.name}</h3>
                    <div className="flex items-center space-x-2 text-xs text-gray-500 mt-0.5 truncate">
                      <span className="flex items-center truncate">
                        <MapPin className="w-3 h-3 text-gray-400 mr-0.5 inline flex-shrink-0" />
                        {item.locationPath || item.locationName}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center space-x-2">
                      <ExpiryBadge
                        expiryDate={item.expiryDate}
                        openedAt={item.openedAt}
                        paoDays={item.paoDays}
                      />
                      <span className="text-[11px] text-gray-400">
                        实际截止: {item.effectiveExpiryDate || item.expiryDate}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col items-end space-y-1.5 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                  <div className="text-right">
                    <span className="text-sm font-extrabold text-gray-900 dark:text-white">{item.quantity}</span>
                    <span className="text-xs text-gray-400 ml-0.5">{item.unit}</span>
                  </div>

                  <button
                    disabled={actionLoadingId === item.id}
                    onClick={(e) => handleDiscardItem(e, item)}
                    className="px-2.5 py-1 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-600 dark:text-rose-300 text-xs font-semibold flex items-center space-x-1 transition disabled:opacity-50"
                    title="一键丢弃/报废"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>丢弃</span>
                  </button>
                </div>
              </div>
            ))}
        </div>
      )}

      {/* Instant Undo Toast */}
      <UndoToast toast={undoToast} onUndo={undoAction} onDismiss={dismissUndo} />
    </div>
  );
}

export default function ExpiryPage() {
  return (
    <Suspense fallback={<div className="py-20 text-center text-sm text-gray-400">正在加载效期看板...</div>}>
      <ExpiryContent />
    </Suspense>
  );
}
