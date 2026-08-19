'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  X,
  Camera,
  Zap,
  ZapOff,
  Keyboard,
  Search,
  Image as ImageIcon,
  Loader2,
  AlertCircle,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';

interface Props {
  onScan: (code: string) => void;
  onClose: () => void;
  title?: string;
}

const ALL_SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.UPC_EAN_EXTENSION,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR,
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.DATA_MATRIX,
  Html5QrcodeSupportedFormats.AZTEC,
  Html5QrcodeSupportedFormats.PDF_417,
  Html5QrcodeSupportedFormats.RSS_14,
  Html5QrcodeSupportedFormats.RSS_EXPANDED,
];

// Helper: load image file into HTMLImageElement
function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

// Helper: render rotated and scaled image onto canvas
function renderImageToCanvas(img: HTMLImageElement, maxDim: number, angle: number): HTMLCanvasElement {
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  if (Math.max(width, height) > maxDim) {
    const ratio = maxDim / Math.max(width, height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement('canvas');
  const isRotated = angle === 90 || angle === 270;
  canvas.width = isRotated ? height : width;
  canvas.height = isRotated ? width : height;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.drawImage(img, -width / 2, -height / 2, width, height);

  return canvas;
}

// Helper: canvas to blob
function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.92);
  });
}

export default function BarcodeScannerModal({ onScan, onClose, title = '扫描条形码 / 二维码' }: Props) {
  const [manualCode, setManualCode] = useState('');
  const [isManual, setIsManual] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [processingFile, setProcessingFile] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(true);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isStartedRef = useRef(false);
  const nativeDetectorActiveRef = useRef(false);
  const videoScanAnimRef = useRef<number | null>(null);

  const cameraCaptureInputRef = useRef<HTMLInputElement | null>(null);
  const albumInputRef = useRef<HTMLInputElement | null>(null);

  const containerId = 'barcode-scanner-viewport';

  const handleScanSuccess = useCallback(
    (decodedText: string) => {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(120);
        } catch {}
      }
      stopScanner();
      onScan(decodedText.trim());
    },
    [onScan]
  );

  // Multi-engine image file decoder (Native BarcodeDetector + Multi-scale/Multi-rotation ZXing)
  const decodeImageWithMultiPass = async (file: File): Promise<string | null> => {
    // Stage 1: Hardware-accelerated Native BarcodeDetector (Chrome on Android / Edge / Chromium)
    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        const supportedFormats = (await (window as any).BarcodeDetector.getSupportedFormats?.()) || [
          'ean_13',
          'ean_8',
          'upc_a',
          'upc_e',
          'code_128',
          'code_39',
          'code_93',
          'itf',
          'qr_code',
          'data_matrix',
          'aztec',
          'pdf417',
        ];
        const detector = new (window as any).BarcodeDetector({ formats: supportedFormats });
        const imageBitmap = await createImageBitmap(file);
        const results = await detector.detect(imageBitmap);
        imageBitmap.close?.();
        if (results && results.length > 0 && results[0].rawValue) {
          return results[0].rawValue.trim();
        }
      } catch (e) {
        console.warn('Native BarcodeDetector image pass error, falling back to multi-pass canvas:', e);
      }
    }

    // Stage 2: Multi-scale & Multi-rotation ZXing Canvas Preprocessor
    let instance = scannerRef.current;
    if (!instance) {
      instance = new Html5Qrcode(containerId, {
        formatsToSupport: ALL_SUPPORTED_FORMATS,
        verbose: false,
      });
      scannerRef.current = instance;
    }

    const img = await loadImageFromFile(file);
    const scales = [1200, 800, 1600];
    const angles = [0, 90, 270, 180];

    for (const maxDim of scales) {
      for (const angle of angles) {
        try {
          const canvas = renderImageToCanvas(img, maxDim, angle);

          // Try native detector on canvas if available
          if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
            try {
              const detector = new (window as any).BarcodeDetector();
              const results = await detector.detect(canvas);
              if (results && results.length > 0 && results[0].rawValue) {
                return results[0].rawValue.trim();
              }
            } catch {}
          }

          // Try ZXing via html5-qrcode
          const blob = await canvasToBlob(canvas);
          if (blob) {
            const fileFromBlob = new File([blob], 'scan_slice.jpg', { type: 'image/jpeg' });
            const text = await instance.scanFile(fileFromBlob, false);
            if (text && text.trim()) {
              return text.trim();
            }
          }
        } catch {
          // Continue to next pass
        }
      }
    }

    // Stage 3: Raw file fallback
    try {
      const rawText = await instance.scanFile(file, false);
      if (rawText && rawText.trim()) {
        return rawText.trim();
      }
    } catch {}

    return null;
  };

  // Real-time video frame native detector loop
  const startNativeVideoDetectionLoop = (videoElem: HTMLVideoElement) => {
    if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return;

    let isScanning = true;
    nativeDetectorActiveRef.current = true;

    const detector = new (window as any).BarcodeDetector({
      formats: [
        'ean_13',
        'ean_8',
        'upc_a',
        'upc_e',
        'code_128',
        'code_39',
        'code_93',
        'itf',
        'qr_code',
        'data_matrix',
      ],
    });

    const loop = async () => {
      if (!isScanning || !nativeDetectorActiveRef.current) return;

      if (videoElem.readyState >= 2 && !videoElem.paused && !videoElem.ended) {
        try {
          const barcodes = await detector.detect(videoElem);
          if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
            isScanning = false;
            handleScanSuccess(barcodes[0].rawValue);
            return;
          }
        } catch {}
      }

      videoScanAnimRef.current = requestAnimationFrame(loop);
    };

    videoScanAnimRef.current = requestAnimationFrame(loop);
  };

  useEffect(() => {
    if (isManual) {
      stopScanner();
      return;
    }

    let isMounted = true;

    const startScanner = async () => {
      setCameraLoading(true);
      setErrorMessage(null);

      // Check mediaDevices support
      if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!window.isSecureContext) {
          setErrorMessage('当前使用 HTTP 局域网访问，Android Chrome 限制了实时视频流。请使用下方【拍照识码】直接拍照秒级识别。');
        } else {
          setErrorMessage('当前浏览器不支持实时视频流，请使用下方【拍照识码】或手动输入。');
        }
        setCameraLoading(false);
        return;
      }

      try {
        const html5QrCode = new Html5Qrcode(containerId, {
          formatsToSupport: ALL_SUPPORTED_FORMATS,
          verbose: false,
        });
        scannerRef.current = html5QrCode;

        const config = {
          fps: 20,
          qrbox: (viewfinderWidth: number, viewfinderHeight: number) => ({
            width: Math.min(viewfinderWidth * 0.85, 320),
            height: Math.min(viewfinderHeight * 0.65, 200),
          }),
          aspectRatio: 1.0,
        };

        // Strategy 1: Try environment facingMode
        try {
          await html5QrCode.start(
            { facingMode: 'environment' },
            config,
            (decodedText) => {
              if (!isMounted) return;
              handleScanSuccess(decodedText);
            },
            () => {}
          );
          isStartedRef.current = true;
          setCameraLoading(false);
        } catch (firstErr) {
          console.warn('FacingMode start failed, trying camera enumeration...', firstErr);

          // Strategy 2: Enumerate devices and select back camera
          const cameras = await Html5Qrcode.getCameras();
          if (cameras && cameras.length > 0) {
            const backCamera =
              cameras.find(
                (c) =>
                  c.label.toLowerCase().includes('back') ||
                  c.label.toLowerCase().includes('rear') ||
                  c.label.toLowerCase().includes('environment') ||
                  c.label.includes('后置')
              ) || cameras[cameras.length - 1];

            await html5QrCode.start(
              backCamera.id,
              config,
              (decodedText) => {
                if (!isMounted) return;
                handleScanSuccess(decodedText);
              },
              () => {}
            );
            isStartedRef.current = true;
            setCameraLoading(false);
          } else {
            throw firstErr;
          }
        }

        // Attach native BarcodeDetector loop to video element if supported
        const videoElement = document.querySelector(`#${containerId} video`) as HTMLVideoElement | null;
        if (videoElement) {
          startNativeVideoDetectionLoop(videoElement);
        }

        // Check torch capabilities
        try {
          const capabilities = html5QrCode.getRunningTrackCapabilities();
          if (capabilities && 'torch' in capabilities) {
            setHasTorch(true);
          }
        } catch {}
      } catch (err: any) {
        console.error('Camera start failed:', err);
        setCameraLoading(false);
        const errStr = String(err?.name || err?.message || err);

        if (errStr.includes('NotAllowedError') || errStr.includes('Permission')) {
          setErrorMessage('相机权限被拒绝。请在 Chrome 设置中允许访问相机，或点击下方【拍照识码】。');
        } else if (!window.isSecureContext) {
          setErrorMessage('当前使用 HTTP 局域网访问，Chrome 浏览器禁止实时视频流。请点击下方【拍照识码】直接拍照识别。');
        } else {
          setErrorMessage('无法启动实时相机，请点击下方【拍照识码】拍照识别或手动输入条码。');
        }
      }
    };

    const timer = setTimeout(() => {
      startScanner();
    }, 150);

    return () => {
      isMounted = false;
      clearTimeout(timer);
      stopScanner();
    };
  }, [isManual, handleScanSuccess]);

  const stopScanner = () => {
    nativeDetectorActiveRef.current = false;
    if (videoScanAnimRef.current) {
      cancelAnimationFrame(videoScanAnimRef.current);
      videoScanAnimRef.current = null;
    }

    if (scannerRef.current && isStartedRef.current) {
      scannerRef.current
        .stop()
        .then(() => {
          scannerRef.current?.clear();
        })
        .catch((e) => console.warn('Scanner stop warning:', e));
      isStartedRef.current = false;
    }
  };

  const toggleTorch = async () => {
    if (!scannerRef.current || !isStartedRef.current) return;
    try {
      const newState = !torchOn;
      await scannerRef.current.applyVideoConstraints({
        advanced: [{ torch: newState } as any],
      });
      setTorchOn(newState);
    } catch (e) {
      console.warn('Torch toggle failed:', e);
    }
  };

  // Image file scan fallback (Native photo capture & album upload)
  const handleImageFileScan = async (file: File | null) => {
    if (!file) return;

    setProcessingFile(true);
    setErrorMessage(null);

    try {
      // If video stream is active, pause it
      if (isStartedRef.current && scannerRef.current) {
        try {
          await scannerRef.current.pause();
        } catch {}
      }

      const decodedText = await decodeImageWithMultiPass(file);
      if (decodedText && decodedText.trim()) {
        handleScanSuccess(decodedText);
      } else {
        setErrorMessage('未能从照片中识别出条形码/二维码。请将商品条码水平摆放、居中对焦并保持光线充足后再次拍摄。');
      }
    } catch (err: any) {
      console.warn('File decode error:', err);
      setErrorMessage('解析条形码失败，请靠近条码重新拍摄或切换为手动输入。');
    } finally {
      setProcessingFile(false);
      if (cameraCaptureInputRef.current) cameraCaptureInputRef.current.value = '';
      if (albumInputRef.current) albumInputRef.current.value = '';
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualCode.trim()) {
      stopScanner();
      onScan(manualCode.trim());
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in">
      {/* Hidden file inputs for Native Camera capture and Photo Album select */}
      <input
        ref={cameraCaptureInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && handleImageFileScan(e.target.files[0])}
      />
      <input
        ref={albumInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && handleImageFileScan(e.target.files[0])}
      />

      <div className="bg-gray-900 text-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-gray-800 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 flex items-center justify-between border-b border-gray-800">
          <div className="flex items-center space-x-2">
            <Camera className="w-5 h-5 text-emerald-400" />
            <h3 className="font-bold text-sm text-gray-100">{title}</h3>
          </div>
          <button
            onClick={() => {
              stopScanner();
              onClose();
            }}
            className="p-1.5 rounded-full bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Viewport / Content */}
        <div className="relative flex-1 bg-black flex flex-col items-center justify-center min-h-[320px] overflow-hidden">
          {!isManual ? (
            <div className="w-full h-full relative flex flex-col items-center justify-center">
              <div id={containerId} className="w-full h-full min-h-[280px]" />

              {/* Real-time scanner loading or error state */}
              {cameraLoading && !errorMessage && (
                <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center space-y-2 z-10">
                  <Loader2 className="w-8 h-8 text-emerald-500 animate-spin" />
                  <p className="text-xs text-gray-400">正在调起摄像头...</p>
                </div>
              )}

              {/* Scanning visual guide box */}
              {!cameraLoading && !errorMessage && (
                <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
                  <div className="w-64 h-40 border-2 border-emerald-400 rounded-xl relative shadow-[0_0_20px_rgba(52,211,153,0.3)]">
                    <div className="absolute top-0 left-0 w-4 h-4 border-t-4 border-l-4 border-emerald-400 -mt-1 -ml-1 rounded-tl" />
                    <div className="absolute top-0 right-0 w-4 h-4 border-t-4 border-r-4 border-emerald-400 -mt-1 -mr-1 rounded-tr" />
                    <div className="absolute bottom-0 left-0 w-4 h-4 border-b-4 border-l-4 border-emerald-400 -mb-1 -ml-1 rounded-bl" />
                    <div className="absolute bottom-0 right-0 w-4 h-4 border-b-4 border-r-4 border-emerald-400 -mb-1 -mr-1 rounded-br" />
                    <div className="w-full h-0.5 bg-emerald-400/80 absolute top-1/2 -translate-y-1/2 animate-pulse" />
                  </div>
                  <p className="text-xs text-gray-300 mt-4 bg-black/60 px-3 py-1 rounded-full backdrop-blur">
                    对准商品条形码或二维码
                  </p>
                </div>
              )}

              {/* Error & Fast Action Fallback Overlay */}
              {errorMessage && (
                <div className="absolute inset-0 bg-gray-950/95 p-6 flex flex-col items-center justify-center text-center space-y-4 z-20 overflow-y-auto">
                  <div className="w-12 h-12 rounded-full bg-amber-500/10 text-amber-400 flex items-center justify-center flex-shrink-0">
                    <AlertCircle className="w-6 h-6" />
                  </div>

                  <div className="space-y-1.5 max-w-xs">
                    <h4 className="font-bold text-sm text-gray-200">未能成功识别条码</h4>
                    <p className="text-xs text-gray-400 leading-relaxed">{errorMessage}</p>
                  </div>

                  {/* Primary Fallback: Native Camera Snap */}
                  <div className="w-full max-w-xs space-y-2 pt-1">
                    <button
                      type="button"
                      disabled={processingFile}
                      onClick={() => cameraCaptureInputRef.current?.click()}
                      className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center space-x-2 shadow-lg shadow-emerald-600/30 active:scale-95 transition"
                    >
                      {processingFile ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Camera className="w-4 h-4" />
                      )}
                      <span>{processingFile ? '正在智能解析中...' : '📸 重新拍照识码'}</span>
                    </button>

                    <div className="flex space-x-2">
                      <button
                        type="button"
                        onClick={() => albumInputRef.current?.click()}
                        className="flex-1 py-2.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs font-semibold flex items-center justify-center space-x-1.5"
                      >
                        <ImageIcon className="w-4 h-4" />
                        <span>相册选图</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsManual(true)}
                        className="flex-1 py-2.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs font-semibold flex items-center justify-center space-x-1.5"
                      >
                        <Keyboard className="w-4 h-4" />
                        <span>手动输入</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-6 w-full space-y-4">
              <div className="text-center space-y-1">
                <Keyboard className="w-8 h-8 text-emerald-400 mx-auto" />
                <h4 className="font-semibold text-sm">手动输入条形码 / 编号</h4>
                {errorMessage && <p className="text-xs text-amber-400">{errorMessage}</p>}
              </div>
              <form onSubmit={handleManualSubmit} className="space-y-3">
                <input
                  type="text"
                  autoFocus
                  placeholder="例如：6901234567890"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-gray-800 border border-gray-700 text-white text-center text-lg tracking-wider focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={!manualCode.trim()}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-semibold text-sm flex items-center justify-center space-x-2 transition"
                >
                  <Search className="w-4 h-4" />
                  <span>确定并检索</span>
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Footer controls */}
        <div className="p-3 bg-gray-900 border-t border-gray-800 flex items-center justify-around flex-wrap gap-2">
          {/* Snap Photo Button (Always Available & Supercharged) */}
          <button
            disabled={processingFile}
            onClick={() => cameraCaptureInputRef.current?.click()}
            className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm shadow-emerald-600/30 transition active:scale-95 disabled:opacity-50"
            title="调用手机相机拍照并智能多角度多尺度解析"
          >
            {processingFile ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Camera className="w-4 h-4" />
            )}
            <span>{processingFile ? '解析中...' : '拍照识码'}</span>
          </button>

          <button
            onClick={() => albumInputRef.current?.click()}
            className="flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-medium text-gray-200 transition"
          >
            <ImageIcon className="w-4 h-4 text-blue-400" />
            <span>相册</span>
          </button>

          {!isManual && hasTorch && (
            <button
              onClick={toggleTorch}
              className={`flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-medium transition ${
                torchOn ? 'bg-amber-500 text-black' : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
              }`}
            >
              {torchOn ? <ZapOff className="w-4 h-4" /> : <Zap className="w-4 h-4" />}
              <span>{torchOn ? '关灯' : '补光'}</span>
            </button>
          )}

          <button
            onClick={() => setIsManual(!isManual)}
            className="flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-medium text-gray-200 transition"
          >
            {isManual ? <Camera className="w-4 h-4" /> : <Keyboard className="w-4 h-4" />}
            <span>{isManual ? '实时扫码' : '手输'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}