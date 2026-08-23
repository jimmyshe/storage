'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Edit3,
  Trash2,
  MapPin,
  Tag,
  Calendar,
  DollarSign,
  Clock,
  User,
  Plus,
  Minus,
  PackageMinus,
  PackagePlus,
  FileText,
  History,
  X,
  Check,
  Sparkles,
} from 'lucide-react';
import { Item, StockLog } from '@/types';
import ExpiryBadge from '@/components/ExpiryBadge';
import UndoToast from '@/components/UndoToast';
import { useUndoToast } from '@/components/useUndoToast';
import { formatDateTime, formatDate } from '@/lib/utils';
import { consume, discard, restock } from '@/lib/stockActions';

export default function ItemDetailPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const [item, setItem] = useState<Item | null>(null);
  const [logs, setLogs] = useState<StockLog[]>([]);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [openToggling, setOpenToggling] = useState(false);

  // Consume / Discard Modal State
  const [showModal, setShowModal] = useState(false);
  const [consumeType, setConsumeType] = useState<'CONSUME' | 'DISCARD'>('CONSUME');
  const [consumeQty, setConsumeQty] = useState<number | ''>(1);
  const [consumeReason, setConsumeReason] = useState<string>('正常日常消耗');
  const [customReason, setCustomReason] = useState<string>('');
  const [modalSubmitting, setModalSubmitting] = useState(false);

  // Restock Modal State
  const [showRestockModal, setShowRestockModal] = useState(false);
  const [restockQty, setRestockQty] = useState<number | ''>(1);
  const [restockReason, setRestockReason] = useState<string>('日常补货');
  const [restockCustomReason, setRestockCustomReason] = useState<string>('');
  const [restockSubmitting, setRestockSubmitting] = useState(false);

  const fetchItemData = async () => {
    try {
      const [resItem, resLogs] = await Promise.all([
        fetch(`/api/items/${params.id}`),
        fetch(`/api/stock/logs?itemId=${params.id}`),
      ]);
      const dataItem = await resItem.json();
      const dataLogs = await resLogs.json();

      if (!resItem.ok) {
        throw new Error(dataItem.error || '物品不存在');
      }

      setItem(dataItem.item);
      setLogs(dataLogs.logs || []);
    } catch (e: any) {
      alert(e.message || '加载物品失败');
      router.push('/');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItemData();
  }, [params.id]);

  const { toast: undoToast, showUndo, undo: undoAction, dismiss: dismissUndo } = useUndoToast(fetchItemData);

  const handleToggleOpen = async () => {
    if (!item) return;
    setOpenToggling(true);
    try {
      const isNowOpened = !item.openedAt;
      const res = await fetch(`/api/items/${item.id}/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ opened: isNowOpened }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '操作失败');
      await fetchItemData();
    } catch (err: any) {
      alert(err.message || '标记开封失败');
    } finally {
      setOpenToggling(false);
    }
  };

  const handleDeductOne = async () => {
    if (!item || item.quantity <= 0) return;
    setActionLoading(true);
    try {
      const { logId } = await consume({ itemId: item.id, quantity: 1, reason: '快捷消耗 1 件' });
      await fetchItemData();
      showUndo(`已消耗 1 ${item.unit} ${item.name}`, logId);
    } catch (err: any) {
      alert(err.message || '操作失败');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRestockOne = async () => {
    if (!item) return;
    setActionLoading(true);
    try {
      const { logId } = await restock({ itemId: item.id, quantity: 1, reason: '快捷补货 1 件' });
      await fetchItemData();
      showUndo(`已补货 1 ${item.unit} ${item.name}`, logId);
    } catch (err: any) {
      alert(err.message || '操作失败');
    } finally {
      setActionLoading(false);
    }
  };

  const openRestockModal = () => {
    if (!item) return;
    setRestockQty(1);
    setRestockReason('日常补货');
    setRestockCustomReason('');
    setShowRestockModal(true);
  };

  const handleRestockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    if (!restockQty || restockQty <= 0) {
      alert('数量必须大于 0');
      return;
    }

    setRestockSubmitting(true);
    try {
      const actualReason = restockCustomReason.trim() || restockReason;
      const { logId } = await restock({
        itemId: item.id,
        quantity: restockQty,
        reason: actualReason,
      });

      setShowRestockModal(false);
      await fetchItemData();
      showUndo(`已补货 ${restockQty} ${item.unit} ${item.name}`, logId);
    } catch (err: any) {
      alert(err.message || '操作失败');
    } finally {
      setRestockSubmitting(false);
    }
  };

  const openConsumeModal = (type: 'CONSUME' | 'DISCARD' = 'CONSUME') => {
    if (!item) return;
    setConsumeType(type);
    setConsumeQty(1);
    setConsumeReason(type === 'DISCARD' ? '过期或损坏丢弃' : '正常日常消耗');
    setCustomReason('');
    setShowModal(true);
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    if (!consumeQty || consumeQty <= 0) {
      alert('数量必须大于 0');
      return;
    }

    setModalSubmitting(true);
    try {
      const actualReason = customReason.trim() || consumeReason;
      const action = consumeType === 'DISCARD' ? discard : consume;
      const { logId } = await action({
        itemId: item.id,
        quantity: consumeQty,
        reason: actualReason,
      });

      setShowModal(false);
      await fetchItemData();
      showUndo(
        `${consumeType === 'DISCARD' ? '已丢弃' : '已消耗'} ${consumeQty} ${item.unit} ${item.name}`,
        logId
      );
    } catch (err: any) {
      alert(err.message || '操作失败');
    } finally {
      setModalSubmitting(false);
    }
  };

  const handleDeleteItem = async () => {
    if (!confirm('确定要彻底删除该物品吗？删除后不可恢复。')) return;

    try {
      const res = await fetch(`/api/items/${params.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '删除失败');
      router.push('/');
    } catch (err: any) {
      alert(err.message || '删除失败');
    }
  };

  if (loading || !item) {
    return <div className="py-24 text-center text-sm text-gray-400">正在加载物品详情...</div>;
  }

  const hasPhotos = item.images && item.images.length > 0;
  const isDepleted = item.status === 'DEPLETED' || item.quantity <= 0;
  // 仅无保质期(无到期日且无开封保质期)的物品可直接补货,其余走入库新建批次
  const isRestockable = item.expiryDate == null && item.paoDays == null;

  return (
    <div className="p-4 max-w-2xl mx-auto space-y-4">
      {/* Top action bar */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => router.back()}
          className="p-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 flex items-center space-x-1 text-xs font-semibold shadow-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>返回</span>
        </button>

        <div className="flex items-center space-x-2">
          <Link
            href={`/items/${item.id}/edit`}
            className="p-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 flex items-center space-x-1 text-xs font-semibold shadow-sm"
          >
            <Edit3 className="w-4 h-4" />
            <span>编辑信息/调整库存</span>
          </Link>

          <button
            onClick={handleDeleteItem}
            className="p-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center space-x-1 text-xs font-semibold shadow-sm"
          >
            <Trash2 className="w-4 h-4" />
            <span>删除</span>
          </button>
        </div>
      </div>

      {/* Photo Gallery & Hero */}
      <div className="bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800 overflow-hidden shadow-sm">
        {hasPhotos ? (
          <div className="space-y-2 p-3">
            <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-black/5 dark:bg-black/30 relative">
              <img
                src={item.images[activePhotoIdx]}
                alt={item.name}
                className="w-full h-full object-contain"
              />
            </div>
            {item.images.length > 1 && (
              <div className="flex space-x-2 overflow-x-auto pb-1">
                {item.images.map((img, idx) => (
                  <button
                    key={img + idx}
                    onClick={() => setActivePhotoIdx(idx)}
                    className={`w-16 h-16 rounded-xl overflow-hidden flex-shrink-0 border-2 transition ${
                      activePhotoIdx === idx
                        ? 'border-emerald-500 ring-2 ring-emerald-500/30'
                        : 'border-transparent opacity-60'
                    }`}
                  >
                    <img src={img} alt="缩略图" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="h-44 bg-gradient-to-br from-emerald-500/10 to-teal-500/10 flex flex-col items-center justify-center">
            <span className="text-5xl">{item.categoryIcon || '📦'}</span>
            <span className="text-xs text-gray-400 mt-2">暂无拍摄照片</span>
          </div>
        )}

        <div className="p-4 space-y-3">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">{item.name}</h1>
              <div className="flex items-center space-x-2 text-xs text-gray-500">
                <span className="bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded-md font-medium text-gray-700 dark:text-gray-300">
                  {item.categoryName}
                </span>
                <span>•</span>
                <span className="flex items-center text-emerald-700 dark:text-emerald-400 font-medium">
                  <MapPin className="w-3.5 h-3.5 mr-0.5" />
                  {item.locationPath || item.locationName}
                </span>
              </div>

              {/* PAO Status Tag in Hero */}
              {item.paoDays && (
                <div className="flex items-center space-x-2 pt-1 text-xs">
                  <span
                    className={`px-2 py-0.5 rounded-md font-bold text-[11px] ${
                      item.openedAt
                        ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                        : 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300'
                    }`}
                  >
                    {item.openedAt ? `已开封 (${formatDate(item.openedAt)})` : '未开封 (密封)'}
                  </span>
                  <button
                    disabled={openToggling}
                    onClick={handleToggleOpen}
                    className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline font-semibold disabled:opacity-50"
                  >
                    {openToggling ? '处理中...' : item.openedAt ? '设为未开封' : '点击标记开封'}
                  </button>
                </div>
              )}
            </div>

            <ExpiryBadge
              expiryDate={item.expiryDate}
              openedAt={item.openedAt}
              paoDays={item.paoDays}
            />
          </div>

          {/* Quantity & Fast Action Bar */}
          <div className="p-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/80 flex items-center justify-between">
            <div>
              <span className="text-xs text-emerald-800 dark:text-emerald-300 font-medium">当前库存余量</span>
              <div className="flex items-baseline space-x-1.5 mt-0.5">
                <span className={`text-3xl font-black ${isDepleted ? 'text-gray-400' : 'text-emerald-700 dark:text-emerald-300'}`}>
                  {item.quantity}
                </span>
                <span className="text-sm font-bold text-gray-500">{item.unit}</span>
                {isDepleted && (
                  <span className="ml-2 text-xs px-2 py-0.5 rounded bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
                    已耗尽
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center space-x-1.5">
              <button
                disabled={item.quantity <= 0 || actionLoading}
                onClick={handleDeductOne}
                className="px-2.5 py-2 rounded-xl bg-white dark:bg-gray-900 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 text-xs font-bold flex items-center space-x-1 shadow-sm active:scale-95 disabled:opacity-40"
                title="快速消耗 1 件"
              >
                <Minus className="w-3.5 h-3.5" />
                <span>消耗 1</span>
              </button>

              <button
                disabled={item.quantity <= 0}
                onClick={() => openConsumeModal('CONSUME')}
                className="px-2.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center space-x-1 disabled:opacity-40"
              >
                <PackageMinus className="w-3.5 h-3.5" />
                <span>记录消耗/丢弃</span>
              </button>

              {isRestockable && (
                <>
                  <button
                    disabled={actionLoading}
                    onClick={handleRestockOne}
                    className="px-2.5 py-2 rounded-xl bg-white dark:bg-gray-900 border border-emerald-200 dark:border-emerald-900/50 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 text-xs font-bold flex items-center space-x-1 shadow-sm active:scale-95 disabled:opacity-40"
                    title="快速补货 1 件"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>补货 1</span>
                  </button>

                  <button
                    onClick={openRestockModal}
                    className="px-2.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center space-x-1"
                  >
                    <PackagePlus className="w-3.5 h-3.5" />
                    <span>记录补货</span>
                  </button>
                </>
              )}

              <Link
                href={`/inbound?templateItemId=${item.id}`}
                className="px-2.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center space-x-1 shadow-sm shadow-emerald-600/30 active:scale-95"
                title="以当前物品信息录入新购买批次"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>录入新批次</span>
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Consumption / Discard Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800 max-w-md w-full p-5 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-800">
              <h3 className="font-bold text-base text-gray-900 dark:text-white flex items-center space-x-2">
                <PackageMinus className="w-5 h-5 text-rose-500" />
                <span>扣减库存记录 - {item.name}</span>
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="p-1.5 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleModalSubmit} className="space-y-4">
              {/* Type Switcher */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 dark:bg-gray-800 rounded-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setConsumeType('CONSUME');
                    setConsumeReason('正常日常消耗');
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5 ${
                    consumeType === 'CONSUME'
                      ? 'bg-white dark:bg-gray-700 text-emerald-700 dark:text-emerald-300 shadow-sm'
                      : 'text-gray-500'
                  }`}
                >
                  <PackageMinus className="w-4 h-4" />
                  <span>日常消耗</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setConsumeType('DISCARD');
                    setConsumeReason('过期或变质报废');
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5 ${
                    consumeType === 'DISCARD'
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'text-gray-500'
                  }`}
                >
                  <Trash2 className="w-4 h-4" />
                  <span>过期/损坏丢弃</span>
                </button>
              </div>

              {/* Quantity input */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-gray-700 dark:text-gray-300">
                    {consumeType === 'CONSUME' ? '消耗数量' : '丢弃数量'} (当前剩余: <span className="text-emerald-600 font-extrabold">{item.quantity} {item.unit}</span>)
                  </label>
                  <button
                    type="button"
                    onClick={() => setConsumeQty(item.quantity)}
                    className="text-xs text-rose-600 font-semibold hover:underline"
                  >
                    全部{consumeType === 'CONSUME' ? '用完' : '丢弃'} ({item.quantity})
                  </button>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setConsumeQty(Math.max(1, (consumeQty || 1) - 1))}
                    className="w-11 h-11 shrink-0 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 text-lg font-bold flex items-center justify-center active:scale-95"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="1"
                    max={item.quantity}
                    step="any"
                    required
                    value={consumeQty}
                    onChange={(e) =>
                      setConsumeQty(
                        e.target.value === ''
                          ? ''
                          : Math.min(item.quantity, Math.max(1, Number(e.target.value)))
                      )
                    }
                    className="flex-1 min-w-0 h-11 text-center font-bold text-base rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 focus:outline-none focus:border-rose-500"
                  />
                  <button
                    type="button"
                    onClick={() => setConsumeQty(Math.min(item.quantity, (consumeQty || 0) + 1))}
                    className="w-11 h-11 shrink-0 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 text-lg font-bold flex items-center justify-center active:scale-95"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Reasons preset */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                  {consumeType === 'CONSUME' ? '消耗原因' : '报废原因'}
                </label>

                <div className="flex flex-wrap gap-1.5">
                  {(consumeType === 'CONSUME'
                    ? ['正常日常消耗', '烹饪使用', '家庭清洁', '转赠亲友', '借出他人']
                    : ['已过保质期', '受潮变质', '包装破损', '不再需要丢弃']
                  ).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        setConsumeReason(r);
                        setCustomReason('');
                      }}
                      className={`text-xs px-2.5 py-1 rounded-lg transition ${
                        consumeReason === r && !customReason
                          ? 'bg-rose-600 text-white font-medium shadow-sm'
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
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-xs focus:outline-none focus:border-rose-500"
                />
              </div>

              {/* Submit Buttons */}
              <div className="flex space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="py-2.5 px-4 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-600 dark:text-gray-300"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={modalSubmitting}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-rose-600/30 active:scale-[0.98] transition flex items-center justify-center space-x-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {modalSubmitting
                      ? '正在提交...'
                      : `确认${consumeType === 'CONSUME' ? '消耗' : '丢弃'} (${consumeQty} ${item.unit})`}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Restock Modal */}
      {showRestockModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800 max-w-md w-full p-5 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-800">
              <h3 className="font-bold text-base text-gray-900 dark:text-white flex items-center space-x-2">
                <PackagePlus className="w-5 h-5 text-emerald-500" />
                <span>记录补货 - {item.name}</span>
              </h3>
              <button
                onClick={() => setShowRestockModal(false)}
                className="p-1.5 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRestockSubmit} className="space-y-4">
              {/* Quantity input */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-gray-700 dark:text-gray-300">
                    补货数量 (当前剩余: <span className="text-emerald-600 font-extrabold">{item.quantity} {item.unit}</span>)
                  </label>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setRestockQty(Math.max(1, (restockQty || 1) - 1))}
                    className="w-11 h-11 shrink-0 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 text-lg font-bold flex items-center justify-center active:scale-95"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    value={restockQty}
                    onChange={(e) =>
                      setRestockQty(
                        e.target.value === '' ? '' : Math.max(1, Number(e.target.value))
                      )
                    }
                    className="flex-1 min-w-0 h-11 text-center font-bold text-base rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => setRestockQty((restockQty || 0) + 1)}
                    className="w-11 h-11 shrink-0 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 text-lg font-bold flex items-center justify-center active:scale-95"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Reasons preset */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                  补货原因
                </label>

                <div className="flex flex-wrap gap-1.5">
                  {['日常补货', '整箱/整提购入', '赠品/他人赠送'].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        setRestockReason(r);
                        setRestockCustomReason('');
                      }}
                      className={`text-xs px-2.5 py-1 rounded-lg transition ${
                        restockReason === r && !restockCustomReason
                          ? 'bg-emerald-600 text-white font-medium shadow-sm'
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
                  value={restockCustomReason}
                  onChange={(e) => setRestockCustomReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-xs focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Submit Buttons */}
              <div className="flex space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRestockModal(false)}
                  className="py-2.5 px-4 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-600 dark:text-gray-300"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={restockSubmitting}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-emerald-600/30 active:scale-[0.98] transition flex items-center justify-center space-x-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {restockSubmitting
                      ? '正在提交...'
                      : `确认补货 (+${restockQty} ${item.unit})`}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Item Metadata Details Card */}
      <div className="bg-white dark:bg-gray-900 p-4 rounded-3xl border border-gray-200 dark:border-gray-800 space-y-3">
        <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">物品信息详情</h3>

        <div className="grid grid-cols-2 gap-3 text-xs">
          {/* PAO Section if configured */}
          {item.paoDays && (
            <div className="space-y-1.5 p-3 rounded-2xl bg-amber-50/60 dark:bg-amber-950/20 col-span-2 border border-amber-200/60 dark:border-amber-900/50">
              <div className="flex items-center justify-between text-xs">
                <span className="text-amber-800 dark:text-amber-300 font-bold flex items-center">
                  <Sparkles className="w-3.5 h-3.5 mr-1 text-amber-600" />
                  开封后保质期 (PAO)
                </span>
                <span className="font-bold text-amber-900 dark:text-amber-200 font-mono">
                  开封后 {item.paoDays} 天内有效
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-gray-600 dark:text-gray-400 pt-1 border-t border-amber-200/40 dark:border-amber-900/30">
                <span>当前状态: <strong>{item.openedAt ? `已开封 (${formatDate(item.openedAt)})` : '未开封'}</strong></span>
                <span>动态实际截止: <strong className="text-amber-700 dark:text-amber-300 font-mono">{item.effectiveExpiryDate ? formatDate(item.effectiveExpiryDate) : '未设置'}</strong></span>
              </div>
            </div>
          )}

          <div className="space-y-1 p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/40">
            <span className="text-gray-400 flex items-center">
              <Calendar className="w-3.5 h-3.5 mr-1" />
              未开封原始保质期
            </span>
            <span className="font-bold text-gray-800 dark:text-gray-200">
              {item.expiryDate ? formatDate(item.expiryDate) : '未设置'}
            </span>
          </div>

          <div className="space-y-1 p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/40">
            <span className="text-gray-400 flex items-center">
              <Calendar className="w-3.5 h-3.5 mr-1" />
              生产日期
            </span>
            <span className="font-bold text-gray-800 dark:text-gray-200">
              {item.productionDate ? formatDate(item.productionDate) : '未设置'}
            </span>
          </div>

          <div className="space-y-1 p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/40">
            <span className="text-gray-400 flex items-center">
              <DollarSign className="w-3.5 h-3.5 mr-1" />
              购入单价
            </span>
            <span className="font-bold text-gray-800 dark:text-gray-200">
              {item.price !== null ? `¥ ${item.price}` : '未记录'}
            </span>
          </div>

          <div className="space-y-1 p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/40">
            <span className="text-gray-400 flex items-center">
              <User className="w-3.5 h-3.5 mr-1" />
              录入成员
            </span>
            <span className="font-bold text-gray-800 dark:text-gray-200">
              {item.creatorName || item.createdBy}
            </span>
          </div>

          <div className="space-y-1 p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/40">
            <span className="text-gray-400 flex items-center">
              <Clock className="w-3.5 h-3.5 mr-1" />
              录入时间
            </span>
            <span className="font-bold text-gray-800 dark:text-gray-200">
              {formatDateTime(item.createdAt)}
            </span>
          </div>
        </div>

        {item.notes && (
          <div className="pt-2">
            <span className="text-xs text-gray-400 block mb-1">备注说明</span>
            <p className="p-3 rounded-2xl bg-gray-50 dark:bg-gray-800/40 text-xs text-gray-700 dark:text-gray-300 leading-relaxed whitespace-pre-wrap">
              {item.notes}
            </p>
          </div>
        )}
      </div>

      {/* Stock Logs specific to this item */}
      <div className="bg-white dark:bg-gray-900 p-4 rounded-3xl border border-gray-200 dark:border-gray-800 space-y-3">
        <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center space-x-1.5">
          <History className="w-4 h-4 text-emerald-600" />
          <span>流转历史流水 ({logs.length})</span>
        </h3>

        {logs.length === 0 ? (
          <div className="py-6 text-center text-xs text-gray-400">暂无流水记录</div>
        ) : (
          <div className="space-y-2">
            {logs.map((log) => (
              <div
                key={log.id}
                className="p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/40 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="flex items-center space-x-1.5 font-medium text-gray-800 dark:text-gray-200">
                    <span>{log.userName}:</span>
                    <span>{log.reason || (log.type === 'CONSUME' ? '日常消耗' : log.type === 'DISCARD' ? '过期丢弃' : log.type)}</span>
                  </div>
                  <span className="text-[10px] text-gray-400">{formatDateTime(log.createdAt)}</span>
                </div>

                <div className="text-right">
                  <span
                    className={`font-mono font-bold ${
                      log.changeQuantity > 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {log.changeQuantity > 0 ? `+${log.changeQuantity}` : log.changeQuantity}
                  </span>
                  <span className="text-[10px] text-gray-400 block">余量 {log.remainingQuantity}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Instant Undo Toast */}
      <UndoToast toast={undoToast} onUndo={undoAction} onDismiss={dismissUndo} />
    </div>
  );
}