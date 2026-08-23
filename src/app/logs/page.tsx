'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  History,
  ArrowUpRight,
  ArrowDownRight,
  Trash2,
  MoveRight,
  Sliders,
  User as UserIcon,
  Calendar,
  Package,
  RotateCcw,
} from 'lucide-react';
import { StockLog, StockLogType } from '@/types';
import { formatDateTime } from '@/lib/utils';
import { revoke } from '@/lib/stockActions';

export default function LogsPage() {
  const [logs, setLogs] = useState<StockLog[]>([]);
  const [filterType, setFilterType] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const fetchLogs = async () => {
    try {
      const res = await fetch('/api/stock/logs?limit=200');
      const data = await res.json();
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
    const deductQty = Math.abs(log.changeQuantity);
    if (!confirm(`确定撤销此条【${log.reason || '消耗'}】记录，并将【${log.itemName}】库存恢复 +${deductQty} 吗？`)) {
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

  const renderTypeBadge = (type: StockLogType) => {
    switch (type) {
      case 'INBOUND':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
            <ArrowDownRight className="w-3 h-3 mr-0.5" />
            入库
          </span>
        );
      case 'CONSUME':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
            <ArrowUpRight className="w-3 h-3 mr-0.5" />
            消耗
          </span>
        );
      case 'DISCARD':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
            <Trash2 className="w-3 h-3 mr-0.5" />
            丢弃
          </span>
        );
      case 'TRANSFER':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
            <MoveRight className="w-3 h-3 mr-0.5" />
            移位
          </span>
        );
      case 'RESTOCK':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-100 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300">
            <Package className="w-3 h-3 mr-0.5" />
            补货
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300">
            <Sliders className="w-3 h-3 mr-0.5" />
            调整
          </span>
        );
    }
  };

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
                    {renderTypeBadge(log.type)}
                    <Link
                      href={`/items/${log.itemId}`}
                      className="font-bold text-sm text-gray-900 dark:text-white truncate hover:underline"
                    >
                      {log.itemName}
                    </Link>
                  </div>

                  <div className="flex items-center space-x-2 text-xs text-gray-500">
                    <span className="text-gray-700 dark:text-gray-300 font-medium">{log.reason || '无说明'}</span>
                  </div>

                  <div className="flex items-center space-x-2 text-[11px] text-gray-400">
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">{log.userName}</span>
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
                    <div className="text-[10px] text-gray-400 mt-0.5">结存: {log.remainingQuantity}</div>
                  </div>

                  {(log.type === 'CONSUME' || log.type === 'DISCARD') && (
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
