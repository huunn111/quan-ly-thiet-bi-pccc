import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

interface QrScannerProps {
  onDecode: (text: string) => void;
  onError?: (message: string) => void;
  className?: string;
  hint?: string;
}

let scannerSeq = 0;

/**
 * Camera quét QR dùng html5-qrcode (getUserMedia). Trên APK Capacitor cần quyền CAMERA
 * trong AndroidManifest.xml — WebView sẽ hỏi quyền hệ thống khi mở camera.
 * Ưu tiên BarcodeDetector gốc của trình duyệt (nếu có) để quét nhanh; không ép tỉ lệ 1:1
 * và lấy khung quét lớn (90%) để bắt mã QR nhanh hơn.
 */
export function QrScanner({ onDecode, onError, className, hint }: QrScannerProps) {
  const [boxId] = useState(() => `qr-scanner-box-${++scannerSeq}`);
  const [error, setError] = useState('');
  const decodedRef = useRef(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const onDecodeRef = useRef(onDecode);
  onDecodeRef.current = onDecode;

  useEffect(() => {
    let cancelled = false;
    let resumeTimer = 0;
    decodedRef.current = false;
    setError('');
    const scanner = new Html5Qrcode(boxId, {
      formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
      useBarCodeDetectorIfSupported: true,
      verbose: false,
    });
    scannerRef.current = scanner;

    const start = async () => {
      try {
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 15,
            disableFlip: true,
            videoConstraints: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
            qrbox: (w, h) => {
              const s = Math.floor(Math.min(w, h) * 0.9);
              return { width: Math.max(160, s), height: Math.max(160, s) };
            },
          },
          (text) => {
            if (cancelled || decodedRef.current) return;
            decodedRef.current = true;
            try { scanner.pause(true); } catch { /* bỏ qua */ }
            onDecodeRef.current(text);
            // Nếu màn hình vẫn giữ camera (QR không dùng được), tự quét tiếp sau 1,2 giây
            resumeTimer = window.setTimeout(() => {
              if (cancelled) return;
              decodedRef.current = false;
              try { scanner.resume(); } catch { /* bỏ qua */ }
            }, 1200);
          },
          () => { /* bỏ qua lỗi từng frame */ }
        );
        if (cancelled) {
          try { await scanner.stop(); } catch { /* bỏ qua */ }
          try { scanner.clear(); } catch { /* bỏ qua */ }
        }
      } catch (e) {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        onError?.(msg);
      }
    };
    start();

    return () => {
      cancelled = true;
      window.clearTimeout(resumeTimer);
      const s = scannerRef.current;
      scannerRef.current = null;
      try {
        if (s && s.isScanning) {
          s.stop().then(() => { try { s.clear(); } catch { /* bỏ qua */ } }).catch(() => undefined);
        } else if (s) {
          try { s.clear(); } catch { /* bỏ qua */ }
        }
      } catch { /* bỏ qua */ }
    };
  }, [boxId]);

  return (
    <div className={className}>
      <div className="relative overflow-hidden rounded-lg border-2 border-pccc-ink bg-black">
        <div id={boxId} className="min-h-[240px] w-full" />
        <div className="pointer-events-none absolute inset-x-6 top-1/2 h-0.5 -translate-y-1/2 bg-pccc-red/80" aria-hidden />
      </div>
      {hint ? <p className="mt-2 text-center text-xs font-medium text-slate-600">{hint}</p> : null}
      {error ? (
        <p className="mt-2 rounded-lg border border-pccc-red bg-pccc-redSoft px-3 py-2 text-xs font-medium text-pccc-redDark">
          Không mở được camera: {error}. Hãy cấp quyền Camera cho trình duyệt/ứng dụng rồi thử lại, hoặc dùng nút "Tìm thiết bị" / dán liên kết.
        </p>
      ) : null}
    </div>
  );
}
