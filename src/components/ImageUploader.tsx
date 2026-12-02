'use client';

import React, { useState, useRef } from 'react';
import { Camera, Image as ImageIcon, X, Star, Loader2 } from 'lucide-react';
import { requestJson } from '@/lib/transport';
import { compressImage } from '@/lib/utils';

interface Props {
  images: string[];
  onChange: (images: string[]) => void;
  maxCount?: number;
  onUploadingChange?: (isUploading: boolean) => void;
}

export default function ImageUploader({
  images = [],
  onChange,
  maxCount = 5,
  onUploadingChange,
}: Props) {
  const [uploading, setUploading] = useState(false);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const albumInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileSelection = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    setUploading(true);
    onUploadingChange?.(true);
    try {
      const remainingSlots = maxCount - images.length;
      const filesToUpload = Array.from(files).slice(0, remainingSlots);

      const formData = new FormData();
      for (const file of filesToUpload) {
        // Compress on client side before upload
        const compressedBlob = await compressImage(file, 1200, 0.82);
        formData.append('files', compressedBlob, file.name || 'photo.jpg');
      }

      const data = await requestJson<{ urls?: string[] }>('/api/upload', {
        method: 'POST',
        body: formData,
        timeoutMs: 30000,
        fallbackError: '上传失败',
      });

      if (data.urls && data.urls.length > 0) {
        onChange([...images, ...data.urls]);
      }
    } catch (err: any) {
      alert(err.message || '图片上传失败，请重试');
    } finally {
      setUploading(false);
      onUploadingChange?.(false);
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (albumInputRef.current) albumInputRef.current.value = '';
    }
  };

  const handleRemove = (index: number) => {
    const next = [...images];
    next.splice(index, 1);
    onChange(next);
  };

  const handleSetCover = (index: number) => {
    if (index === 0) return;
    const target = images[index];
    const filtered = images.filter((_, i) => i !== index);
    onChange([target, ...filtered]);
  };

  return (
    <div className="space-y-3">
      {/* Hidden file inputs for direct camera and album selection */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFileSelection(e.target.files)}
      />
      <input
        ref={albumInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleFileSelection(e.target.files)}
      />

      {/* Grid of uploaded images */}
      <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
        {images.map((imgUrl, idx) => (
          <div
            key={imgUrl + idx}
            className="group relative aspect-square rounded-2xl overflow-hidden bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm"
          >
            <img src={imgUrl} alt={`照片 ${idx + 1}`} className="w-full h-full object-cover" />

            {/* Cover badge */}
            {idx === 0 ? (
              <span className="absolute top-1.5 left-1.5 bg-emerald-600/90 backdrop-blur text-white text-[10px] font-semibold px-2 py-0.5 rounded-full flex items-center space-x-1 shadow">
                <Star className="w-2.5 h-2.5 fill-white" />
                <span>封面</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => handleSetCover(idx)}
                className="absolute top-1.5 left-1.5 bg-black/60 hover:bg-emerald-600 text-white text-[10px] px-1.5 py-0.5 rounded-full opacity-0 group-hover:opacity-100 transition shadow"
              >
                设为封面
              </button>
            )}

            {/* Delete button */}
            <button
              type="button"
              onClick={() => handleRemove(idx)}
              className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/60 hover:bg-red-600 text-white transition shadow"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}

        {/* Upload buttons if below maxCount */}
        {images.length < maxCount && (
          <div className="flex flex-col space-y-2 col-span-1">
            <button
              type="button"
              disabled={uploading}
              onClick={() => cameraInputRef.current?.click()}
              className="flex-1 aspect-square rounded-2xl border-2 border-dashed border-emerald-400/80 bg-emerald-50/50 dark:bg-emerald-950/20 hover:bg-emerald-100/50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 flex flex-col items-center justify-center space-y-1 transition active:scale-95 disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
              ) : (
                <>
                  <Camera className="w-6 h-6" />
                  <span className="text-[11px] font-semibold">拍照</span>
                </>
              )}
            </button>
          </div>
        )}

        {images.length < maxCount && (
          <div className="flex flex-col space-y-2 col-span-1">
            <button
              type="button"
              disabled={uploading}
              onClick={() => albumInputRef.current?.click()}
              className="flex-1 aspect-square rounded-2xl border-2 border-dashed border-gray-300 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/40 hover:bg-gray-100 text-gray-600 dark:text-gray-300 flex flex-col items-center justify-center space-y-1 transition active:scale-95 disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="w-6 h-6 animate-spin text-gray-500" />
              ) : (
                <>
                  <ImageIcon className="w-6 h-6" />
                  <span className="text-[11px] font-medium">相册选取</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      <p className="text-[11px] text-gray-500 dark:text-gray-400">
        支持拍摄多张照片（包装正面、配料表、保质期等），系统已自动开启智能高保真压缩。
      </p>
    </div>
  );
}
