'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Edit3 } from 'lucide-react';
import ItemForm, { ItemFormInitialValues, ItemFormPayload } from '@/components/ItemForm';
import { fetchWithTimeout } from '@/lib/utils';
import { Item } from '@/types';

export default function ItemEditPage({ params }: { params: { id: string } }) {
  const router = useRouter();

  const [initialValues, setInitialValues] = useState<ItemFormInitialValues | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    (async () => {
      try {
        const res = await fetchWithTimeout(`/api/items/${params.id}`, {
          timeoutMs: 15000,
        });
        const data = await res.json();
        if (!res.ok || !data.item) {
          throw new Error(data?.error || '物品不存在');
        }
        const it: Item = data.item;
        if (!cancelled) {
          setInitialValues({
            name: it.name,
            categoryId: it.categoryId,
            locationId: it.locationId,
            quantity: it.quantity,
            unit: it.unit,
            images: it.images || [],
            productionDate: it.productionDate,
            expiryDate: it.expiryDate,
            paoDays: it.paoDays ?? null,
            openedAt: it.openedAt ?? null,
            price: it.price,
            notes: it.notes,
          });
        }
      } catch (err: any) {
        if (!cancelled) {
          alert(err?.message || '加载物品失败');
          router.push('/');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [params.id, router]);

  const handleSubmit = async (payload: ItemFormPayload) => {
    const res = await fetchWithTimeout(`/api/items/${params.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      timeoutMs: 15000,
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '保存失败');

    router.push(`/items/${params.id}`);
  };

  if (loading || !initialValues) {
    return <div className="py-24 text-center text-sm text-gray-400">正在加载物品信息...</div>;
  }

  return (
    <div className="p-4 max-w-2xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <button
          type="button"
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

      <ItemForm
        key={params.id}
        mode="edit"
        initialValues={initialValues}
        onSubmit={handleSubmit}
      />
    </div>
  );
}
