'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Edit3,
  Barcode,
  Check,
  Calendar,
  Layers,
  MapPin,
  Tag,
  DollarSign,
  FileText,
} from 'lucide-react';
import ImageUploader from '@/components/ImageUploader';
import LocationSelector from '@/components/LocationSelector';
import CategorySelector from '@/components/CategorySelector';
import BarcodeScannerModal from '@/components/BarcodeScannerModal';
import { Item, ItemStatus } from '@/types';

export default function ItemEditPage({ params }: { params: { id: string } }) {
  const router = useRouter();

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
  const [openedAt, setOpenedAt] = useState('');
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<ItemStatus>('ACTIVE');

  const [showScanner, setShowScanner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch(`/api/items/${params.id}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.item) {
          const it: Item = data.item;
          setName(it.name);
          setBarcode(it.barcode || '');
          setCategoryId(it.categoryId);
          setLocationId(it.locationId);
          setQuantity(it.quantity);
          setUnit(it.unit);
          setImages(it.images || []);
          setProductionDate(it.productionDate || '');
          setExpiryDate(it.expiryDate || '');
          if (it.paoDays) {
            setHasPao(true);
            setPaoDays(it.paoDays);
          }
          if (it.openedAt) {
            setIsOpened(true);
            setOpenedAt(it.openedAt);
          }
          setPrice(it.price !== null && it.price !== undefined ? String(it.price) : '');
          setNotes(it.notes || '');
          setStatus(it.status);
        }
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, [params.id]);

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

    setSubmitting(true);
    try {
      const res = await fetch(`/api/items/${params.id}`, {
        method: 'PUT',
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
          openedAt: hasPao && isOpened ? (openedAt || new Date().toISOString().split('T')[0]) : null,
          price: price ? Number(price) : null,
          notes: notes.trim() || null,
          status,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '保存失败');

      router.push(`/items/${params.id}`);
    } catch (err: any) {
      alert(err.message || '保存失败');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="py-24 text-center text-sm text-gray-400">正在加载物品信息...</div>;
  }

  return (
    <div className="p-4 max-w-2xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => router.back()}
          className="p-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 flex items-center space-x-1 text-xs font-semibold shadow-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>取消</span>
        </button>

        <h1 className="text-base font-bold text-gray-900 dark:text-white flex items-center space-x-1.5">
          <Edit3 className="w-4 h-4 text-emerald-600" />
          <span>编辑物品信息</span>
        </h1>
        <div className="w-12" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Photos */}
        <div className="bg-white dark:bg-gray-900 p-4 rounded-3xl border border-gray-200 dark:border-gray-800 space-y-2.5">
          <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">物品实物照片</label>
          <ImageUploader images={images} onChange={setImages} maxCount={4} />
        </div>

        {/* Basic Info */}
        <div className="bg-white dark:bg-gray-900 p-4 rounded-3xl border border-gray-200 dark:border-gray-800 space-y-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">
              物品名称 <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-3 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-sm font-medium focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">商品条形码</label>
            <div className="flex space-x-2">
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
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

        {/* Quantity & Dates */}
        <div className="bg-white dark:bg-gray-900 p-4 rounded-3xl border border-gray-200 dark:border-gray-800 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">库存余量</label>
              <input
                type="number"
                min="0"
                step="any"
                required
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-full h-11 px-3.5 text-center font-bold rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">单位</label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full h-11 px-3.5 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">保质期至 / 过期日期</label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">生产日期</label>
              <input
                type="date"
                value={productionDate}
                onChange={(e) => setProductionDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Optional PAO: Period After Opening */}
          <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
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
                      开封状态
                    </span>
                    <span className="text-[10px] text-gray-400">已开封则从开封日期计算有效截止日</span>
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">购入单价 ¥</label>
              <input
                type="number"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">物品在库状态</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ItemStatus)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-xs focus:outline-none focus:border-emerald-500 font-semibold"
              >
                <option value="ACTIVE">正常在库</option>
                <option value="DEPLETED">已用完/耗尽</option>
                <option value="EXPIRED">已过期</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">备注说明</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-xs focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-base flex items-center justify-center space-x-2 shadow-lg shadow-emerald-600/30 active:scale-[0.98] transition"
        >
          <Check className="w-5 h-5" />
          <span>{submitting ? '正在保存...' : '保存修改'}</span>
        </button>
      </form>

      {/* Barcode scanner */}
      {showScanner && (
        <BarcodeScannerModal
          title="扫描更新条形码"
          onClose={() => setShowScanner(false)}
          onScan={(code) => {
            setShowScanner(false);
            setBarcode(code);
          }}
        />
      )}
    </div>
  );
}
