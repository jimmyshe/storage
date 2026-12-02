'use client';

import { useEffect, useRef, useState } from 'react';
import { ScanText } from 'lucide-react';
import { requestJson } from '@/lib/transport';
import type { PhotoSuggestion } from '@/types';

interface Props {
  images: string[];
  disabled: boolean;
  canFillName: boolean;
  canFillCategory: boolean;
  canFillExpiry: boolean;
  onApply: (suggestion: PhotoSuggestion) => void;
}

export default function PhotoRecognition({
  images,
  disabled,
  canFillName,
  canFillCategory,
  canFillExpiry,
  onApply,
}: Props) {
  const pending = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);
  const [suggestion, setSuggestion] = useState<PhotoSuggestion | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => () => pending.current?.abort(), []);

  const recognize = async () => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setSuggestion(null);
    setMessage('');

    try {
      const { suggestion } = await requestJson<{ suggestion: PhotoSuggestion }>(
        '/api/items/recognize',
        {
          method: 'POST',
          json: { images },
          signal: controller.signal,
          timeoutMs: 30000,
          fallbackError: '照片识别失败，可以继续手动填写',
        }
      );
      if (controller.signal.aborted) return;
      if (suggestion.name || suggestion.category || suggestion.expiry) {
        setSuggestion(suggestion);
      } else {
        setMessage('未识别到可填信息。可以手动填写，或补拍清晰的包装和日期。');
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setMessage(error instanceof Error ? error.message : '照片识别失败，可以继续手动填写');
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const available = suggestion && {
    name: canFillName ? suggestion.name : null,
    category: canFillCategory ? suggestion.category : null,
    expiry: canFillExpiry ? suggestion.expiry : null,
  };
  const canApply = available && Boolean(available.name || available.category || available.expiry);

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={recognize}
        disabled={disabled || loading}
        className="inline-flex items-center gap-2 rounded-xl border border-emerald-600 px-3 py-2 text-xs font-semibold text-emerald-700 disabled:opacity-50 dark:text-emerald-400"
      >
        <ScanText className="h-4 w-4" aria-hidden="true" />
        {loading ? '正在识别照片…' : '识别并填表'}
      </button>
      <p className="text-xs text-gray-500">识别会将这些照片发送至 Cloudflare Workers AI。</p>
      {message && (
        <p role="status" className="text-xs text-gray-600 dark:text-gray-300">
          {message}
        </p>
      )}
      {available && (
        <div className="space-y-2 rounded-xl bg-emerald-50 p-3 text-sm dark:bg-emerald-950/40">
          <div role="status" className="space-y-1 break-words">
            <p className="font-semibold">{canApply ? '请核对识别建议' : '可填字段已有内容'}</p>
            {available.name && <p>物品名称 · {available.name}</p>}
            {available.category && <p>物品分类 · {available.category.name}</p>}
            {available.expiry && (
              <>
                <p>到期日 · {available.expiry.date}</p>
                <p className="text-xs text-gray-600 dark:text-gray-300">
                  识别原文 · {available.expiry.text}
                </p>
              </>
            )}
          </div>
          {canApply && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                onApply(available);
                setSuggestion(null);
                setMessage('已填入表单，可以继续修改并确认入库。');
              }}
              className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              采用建议
            </button>
          )}
        </div>
      )}
    </div>
  );
}
