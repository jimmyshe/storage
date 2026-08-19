'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search,
  Plus,
  Minus,
  Barcode,
  Camera,
  AlertTriangle,
  Clock,
  Package,
  MapPin,
  Tag,
  Filter,
  CheckCircle2,
  ChevronRight,
  TrendingDown,
  Sparkles,
  X,
} from 'lucide-react';
import { Item, Category, Location } from '@/types';
import ExpiryBadge from '@/components/ExpiryBadge';
import BarcodeScannerModal from '@/components/BarcodeScannerModal';

export default function HomePage() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedLocation, setSelectedLocation] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ALL'>('ACTIVE');

  // Scanner modal
  const [showScanner, setShowScanner] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  // Undo Toast state
  const [undoToast, setUndoToast] = useState<{
    visible: boolean;
    message: string;
    logId: string;
  } | null>(null);
  const undoTimerRef = React.useRef<NodeJS.Timeout | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      params.append('stats', 'true');
      if (selectedCategory) params.append('categoryId', selectedCategory);
      if (selectedLocation) params.append('locationId', selectedLocation);
      if (search.trim()) params.append('search', search.trim());
      if (statusFilter !== 'ALL') params.append('status', statusFilter);

      const [resItems, resCats, resLocs] = await Promise.all([
        fetch(`/api/items?${params.toString()}`),
        fetch('/api/categories'),
        fetch('/api/locations'),
      ]);

      const dataItems = await resItems.json();
      const dataCats = await resCats.json();
      const dataLocs = await resLocs.json();

      setItems(dataItems.items || []);
      setStats(dataItems.stats || null);
      setCategories(dataCats.categories || []);
      setLocations(dataLocs.locations || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, selectedLocation, search, statusFilter]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Quick 1-click deduct
  const handleQuickDeduct = async (e: React.MouseEvent, item: Item) => {
    e.stopPropagation();
    if (item.quantity <= 0) return;

    setActionLoadingId(item.id);
    try {
      const res = await fetch('/api/stock/consume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemId: item.id,
          quantity: 1,
          type: 'CONSUME',
          reason: '快捷消耗 1 件',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '消耗记录失败');
      await fetchData();

      if (data.logId) {
        if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
        setUndoToast({
          visible: true,
          message: `已消耗 1 ${item.unit} ${item.name}`,
          logId: data.logId,
        });
        undoTimerRef.current = setTimeout(() => {
          setUndoToast(null);
        }, 5000);
      }
    } catch (err: any) {
      alert(err.message || '操作失败');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleUndoConsume = async (logId: string) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    try {
      const res = await fetch('/api/stock/logs/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '撤销失败');
      setUndoToast(null);
      await fetchData();
    } catch (err: any) {
      alert(err.message || '撤销操作失败');
    }
  };

  // Barcode scanned on Home
  const handleBarcodeScanned = async (code: string) => {
    setShowScanner(false);
    try {
      const res = await fetch(`/api/items/barcode/${encodeURIComponent(code)}`);
      const data = await res.json();
      if (data.found && data.item) {
        router.push(`/items/${data.item.id}`);
      } else {
        if (confirm(`未找到条码 [${code}] 的物品，是否立即入库新建？`)) {
          router.push(`/inbound?barcode=${encodeURIComponent(code)}`);
        }
      }
    } catch (err) {
      alert('条码检索异常');
    }
  };

  return (
    <div className="p-4 space-y-4">
      {/* Overview Stats Cards */}
      {stats && (
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
          <div className="bg-white dark:bg-gray-900 p-3 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between text-gray-500 dark:text-gray-400">
              <span className="text-[11px] font-medium">在库物品</span>
              <Package className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <div className="mt-1">
              <span className="text-xl font-bold text-gray-900 dark:text-white">{stats.totalItems}</span>
              <span className="text-[10px] text-gray-400 ml-1">种</span>
            </div>
          </div>

          <Link
            href="/expiry?tab=critical"
            className="bg-white dark:bg-gray-900 p-3 rounded-2xl border border-rose-100 dark:border-rose-950/50 shadow-sm flex flex-col justify-between hover:border-rose-300 transition"
          >
            <div className="flex items-center justify-between text-rose-600 dark:text-rose-400">
              <span className="text-[11px] font-medium">临期预警</span>
              <Clock className="w-3.5 h-3.5" />
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-xl font-bold text-rose-600 dark:text-rose-400">{stats.criticalCount}</span>
              <span className="text-[10px] text-rose-500">7天内</span>
            </div>
          </Link>

          <Link
            href="/expiry?tab=expired"
            className="bg-white dark:bg-gray-900 p-3 rounded-2xl border border-red-100 dark:border-red-950/50 shadow-sm flex flex-col justify-between hover:border-red-300 transition"
          >
            <div className="flex items-center justify-between text-red-600 dark:text-red-400">
              <span className="text-[11px] font-medium">已过期</span>
              <AlertTriangle className="w-3.5 h-3.5" />
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-xl font-bold text-red-600 dark:text-red-400">{stats.expiredCount}</span>
              <span className="text-[10px] text-red-500">需处理</span>
            </div>
          </Link>

          <div className="hidden sm:flex bg-white dark:bg-gray-900 p-3 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm flex-col justify-between">
            <div className="flex items-center justify-between text-gray-500 dark:text-gray-400">
              <span className="text-[11px] font-medium">本月消耗</span>
              <TrendingDown className="w-3.5 h-3.5 text-blue-600" />
            </div>
            <div className="mt-1">
              <span className="text-xl font-bold text-gray-900 dark:text-white">{stats.monthlyConsumption ?? stats.monthlyOutbound ?? 0}</span>
              <span className="text-[10px] text-gray-400 ml-1">次</span>
            </div>
          </div>
        </div>
      )}

      {/* Quick Search & Scan Bar */}
      <div className="flex items-center space-x-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="搜索物品名称、条码或备注..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm focus:outline-none focus:border-emerald-500 transition shadow-sm"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400 hover:text-gray-600"
            >
              清空
            </button>
          )}
        </div>

        <button
          onClick={() => setShowScanner(true)}
          className="p-2.5 rounded-2xl bg-emerald-600 text-white hover:bg-emerald-500 flex items-center justify-center shadow-sm shadow-emerald-600/30 active:scale-95 transition"
          title="扫码查找"
        >
          <Barcode className="w-5 h-5" />
        </button>
      </div>

      {/* Category Pills Slider */}
      <div className="flex items-center space-x-2 overflow-x-auto pb-1 no-scrollbar pt-1">
        <button
          onClick={() => setSelectedCategory('')}
          className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
            selectedCategory === ''
              ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/20'
              : 'bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50'
          }`}
        >
          全部品类
        </button>
        {categories.map((cat) => {
          const isSelected = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(isSelected ? '' : cat.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center space-x-1 whitespace-nowrap transition-all ${
                isSelected
                  ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/20'
                  : 'bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50'
              }`}
            >
              <span>{cat.icon}</span>
              <span>{cat.name}</span>
            </button>
          );
        })}
      </div>

      {/* Location Filter & Status Toggle Row */}
      <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300 pt-1">
        <div className="flex items-center space-x-2 max-w-[65%]">
          <MapPin className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
          <select
            value={selectedLocation}
            onChange={(e) => setSelectedLocation(e.target.value)}
            className="bg-transparent border-b border-gray-300 dark:border-gray-700 pb-0.5 text-xs focus:outline-none truncate"
          >
            <option value="">全部存放位置</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.path || loc.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center bg-gray-200/60 dark:bg-gray-800 p-0.5 rounded-lg">
          <button
            onClick={() => setStatusFilter('ACTIVE')}
            className={`px-2 py-1 rounded-md font-medium transition ${
              statusFilter === 'ACTIVE'
                ? 'bg-white dark:bg-gray-700 text-emerald-700 dark:text-emerald-300 shadow-sm'
                : 'text-gray-500'
            }`}
          >
            在库
          </button>
          <button
            onClick={() => setStatusFilter('ALL')}
            className={`px-2 py-1 rounded-md font-medium transition ${
              statusFilter === 'ALL'
                ? 'bg-white dark:bg-gray-700 text-emerald-700 dark:text-emerald-300 shadow-sm'
                : 'text-gray-500'
            }`}
          >
            全部
          </button>
        </div>
      </div>

      {/* Items List / Grid */}
      {loading ? (
        <div className="py-20 text-center text-sm text-gray-400">正在加载物品清单...</div>
      ) : items.length === 0 ? (
        <div className="py-16 text-center bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800 p-8 space-y-4">
          <div className="w-16 h-16 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center mx-auto text-2xl">
            📦
          </div>
          <div>
            <h4 className="font-bold text-gray-900 dark:text-white">暂无匹配物品</h4>
            <p className="text-xs text-gray-500 mt-1">没有找到符合筛选条件的家庭物品记录</p>
          </div>
          <Link
            href="/inbound"
            className="inline-flex items-center space-x-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 shadow-sm shadow-emerald-600/30 transition"
          >
            <Plus className="w-4 h-4" />
            <span>立即录入新物品</span>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {items.map((item) => {
            const hasPhoto = item.images && item.images.length > 0;
            const isDepleted = item.status === 'DEPLETED' || item.quantity <= 0;

            return (
              <div
                key={item.id}
                onClick={() => router.push(`/items/${item.id}`)}
                className={`group relative bg-white dark:bg-gray-900 rounded-2xl border p-3.5 flex space-x-3.5 cursor-pointer hover:border-emerald-400 dark:hover:border-emerald-600 transition shadow-sm ${
                  isDepleted
                    ? 'border-gray-200 dark:border-gray-800 opacity-60 bg-gray-50 dark:bg-gray-900/50'
                    : 'border-gray-200 dark:border-gray-800'
                }`}
              >
                {/* Image Thumbnail */}
                <div className="w-20 h-20 rounded-xl overflow-hidden bg-gray-100 dark:bg-gray-800 flex-shrink-0 relative border border-gray-100 dark:border-gray-800">
                  {hasPhoto ? (
                    <img src={item.images[0]} alt={item.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-gray-400 text-2xl">
                      {item.categoryIcon || '📦'}
                    </div>
                  )}
                  {item.images && item.images.length > 1 && (
                    <span className="absolute bottom-1 right-1 bg-black/60 text-white text-[9px] px-1 rounded font-medium">
                      +{item.images.length}
                    </span>
                  )}
                </div>

                {/* Information */}
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between">
                      <h3 className="font-bold text-sm text-gray-900 dark:text-white truncate pr-1">
                        {item.name}
                      </h3>
                      <div className="flex-shrink-0 flex items-center space-x-1">
                        <ExpiryBadge
                          expiryDate={item.expiryDate}
                          openedAt={item.openedAt}
                          paoDays={item.paoDays}
                        />
                      </div>
                    </div>

                    <div className="mt-1 flex items-center space-x-1.5 text-xs text-gray-500 dark:text-gray-400 truncate">
                      <span className="bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded text-[10px] text-gray-600 dark:text-gray-300">
                        {item.categoryName || '未分类'}
                      </span>
                      {item.paoDays && (
                        <span
                          className={`text-[9px] px-1 py-0.5 rounded font-medium ${
                            item.openedAt
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                              : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                          }`}
                        >
                          {item.openedAt ? '已开封' : '未开封'}
                        </span>
                      )}
                      <span className="truncate flex items-center">
                        <MapPin className="w-3 h-3 text-gray-400 mr-0.5 inline flex-shrink-0" />
                        {item.locationPath || item.locationName || '未定位置'}
                      </span>
                    </div>
                  </div>

                  {/* Quantity & Quick Actions */}
                  <div className="mt-2 pt-2 border-t border-gray-100 dark:border-gray-800/80 flex items-center justify-between">
                    <div className="flex items-baseline space-x-1">
                      <span className="text-xs text-gray-400">余量:</span>
                      <span
                        className={`text-base font-extrabold ${
                          isDepleted ? 'text-gray-400 line-through' : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {item.quantity}
                      </span>
                      <span className="text-xs text-gray-500">{item.unit}</span>
                    </div>

                    <div className="flex items-center space-x-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        title="消耗 1 件"
                        disabled={item.quantity <= 0 || actionLoadingId === item.id}
                        onClick={(e) => handleQuickDeduct(e, item)}
                        className="px-2 py-1 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/50 text-gray-600 dark:text-gray-300 flex items-center space-x-1 text-xs font-semibold transition active:scale-95 disabled:opacity-30"
                      >
                        <Minus className="w-3 h-3" />
                        <span>消耗 1</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Instant Undo Toast */}
      {undoToast && (
        <div className="fixed bottom-20 left-4 right-4 max-w-md mx-auto z-50 bg-gray-900/95 dark:bg-gray-800/95 text-white backdrop-blur px-4 py-3 rounded-2xl shadow-xl border border-gray-700 flex items-center justify-between animate-in slide-in-from-bottom-3">
          <div className="flex items-center space-x-2 text-xs truncate mr-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span className="truncate">{undoToast.message}</span>
          </div>
          <div className="flex items-center space-x-2 flex-shrink-0">
            <button
              onClick={() => handleUndoConsume(undoToast.logId)}
              className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-amber-300 font-bold text-xs active:scale-95 transition"
            >
              撤销
            </button>
            <button
              onClick={() => setUndoToast(null)}
              className="p-1 text-gray-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Barcode scanner popup */}
      {showScanner && (
        <BarcodeScannerModal
          title="扫码查找物品"
          onClose={() => setShowScanner(false)}
          onScan={handleBarcodeScanned}
        />
      )}
    </div>
  );
}
