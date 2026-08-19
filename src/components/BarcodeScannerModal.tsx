'use client';

import React, { useEffect, useRef, useState } from 'react';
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
  ShieldAlert,
  Info,
  RefreshCw,
} from 'lucide-react';

interface Props {
  onScan: (code: string) => void;
  onClose: () => void;
  title?: string;
}

export default function BarcodeScannerModal({ onScan, onClose, title = '扫描条形码 / 二维码' }: Props) {
  const [manualCode, setManualCode] = useState('');
  const [isManual, setIsManual] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isInsecureContext, setIsInsecureContext] = useState(false);
  const [processingFile, setProcessingFile] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(true);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isStartedRef = useRef(false);
  const cameraCaptureInputRef = useRef<HTMLInputElement | null>(null);
  const albumInputRef = useRef<HTMLInputElement | null>(null);

  const containerId = 'barcode-scanner-viewport';

  useEffect(() => {
    // Check if browser is in secure context (required for getUserMedia in Chrome Android)
    if (typeof window !== 'undefined') {
      const isSecure = window.isSecureContext || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      if (!isSecure) {
        setIsInsecureContext(true);
      }
    }
  }, []);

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
          setErrorMessage('当前使用 HTTP 局域网访问，Android Chrome 限制了实时视频流。请使用下方【拍照识码】直接拍照识别。');
        } else {
          setErrorMessage('当前浏览器不支持实时视频流，请使用下方【拍照识码】或手动输入。');
        }
        setCameraLoading(false);
        return;
      }

      try {
        const html5QrCode = new Html5Qrcode(containerId, {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.QR_CODE,
          ],
          verbose: false,
        });
        scannerRef.current = html5QrCode;

        const config = {
          fps: 15,
          qrbox: { width: 280, height: 180 },
          aspectRatio: 1.0,
        };

        const onScanSuccess = (decodedText: string) => {
          if (!isMounted) return;
          if (typeof navigator !== 'undefined' && navigator.vibrate) {
            navigator.vibrate(100);
          }
          stopScanner();
          onScan(decodedText.trim());
        };

        // Strategy 1: Try environment facingMode
        try {
          await html5QrCode.start(
            { facingMode: 'environment' },
            config,
            onScanSuccess,
            () => {}
          );
          isStartedRef.current = true;
          setCameraLoading(false);
        } catch (firstErr) {
          console.warn('FacingMode start failed, trying camera enumeration...', firstErr);

          // Strategy 2: Enumerate devices and select back camera
          const cameras = await Html5Qrcode.getCameras();
          if (cameras && cameras.length > 0) {
            const backCamera = cameras.find((c) =>
              c.label.toLowerCase().includes('back') ||
              c.label.toLowerCase().includes('rear') ||
              c.label.toLowerCase().includes('environment') ||
              c.label.includes('后置')
            ) || cameras[cameras.length - 1];

            await html5QrCode.start(
              backCamera.id,
              config,
              onScanSuccess,
              () => {}
            );
            isStartedRef.current = true;
            setCameraLoading(false);
          } else {
            throw firstErr;
          }
        }

        // Check torch capabilities
        try {
          const capabilities = html5QrCode.getRunningTrackCapabilities();
          if (capabilities && 'torch' in capabilities) {
            setHasTorch(true);
          }
        } catch {
          // torch check fallback
        }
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
  }, [isManual]);

  const stopScanner = () => {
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
      let instance = scannerRef.current;
      let createdTemporary = false;

      if (!instance) {
        instance = new Html5Qrcode(containerId, {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.QR_CODE,
          ],
          verbose: false,
        });
        createdTemporary = true;
      }

      // If video stream is active, stop it first before scanning file
      if (isStartedRef.current) {
        await instance.stop();
        isStartedRef.current = false;
      }

      const decodedText = await instance.scanFile(file, false);
      if (decodedText && decodedText.trim()) {
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate(100);
        }
        stopScanner();
        onScan(decodedText.trim());
      } else {
        throw new Error('未识别到条码');
      }
    } catch (err: any) {
      console.warn('File decode failed:', err);
      setErrorMessage('未能从拍摄的照片中识别出条码/二维码，请确保条码清晰对焦并完整入镜后重试。');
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
                <div className="absolute inset-0 bg-gray-950 p-6 flex flex-col items-center justify-center text-center space-y-4 z-20">
                  <div className="w-12 h-12 rounded-full bg-amber-500/10 text-amber-400 flex items-center justify-center">
                    <AlertCircle className="w-6 h-6" />
                  </div>

                  <div className="space-y-1.5 max-w-xs">
                    <h4 className="font-bold text-sm text-gray-200">实时相机不可用</h4>
                    <p className="text-xs text-gray-400 leading-relaxed">{errorMessage}</p>
                  </div>

                  {/* Primary Fallback: Native Camera Snap */}
                  <div className="w-full max-w-xs space-y-2 pt-2">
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
                      <span>{processingFile ? '正在解析图片...' : '📸 拍照识码 (系统相机)'}</span>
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
          {/* Snap Photo Button (Always Available) */}
          <button
            onClick={() => cameraCaptureInputRef.current?.click()}
            className="flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-gray-800 hover:bg-emerald-950/60 hover:text-emerald-400 text-xs font-medium text-gray-200 transition active:scale-95"
            title="调用手机原生相机拍照识别"
          >
            <Camera className="w-4 h-4 text-emerald-400" />
            <span>拍照识码</span>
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