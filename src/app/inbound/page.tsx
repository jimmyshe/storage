'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { PackagePlus } from 'lucide-react';
import ItemForm, { ItemFormInitialValues, ItemFormPayload } from '@/components/ItemForm';
import { fetchWithTimeout, generateClientEntityId } from '@/lib/utils';
import { Item } from '@/types';

function InboundContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const templateItemId = searchParams.get('templateItemId');

  // Client-generated idempotent ID for this inbound session (ADR-0006)
  const [clientItemId] = useState(() => generateClientEntityId('item'));

  const [loadingTemplate, setLoadingTemplate] = useState(Boolean(templateItemId));
  const [matchedExisting, setMatchedExisting] = useState<Item | null>(null);
  const [templateInitialValues, setTemplateInitialValues] = useState<
    ItemFormInitialValues | undefined
  >(undefined);

  useEffect(() => {
    if (!templateItemId) {
      setLoadingTemplate(false);
      setMatchedExisting(null);
      setTemplateInitialValues(undefined);
      return;
    }

    let cancelled = false;
    setLoadingTemplate(true);

    (async () => {
      try {
        const res = await fetchWithTimeout(`/api/items/${templateItemId}`, {
          timeoutMs: 15000,
        });
        const data = await res.json();
        if (!cancelled && res.ok && data.item) {
          const item: Item = data.item;
          setMatchedExisting(item);
          setTemplateInitialValues({
            name: item.name,
            categoryId: item.categoryId,
            locationId: item.locationId,
            unit: item.unit,
            images: item.images || [],
            price: item.price,
            paoDays: item.paoDays ?? null,
          });
        }
      } catch (e) {
        console.error(e);
      } finally {
        if (!cancelled) {
          setLoadingTemplate(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [templateItemId]);

  const handleSubmit = async (payload: ItemFormPayload) => {
    const res = await fetchWithTimeout('/api/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: clientItemId,
        ...payload,
      }),
      timeoutMs: 15000,
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '入库失败');

    router.push(`/items/${data.item.id}`);
  };

  if (loadingTemplate) {
    return <div className="py-20 text-center text-sm text-gray-400">正在载入物品模板...</div>;
  }

  return (
    <div className="p-4 max-w-2xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white flex items-center space-x-2">
            <PackagePlus className="w-6 h-6 text-emerald-600" />
            <span>物品入库录入</span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            支持实物拍照、分类定位、保质期与开封效期管理
          </p>
        </div>
      </div>

      {/* Matched existing hint */}
      {matchedExisting && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-2xl border border-emerald-200 dark:border-emerald-800 text-xs flex items-center justify-between">
          <div className="text-emerald-800 dark:text-emerald-200">
            <span className="font-bold">已载入物品模板：</span>
            <span>{matchedExisting.name}（已自动填充分类、位置与照片）</span>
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

      <ItemForm
        key={templateItemId || 'new'}
        mode="inbound"
        initialValues={templateInitialValues}
        onSubmit={handleSubmit}
      />
    </div>
  );
}

export default function InboundPage() {
  return (
    <Suspense
      fallback={
        <div className="py-20 text-center text-sm text-gray-400">正在加载入库界面...</div>
      }
    >
      <InboundContent />
    </Suspense>
  );
}
