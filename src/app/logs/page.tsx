'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { History, RotateCcw } from 'lucide-react';
import { StockLog } from '@/types';
import StockLogBadge, {
  formatRevokeConfirmMessage,
  getStockLogDefaultReason,
} from '@/components/StockLogBadge';
import { canRevokeLog } from '@/lib/stockPolicy';
import { formatDateTime } from '@/lib/utils';
import { revoke } from '@/lib/stockActions';
import { requestJson } from '@/lib/transport';

export default function LogsPage() {
  const [logs, setLogs] = useState<StockLog[]>([]);
  const [filterType, setFilterType] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const fetchLogs = async () => {
    try {
      const data = await requestJson<{ logs?: StockLog[] }>('/api/stock/logs?limit=200');
      setLogs(data.logs || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const handleRevokeLog = async (log: StockLog) => {
    if (!confirm(formatRevokeConfirmMessage(log))) {
      return;
    }

    setRevokingId(log.id);
    try {
      await revoke({ logId: log.id });
      await fetchLogs();
    } catch (err: any) {
      alert(err.message || '撤销操作失败');
    } finally {
      setRevokingId(null);
    }
  };

  const filteredLogs = logs.filter((log) => {
    if (filterType === 'ALL') return true;
    return log.type === filterType;
  });

  return (
    <div className="p-4 max-w-2xl mx-auto space-y-4">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-gray-900 dark:text-white flex items-center space-x-2">
          <History className="w-6 h-6 text-emerald-600" />
          <span>物品流转操作流水</span>
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">记录每位家庭成员的操作记录，全流程可追溯</p>
      </div>

      {/* Filter Tabs */}
      <div className="flex space-x-1.5 overflow-x-auto pb-1 no-scrollbar text-xs font-semibold">
        {[
          { label: '全部流水', value: 'ALL' },
          { label: '入库记录', value: 'INBOUND' },
          { label: '日常消耗', value: 'CONSUME' },
          { label: '过期丢弃', value: 'DISCARD' },
          { label: '补货记录', value: 'RESTOCK' },
          { label: '空间转移', value: 'TRANSFER' },
          { label: '库存调整', value: 'ADJUST' },
        ].map((tab) => (
          <button
            key={tab.value}
            onClick={() => setFilterType(tab.value)}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition ${
              filterType === tab.value
                ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/20'
                : 'bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Logs List */}
      {loading ? (
        <div className="py-16 text-center text-sm text-gray-400">正在查询操作记录...</div>
      ) : filteredLogs.length === 0 ? (
        <div className="py-16 text-center text-sm text-gray-400 bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800">
          暂无相关操作流水
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredLogs.map((log) => {
            const isPositive = log.changeQuantity > 0;
            return (
              <div
                key={log.id}
                className="bg-white dark:bg-gray-900 p-3.5 rounded-2xl border border-gray-200 dark:border-gray-800 flex items-center justify-between shadow-sm"
              >
                <div className="space-y-1 min-w-0 pr-2">
                  <div className="flex items-center space-x-2">
                    <StockLogBadge type={log.type} />
                    <Link
                      href={`/items/${log.itemId}`}
                      className="font-bold text-sm text-gray-900 dark:text-white truncate hover:underline"
                    >
                      {log.itemName}
                    </Link>
                  </div>

                  <div className="flex items-center space-x-2 text-xs text-gray-500">
                    <span className="text-gray-700 dark:text-gray-300 font-medium">
                      {log.reason || getStockLogDefaultReason(log.type)}
                    </span>
                  </div>

                  <div className="flex items-center space-x-2 text-[11px] text-gray-400">
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                      {log.userName}
                    </span>
                    <span>•</span>
                    <span>{formatDateTime(log.createdAt)}</span>
                  </div>
                </div>

                <div className="flex items-center space-x-3 flex-shrink-0">
                  <div className="text-right">
                    {log.changeQuantity !== 0 ? (
                      <div
                        className={`text-base font-extrabold font-mono ${
                          isPositive ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {isPositive ? `+${log.changeQuantity}` : log.changeQuantity}
                      </div>
                    ) : null}
                    <div className="text-[10px] text-gray-400 mt-0.5">
                      结存: {log.remainingQuantity}
                    </div>
                  </div>

                  {canRevokeLog(log) && (
                    <button
                      disabled={revokingId === log.id}
                      onClick={() => handleRevokeLog(log)}
                      className="px-2.5 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-950/40 text-gray-600 dark:text-gray-300 text-xs font-semibold flex items-center space-x-1 transition active:scale-95 disabled:opacity-40"
                      title="撤销此记录并回滚库存"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
                      <span>{revokingId === log.id ? '撤销中...' : '撤销'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
