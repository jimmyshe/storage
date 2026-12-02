'use client';

import React, { useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import dayjs from 'dayjs';
import ImageUploader from '@/components/ImageUploader';
import LocationSelector from '@/components/LocationSelector';
import CategorySelector from '@/components/CategorySelector';
import PhotoRecognition from '@/components/PhotoRecognition';
import type { PhotoSuggestion } from '@/types';

export type ItemFormMode = 'inbound' | 'edit';

export interface ItemFormInitialValues {
  name?: string;
  categoryId?: string;
  locationId?: string;
  quantity?: number;
  unit?: string;
  images?: string[];
  productionDate?: string | null;
  expiryDate?: string | null;
  paoDays?: number | null;
  openedAt?: string | null;
  price?: number | null;
  notes?: string | null;
}

export interface ItemFormPayload {
  name: string;
  categoryId: string;
  locationId: string;
  quantity: number;
  unit: string;
  images: string[];
  productionDate: string | null;
  expiryDate: string | null;
  paoDays: number | null;
  openedAt: string | null;
  price: number | null;
  notes: string | null;
}

export interface ItemFormProps {
  mode: ItemFormMode;
  initialValues?: ItemFormInitialValues;
  onSubmit: (payload: ItemFormPayload) => Promise<void>;
}

const UNIT_PRESETS = ['件', '瓶', '盒', '袋', '包', '个', '支'];

const PAO_PRESETS = [
  { label: '3天 (鲜奶/果汁)', val: 3 },
  { label: '7天', val: 7 },
  { label: '30天 (眼药水/酱料)', val: 30 },
  { label: '90天 (3个月)', val: 90 },
  { label: '180天 (半年护肤)', val: 180 },
  { label: '365天 (1年)', val: 365 },
];

const EXPIRY_PRESETS: Array<{ label: string; months: number; days?: number }> = [
  { label: '7天', months: 0, days: 7 },
  { label: '1个月', months: 1 },
  { label: '3个月', months: 3 },
  { label: '半年', months: 6 },
  { label: '1年', months: 12 },
  { label: '2年', months: 24 },
];

/**
 * 物品录入与编辑共用的深表单 module。
 * 统一持有草稿状态、PAO/开封本地日期联动、数量校验与 ADR-0006 上传互斥锁。
 */
export default function ItemForm({ mode, initialValues, onSubmit }: ItemFormProps) {
  const initialHasPao = Boolean(initialValues?.paoDays && initialValues.paoDays > 0);

  const [name, setName] = useState(initialValues?.name ?? '');
  const [categoryId, setCategoryId] = useState(initialValues?.categoryId ?? '');
  const [hasChosenCategory, setHasChosenCategory] = useState(Boolean(initialValues?.categoryId));
  const [locationId, setLocationId] = useState(initialValues?.locationId ?? '');
  const [quantity, setQuantity] = useState<number | ''>(initialValues?.quantity ?? 1);
  const [unit, setUnit] = useState(initialValues?.unit || '件');
  const [images, setImages] = useState<string[]>(initialValues?.images ?? []);
  const [productionDate, setProductionDate] = useState(initialValues?.productionDate || '');
  const [expiryDate, setExpiryDate] = useState(initialValues?.expiryDate || '');
  const [hasPao, setHasPao] = useState(initialHasPao);
  const [paoDays, setPaoDays] = useState<number | ''>(
    initialHasPao && initialValues?.paoDays ? initialValues.paoDays : ''
  );
  const [isOpened, setIsOpened] = useState(Boolean(initialHasPao && initialValues?.openedAt));
  const [openedAt, setOpenedAt] = useState(initialValues?.openedAt || dayjs().format('YYYY-MM-DD'));
  const [price, setPrice] = useState(
    initialValues?.price !== null && initialValues?.price !== undefined
      ? String(initialValues.price)
      : ''
  );
  const [notes, setNotes] = useState(initialValues?.notes || '');

  const [isUploadingImages, setIsUploadingImages] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const minQuantity = mode === 'inbound' ? 1 : 0;

  const applyPhotoSuggestion = ({ name: suggestedName, category, expiry }: PhotoSuggestion) => {
    if (suggestedName && !name.trim()) setName(suggestedName);
    if (category && !hasChosenCategory) {
      setCategoryId(category.id);
      setHasChosenCategory(true);
    }
    if (expiry && !expiryDate) setExpiryDate(expiry.date);
  };

  const setQuickExpiry = (months: number, days = 0) => {
    const target = dayjs().add(months, 'month').add(days, 'day').format('YYYY-MM-DD');
    setExpiryDate(target);
  };

  const handleStepDecrease = () => {
    const current = quantity === '' ? minQuantity : quantity;
    setQuantity(Math.max(minQuantity, current - 1));
  };

  const handleStepIncrease = () => {
    const current = quantity === '' ? 0 : quantity;
    setQuantity(current + 1);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isUploadingImages) {
      alert('照片仍在上传中，请稍候再提交');
      return;
    }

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

    if (mode === 'inbound') {
      if (quantity === '' || !Number.isFinite(quantity) || quantity <= 0) {
        alert('入库数量必须大于 0');
        return;
      }
    } else {
      if (quantity === '' || !Number.isFinite(quantity) || quantity < 0) {
        alert('库存余量不能小于 0');
        return;
      }
    }

    if (hasPao && (paoDays === '' || !Number.isFinite(paoDays) || paoDays <= 0)) {
      alert('开封后有效天数必须大于 0');
      return;
    }

    const trimmedPrice = price.trim();
    if (
      trimmedPrice !== '' &&
      (!Number.isFinite(Number(trimmedPrice)) || Number(trimmedPrice) < 0)
    ) {
      alert('购入单价不能为负数');
      return;
    }

    const normalizedPaoDays = hasPao && paoDays !== '' ? Number(paoDays) : null;
    const normalizedOpenedAt =
      normalizedPaoDays !== null && isOpened ? openedAt || dayjs().format('YYYY-MM-DD') : null;

    const payload: ItemFormPayload = {
      name: name.trim(),
      categoryId,
      locationId,
      quantity: Number(quantity),
      unit: unit.trim() || '件',
      images,
      productionDate: productionDate || null,
      expiryDate: expiryDate || null,
      paoDays: normalizedPaoDays,
      openedAt: normalizedOpenedAt,
      price: trimmedPrice !== '' ? Number(trimmedPrice) : null,
      notes: notes.trim() || null,
    };

    setSubmitting(true);
    try {
      await onSubmit(payload);
    } catch (err: any) {
      const fallback =
        mode === 'inbound'
          ? '入库保存失败，已保留表单内容，请检查网络后重试'
          : '保存修改失败，已保留表单内容，请检查网络后重试';
      alert(err?.message || fallback);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Section 1: Photos */}
      <div className="bg-white dark:bg-gray-900 p-4 rounded-3xl border border-gray-200 dark:border-gray-800 space-y-2.5">
        <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
          物品实物照片
        </label>
        <ImageUploader
          images={images}
          onChange={setImages}
          maxCount={4}
          onUploadingChange={setIsUploadingImages}
        />
        {mode === 'inbound' && images.length > 0 && (
          <PhotoRecognition
            key={JSON.stringify(images)}
            images={images}
            disabled={isUploadingImages || submitting}
            canFillName={!name.trim()}
            canFillCategory={!hasChosenCategory}
            canFillExpiry={!expiryDate}
            onApply={applyPhotoSuggestion}
          />
        )}
      </div>

      {/* Section 2: Basic Info */}
      <div className="bg-white dark:bg-gray-900 p-4 rounded-3xl border border-gray-200 dark:border-gray-800 space-y-4">
        <div>
          <label
            htmlFor="item-form-name"
            className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5"
          >
            物品名称 <span className="text-red-500">*</span>
          </label>
          <input
            id="item-form-name"
            type="text"
            required
            placeholder="例如：特仑苏纯牛奶 250ml、布洛芬缓释胶囊、厨房湿巾"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3.5 py-3 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-sm font-medium focus:outline-none focus:border-emerald-500 focus:bg-white transition"
          />
        </div>

        {/* Category */}
        <div>
          <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">
            物品分类 <span className="text-red-500">*</span>
          </label>
          <CategorySelector
            value={categoryId}
            onChange={(id, source) => {
              setCategoryId(id);
              if (source !== 'default') setHasChosenCategory(true);
            }}
          />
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
            <label
              htmlFor="item-form-quantity"
              className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5"
            >
              {mode === 'inbound' ? (
                <>
                  入库数量 <span className="text-red-500">*</span>
                </>
              ) : (
                <>
                  库存余量{' '}
                  <span className="font-normal text-[10px] text-gray-400">
                    （调为 0 自动标记为已耗尽）
                  </span>
                </>
              )}
            </label>
            <div className="flex items-center space-x-1">
              <button
                type="button"
                aria-label="减少数量"
                onClick={handleStepDecrease}
                className="w-11 h-11 shrink-0 rounded-2xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 text-lg font-bold flex items-center justify-center active:scale-95"
              >
                -
              </button>
              <input
                id="item-form-quantity"
                type="number"
                min={minQuantity}
                step="any"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value === '' ? '' : Number(e.target.value))}
                className="flex-1 min-w-0 h-11 text-center font-bold text-base rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                aria-label="增加数量"
                onClick={handleStepIncrease}
                className="w-11 h-11 shrink-0 rounded-2xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 text-lg font-bold flex items-center justify-center active:scale-95"
              >
                +
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="item-form-unit"
              className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5"
            >
              单位
            </label>
            <div className="flex space-x-1">
              <input
                id="item-form-unit"
                type="text"
                placeholder="件/盒/瓶"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full h-11 px-3 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="flex space-x-1.5 mt-1.5">
              {UNIT_PRESETS.map((u) => (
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
          <label
            htmlFor="item-form-expiry"
            className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1"
          >
            保质期至 / 过期日期 (可选)
          </label>
          <div className="relative">
            <input
              id="item-form-expiry"
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-sm font-medium focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex flex-wrap gap-1.5 mt-2">
            <span className="text-[11px] text-gray-400 self-center">快捷预设:</span>
            {EXPIRY_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setQuickExpiry(preset.months, preset.days ?? 0)}
                className="text-[11px] px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-emerald-50 hover:text-emerald-600 text-gray-600 dark:text-gray-300"
              >
                {preset.label}
              </button>
            ))}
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
                <label
                  htmlFor="item-form-pao-days"
                  className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1"
                >
                  开封后有效天数
                </label>
                <div className="flex items-center space-x-2">
                  <input
                    id="item-form-pao-days"
                    type="number"
                    min="1"
                    placeholder="例如：30"
                    value={paoDays}
                    onChange={(e) => setPaoDays(e.target.value ? Number(e.target.value) : '')}
                    className="flex-1 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-bold focus:outline-none focus:border-emerald-500"
                  />
                  <span className="text-xs text-gray-500 font-medium">天内有效</span>
                </div>

                <div className="flex flex-wrap gap-1.5 mt-2">
                  {PAO_PRESETS.map((p) => (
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

              <div className="pt-2 border-t border-gray-200 dark:border-gray-700/60 flex items-center justify-between">
                <div>
                  <label
                    htmlFor="item-form-is-opened"
                    className="text-xs font-semibold text-gray-700 dark:text-gray-300 block cursor-pointer"
                  >
                    {mode === 'inbound' ? '入库时已开封' : '开封状态'}
                  </label>
                  <span className="text-[10px] text-gray-400">
                    {mode === 'inbound'
                      ? '勾选后将从开封日期开始倒计时'
                      : '已开封则从开封日期计算有效截止日'}
                  </span>
                </div>
                <input
                  id="item-form-is-opened"
                  type="checkbox"
                  checked={isOpened}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsOpened(checked);
                    if (checked && !openedAt) {
                      setOpenedAt(dayjs().format('YYYY-MM-DD'));
                    }
                  }}
                  className="w-4 h-4 text-emerald-600 rounded border-gray-300 focus:ring-emerald-500"
                />
              </div>

              {isOpened && (
                <div className="animate-in fade-in">
                  <label
                    htmlFor="item-form-opened-at"
                    className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1"
                  >
                    开封日期
                  </label>
                  <input
                    id="item-form-opened-at"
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
            <label
              htmlFor="item-form-production-date"
              className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1"
            >
              生产日期 (可选)
            </label>
            <input
              id="item-form-production-date"
              type="date"
              value={productionDate}
              onChange={(e) => setProductionDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-xs focus:outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label
              htmlFor="item-form-price"
              className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1"
            >
              购入单价 ¥ (可选)
            </label>
            <input
              id="item-form-price"
              type="number"
              step="0.01"
              min="0"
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
        <label
          htmlFor="item-form-notes"
          className="block text-xs font-bold text-gray-700 dark:text-gray-300"
        >
          备注说明 (可选)
        </label>
        <textarea
          id="item-form-notes"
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
          disabled={submitting || isUploadingImages}
          className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-base flex items-center justify-center space-x-2 shadow-lg shadow-emerald-600/30 active:scale-[0.98] transition"
        >
          {isUploadingImages ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>照片上传中，请稍候...</span>
            </>
          ) : submitting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>{mode === 'inbound' ? '正在保存入库...' : '正在保存修改...'}</span>
            </>
          ) : (
            <>
              <Check className="w-5 h-5" />
              <span>{mode === 'inbound' ? '确认入库' : '保存修改'}</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
