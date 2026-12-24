import { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

interface QrScannerProps {
  onDecode: (text: string) => void;
  onError?: (message: string) => void;
  className?: string;
  hint?: string;
}

/**
 * Camera quét QR dùng html5-qrcode (getUserMedia). Trên APK Capacitor cần quyền CAMERA
 * trong AndroidManifest.xml — WebView sẽ hỏi quyền hệ thống khi mở camera.
 */
export function QrScanner({ onDecode, onError, className, hint }: QrScannerProps) {
  const id = useId().replace(/[:]/g, '');
  const [error, setError] = useState('');
  const decodedRef = useRef(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    let cancelled = false;
    decodedRef.current = false;
    setError('');
    const scanner = new Html5Qrcode(id, {
      formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
      verbose: false,
    });
    scannerRef.current = scanner;

    const start = async () => {
      try {
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 12,
            qrbox: (w, h) => {
              const s = Math.floor(Math.min(w, h) * 0.72);
              return { width: Math.max(160, s), height: Math.max(160, s) };
            },
            aspectRatio: 1,
          },
          (text) => {
            if (cancelled || decodedRef.current) return;
            decodedRef.current = true;
            try { scanner.pause(true); } catch { /* bỏ qua */ }
            onDecode(text);
          },
          () => { /* bỏ qua lỗi từng frame */ }
        );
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
  }, [id]);

  return (
    <div className={className}>
      <div className="relative overflow-hidden rounded-xl border-2 border-pccc-ink bg-black">
        <div id={id} className="min-h-[240px] w-full [&_video]:!w-full [&_video]:!h-auto [&_video]:object-cover" />
        <div className="pointer-events-none absolute inset-x-6 top-1/2 h-0.5 -translate-y-1/2 bg-pccc-red/80" aria-hidden />
      </div>
      {hint ? <p className="mt-2 text-center text-xs font-medium text-slate-600">{hint}</p> : null}
      {error ? (
        <p className="mt-2 rounded-lg border border-pccc-red bg-pccc-redSoft px-3 py-2 text-xs font-medium text-pccc-redDark">
          Không mở được camera: {error}. Hãy cấp quyền Camera cho trình duyệt/ứng dụng hoặc dùng nút "Tìm thiết bị" bên dưới.
        </p>
      ) : null}
    </div>
  );
}
