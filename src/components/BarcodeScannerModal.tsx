'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { X, Camera, Zap, ZapOff, Keyboard, Search } from 'lucide-react';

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
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isStartedRef = useRef(false);

  const containerId = 'barcode-scanner-viewport';

  useEffect(() => {
    if (isManual) {
      stopScanner();
      return;
    }

    let isMounted = true;

    const startScanner = async () => {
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

        await html5QrCode.start(
          { facingMode: 'environment' },
          config,
          (decodedText) => {
            if (!isMounted) return;
            // Vibrate if supported
            if (typeof navigator !== 'undefined' && navigator.vibrate) {
              navigator.vibrate(100);
            }
            stopScanner();
            onScan(decodedText.trim());
          },
          () => {
            // Ignore frame parse errors
          }
        );

        isStartedRef.current = true;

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
        setErrorMessage('无法访问摄像头，请检查浏览器相机权限或切换为手动输入条码');
        setIsManual(true);
      }
    };

    // Small delay to ensure DOM is ready
    const timer = setTimeout(() => {
      startScanner();
    }, 100);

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

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualCode.trim()) {
      stopScanner();
      onScan(manualCode.trim());
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in">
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
        <div className="relative flex-1 bg-black flex flex-col items-center justify-center min-h-[300px] overflow-hidden">
          {!isManual ? (
            <div className="w-full h-full relative flex items-center justify-center">
              <div id={containerId} className="w-full h-full" />

              {/* Scanning visual guide box */}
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
        <div className="p-3 bg-gray-900 border-t border-gray-800 flex items-center justify-around">
          {!isManual && hasTorch && (
            <button
              onClick={toggleTorch}
              className={`flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-medium transition ${
                torchOn ? 'bg-amber-500 text-black' : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
              }`}
            >
              {torchOn ? <ZapOff className="w-4 h-4" /> : <Zap className="w-4 h-4" />}
              <span>{torchOn ? '关手电筒' : '开手电筒'}</span>
            </button>
          )}

          <button
            onClick={() => setIsManual(!isManual)}
            className="flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-medium text-gray-200 transition"
          >
            {isManual ? <Camera className="w-4 h-4" /> : <Keyboard className="w-4 h-4" />}
            <span>{isManual ? '切换为摄像头扫码' : '手动输入条码'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
