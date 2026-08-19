'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  PackagePlus,
  Barcode,
  Camera,
  Calendar,
  Layers,
  MapPin,
  Tag,
  DollarSign,
  FileText,
  Sparkles,
  Check,
  RotateCcw,
} from 'lucide-react';
import ImageUploader from '@/components/ImageUploader';
import LocationSelector from '@/components/LocationSelector';
import CategorySelector from '@/components/CategorySelector';
import BarcodeScannerModal from '@/components/BarcodeScannerModal';
import dayjs from 'dayjs';

function InboundContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [unit, setUnit] = useState('件');
  const [images, setImages] = useState<string[]>([]);
  const [productionDate, setProductionDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [hasPao, setHasPao] = useState(false);
  const [paoDays, setPaoDays] = useState<number | ''>('');
  const [isOpened, setIsOpened] = useState(false);
  const [openedAt, setOpenedAt] = useState<string>(dayjs().format('YYYY-MM-DD'));
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');

  const [showScanner, setShowScanner] = useState(false);
  const [loading, setLoading] = useState(false);
  const [matchedExisting, setMatchedExisting] = useState<any | null>(null);

  // Check if barcode or templateItemId came from query
  useEffect(() => {
    const qBarcode = searchParams.get('barcode');
    if (qBarcode) {
      setBarcode(qBarcode);
      checkBarcode(qBarcode);
    }

    const qTemplateId = searchParams.get('templateItemId');
    if (qTemplateId) {
      loadTemplateItem(qTemplateId);
    }
  }, [searchParams]);

  const loadTemplateItem = async (templateId: string) => {
    try {
      const res = await fetch(`/api/items/${templateId}`);
      const data = await res.json();
      if (data.item) {
        setMatchedExisting(data.item);
        setName(data.item.name);
        if (data.item.barcode) setBarcode(data.item.barcode);
        if (data.item.categoryId) setCategoryId(data.item.categoryId);
        if (data.item.locationId) setLocationId(data.item.locationId);
        if (data.item.unit) setUnit(data.item.unit);
        if (data.item.images && data.item.images.length > 0) {
          setImages(data.item.images);
        }
        if (data.item.price) setPrice(String(data.item.price));
        if (data.item.paoDays) {
          setHasPao(true);
          setPaoDays(data.item.paoDays);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const checkBarcode = async (code: string) => {
    try {
      const res = await fetch(`/api/items/barcode/${encodeURIComponent(code)}`);
      const data = await res.json();
      if (data.found && data.item) {
        setMatchedExisting(data.item);
        // Pre-fill form from existing item template
        if (!name) setName(data.item.name);
        if (!categoryId) setCategoryId(data.item.categoryId);
        if (!locationId) setLocationId(data.item.locationId);
        if (unit === '件' && data.item.unit) setUnit(data.item.unit);
        if (images.length === 0 && data.item.images && data.item.images.length > 0) {
          setImages(data.item.images);
        }
        if (data.item.paoDays && !hasPao) {
          setHasPao(true);
          setPaoDays(data.item.paoDays);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleBarcodeScanned = (code: string) => {
    setShowScanner(false);
    setBarcode(code);
    checkBarcode(code);
  };

  // Quick preset buttons for expiration dates
  const setQuickExpiry = (months: number, days = 0) => {
    const target = dayjs().add(months, 'month').add(days, 'day').format('YYYY-MM-DD');
    setExpiryDate(target);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      alert('请填写物品名称');
      return;
    }
    if (!categoryId) {
      alert('请选择物品分类');
      return;
    }
    if (!locationId) {
      alert('请选择存放位置');
      return;
    }
    if (quantity <= 0) {
      alert('入库数量必须大于 0');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          barcode: barcode.trim() || null,
          categoryId,
          locationId,
          quantity: Number(quantity),
          unit: unit.trim() || '件',
          images,
          productionDate: productionDate || null,
          expiryDate: expiryDate || null,
          paoDays: hasPao && paoDays ? Number(paoDays) : null,
          openedAt: hasPao && isOpened ? (openedAt || dayjs().format('YYYY-MM-DD')) : null,
          price: price ? Number(price) : null,
          notes: notes.trim() || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '入库失败');

      // Navigate to item details or home
      router.push(`/items/${data.item.id}`);
    } catch (err: any) {
      alert(err.message || '入库保存失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 max-w-2xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white flex items-center space-x-2">
            <PackagePlus className="w-6 h-6 text-emerald-600" />
            <span>物品入库录入</span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">支持条码扫描、拍照、保质期与位置记录</p>
        </div>

        <button
          type="button"
          onClick={() => setShowScanner(true)}
          className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center space-x-1.5 shadow-sm shadow-emerald-600/30 active:scale-95 transition"
        >
          <Barcode className="w-4 h-4" />
          <span>扫码识别</span>
        </button>
      </div>

      {/* Matched existing hint */}
      {matchedExisting && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-2xl border border-emerald-200 dark:border-emerald-800 text-xs flex items-center justify-between">
          <div className="text-emerald-800 dark:text-emerald-200">
            <span className="font-bold">识别到库中同款：</span>
            <span>{matchedExisting.name}（已自动填充分类与信息）</span>
          </div>
          <button
            type="button"
            onClick={() => setMatchedExisting(null)}
            className="text-emerald-600 font-semibold ml-2 hover:underline"
          >
            知道了
          </button>
        </div>
      )}

      {/* Main Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Section 1: Photos */}
        <div className="bg-white dark:bg-gray-900 p-4 rounded-3xl border border-gray-200 dark:border-gray-800 space-y-2.5">
          <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">物品实物照片</label>
          <ImageUploader images={images} onChange={setImages} maxCount={4} />
        </div>

        {/* Section 2: Basic Info */}
        <div className="bg-white dark:bg-gray-900 p-4 rounded-3xl border border-gray-200 dark:border-gray-800 space-y-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">
              物品名称 <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="例如：特仑苏纯牛奶 250ml、布洛芬缓释胶囊"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-3 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-sm font-medium focus:outline-none focus:border-emerald-500 focus:bg-white transition"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">商品条形码 (可选)</label>
            <div className="flex space-x-2">
              <input
                type="text"
                placeholder="例如：6920183719283"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                onBlur={() => barcode && checkBarcode(barcode)}
                className="flex-1 px-3.5 py-2.5 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-sm focus:outline-none focus:border-emerald-500 font-mono"
              />
              <button
                type="button"
                onClick={() => setShowScanner(true)}
                className="p-2.5 rounded-2xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 text-gray-700 dark:text-gray-300"
              >
                <Barcode className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Category */}
          <div>
            <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">
              物品分类 <span className="text-red-500">*</span>
            </label>
            <CategorySelector value={categoryId} onChange={setCategoryId} />
          </div>

          {/* Location */}
          <div>
            <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">
              存放位置 <span className="text-red-500">*</span>
            </label>
            <LocationSelector value={locationId} onChange={setLocationId} required />
          </div>
        </div>

        {/* Section 3: Quantity & Specs */}
        <div className="bg-white dark:bg-gray-900 p-4 rounded-3xl border border-gray-200 dark:border-gray-800 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">
                入库数量 <span className="text-red-500">*</span>
              </label>
              <div className="flex items-center space-x-1">
                <button
                  type="button"
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  className="w-11 h-11 rounded-2xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 text-lg font-bold flex items-center justify-center active:scale-95"
                >
                  -
                </button>
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="flex-1 h-11 text-center font-bold text-base rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setQuantity(quantity + 1)}
                  className="w-11 h-11 rounded-2xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 text-lg font-bold flex items-center justify-center active:scale-95"
                >
                  +
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">单位</label>
              <div className="flex space-x-1">
                <input
                  type="text"
                  placeholder="件/盒/瓶"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full h-11 px-3 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
              {/* Unit suggestions */}
              <div className="flex space-x-1.5 mt-1.5">
                {['件', '瓶', '盒', '袋', '包', '个', '支'].map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setUnit(u)}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-emerald-50 hover:text-emerald-600"
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Section 4: Expiration & Dates */}
        <div className="bg-white dark:bg-gray-900 p-4 rounded-3xl border border-gray-200 dark:border-gray-800 space-y-3">
          <div>
            <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">过期日期 / 保质期至</label>
            <div className="relative">
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-sm font-medium focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* Quick date presets */}
            <div className="flex flex-wrap gap-1.5 mt-2">
              <span className="text-[11px] text-gray-400 self-center">快捷预设:</span>
              <button
                type="button"
                onClick={() => setQuickExpiry(0, 7)}
                className="text-[11px] px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-emerald-50 hover:text-emerald-600 text-gray-600 dark:text-gray-300"
              >
                7天
              </button>
              <button
                type="button"
                onClick={() => setQuickExpiry(1)}
                className="text-[11px] px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-emerald-50 hover:text-emerald-600 text-gray-600 dark:text-gray-300"
              >
                1个月
              </button>
              <button
                type="button"
                onClick={() => setQuickExpiry(3)}
                className="text-[11px] px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-emerald-50 hover:text-emerald-600 text-gray-600 dark:text-gray-300"
              >
                3个月
              </button>
              <button
                type="button"
                onClick={() => setQuickExpiry(6)}
                className="text-[11px] px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-emerald-50 hover:text-emerald-600 text-gray-600 dark:text-gray-300"
              >
                半年
              </button>
              <button
                type="button"
                onClick={() => setQuickExpiry(12)}
                className="text-[11px] px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-emerald-50 hover:text-emerald-600 text-gray-600 dark:text-gray-300"
              >
                1年
              </button>
              <button
                type="button"
                onClick={() => setQuickExpiry(24)}
                className="text-[11px] px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-emerald-50 hover:text-emerald-600 text-gray-600 dark:text-gray-300"
              >
                2年
              </button>
              {expiryDate && (
                <button
                  type="button"
                  onClick={() => setExpiryDate('')}
                  className="text-[11px] px-2 py-1 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
                >
                  清除
                </button>
              )}
            </div>
          </div>

          {/* Optional PAO: Period After Opening */}
          <div className="pt-2.5 border-t border-gray-100 dark:border-gray-800">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-1.5">
                <span className="text-xs font-bold text-gray-700 dark:text-gray-300">
                  开封后保质期 (PAO)
                </span>
                <span className="text-[10px] text-gray-400">如鲜奶、眼药水、护肤品</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (hasPao) {
                    setHasPao(false);
                    setPaoDays('');
                    setIsOpened(false);
                  } else {
                    setHasPao(true);
                    if (!paoDays) setPaoDays(30);
                  }
                }}
                className={`text-xs px-2.5 py-1 rounded-full font-semibold transition ${
                  hasPao
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                {hasPao ? '已开启' : '+ 开启'}
              </button>
            </div>

            {hasPao && (
              <div className="mt-3 space-y-3 p-3 rounded-2xl bg-gray-50 dark:bg-gray-800/40 border border-gray-100 dark:border-gray-800 animate-in fade-in">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                    开封后有效天数
                  </label>
                  <div className="flex items-center space-x-2">
                    <input
                      type="number"
                      min="1"
                      placeholder="例如：30"
                      value={paoDays}
                      onChange={(e) => setPaoDays(e.target.value ? Number(e.target.value) : '')}
                      className="flex-1 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-bold focus:outline-none focus:border-emerald-500"
                    />
                    <span className="text-xs text-gray-500 font-medium">天内有效</span>
                  </div>

                  {/* Quick PAO presets */}
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[
                      { label: '3天 (鲜奶/果汁)', val: 3 },
                      { label: '7天', val: 7 },
                      { label: '30天 (眼药水/酱料)', val: 30 },
                      { label: '90天 (3个月)', val: 90 },
                      { label: '180天 (半年护肤)', val: 180 },
                      { label: '365天 (1年)', val: 365 },
                    ].map((p) => (
                      <button
                        key={p.val}
                        type="button"
                        onClick={() => setPaoDays(p.val)}
                        className={`text-[11px] px-2 py-0.5 rounded-lg transition ${
                          paoDays === p.val
                            ? 'bg-emerald-600 text-white font-medium shadow-sm'
                            : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Is currently opened? */}
                <div className="pt-2 border-t border-gray-200 dark:border-gray-700/60 flex items-center justify-between">
                  <div>
                    <span className="text-xs font-semibold text-gray-700 dark:text-gray-300 block">
                      入库时已开封
                    </span>
                    <span className="text-[10px] text-gray-400">勾选后将从开封日期开始倒计时</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={isOpened}
                    onChange={(e) => setIsOpened(e.target.checked)}
                    className="w-4 h-4 text-emerald-600 rounded border-gray-300 focus:ring-emerald-500"
                  />
                </div>

                {isOpened && (
                  <div className="animate-in fade-in">
                    <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1">
                      开封日期
                    </label>
                    <input
                      type="date"
                      value={openedAt}
                      onChange={(e) => setOpenedAt(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <div>
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">生产日期 (可选)</label>
              <input
                type="date"
                value={productionDate}
                onChange={(e) => setProductionDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">购入单价 ¥ (可选)</label>
              <input
                type="number"
                step="0.01"
                placeholder="例如：29.9"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>
        </div>

        {/* Section 5: Notes */}
        <div className="bg-white dark:bg-gray-900 p-4 rounded-3xl border border-gray-200 dark:border-gray-800 space-y-2">
          <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">备注说明 (可选)</label>
          <textarea
            rows={2}
            placeholder="例如：开封后需冷藏保存、放在上层防潮盒..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-xs focus:outline-none focus:border-emerald-500"
          />
        </div>

        {/* Submit Button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-base flex items-center justify-center space-x-2 shadow-lg shadow-emerald-600/30 active:scale-[0.98] transition"
          >
            <Check className="w-5 h-5" />
            <span>{loading ? '正在保存入库...' : '确认入库'}</span>
          </button>
        </div>
      </form>

      {/* Barcode scanner */}
      {showScanner && (
        <BarcodeScannerModal
          title="扫描物品条形码入库"
          onClose={() => setShowScanner(false)}
          onScan={handleBarcodeScanned}
        />
      )}
    </div>
  );
}

export default function InboundPage() {
  return (
    <Suspense fallback={<div className="py-20 text-center text-sm text-gray-400">正在加载入库界面...</div>}>
      <InboundContent />
    </Suspense>
  );
}
