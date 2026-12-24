import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

interface QrScannerProps {
  onDecode: (text: string) => void;
  onError?: (message: string) => void;
  className?: string;
  hint?: string;
}

/**
 * Camera quét QR: khung hình là một ô vuông ở giữa giao diện (video được crop centered 1:1
 * bằng object-cover), chỉ giải mã phần vuông này bằng jsQR để quét nhanh và đúng vùng người
 * dùng đang nhìn thấy. Trên APK Capacitor cần quyền CAMERA trong AndroidManifest.xml.
 */
export function QrScanner({ onDecode, onError, className, hint }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState('');
  const onDecodeRef = useRef(onDecode);
  onDecodeRef.current = onDecode;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    let raf = 0;
    let lastScan = 0;
    let pausedUntil = 0;
    let lastText = '';
    let lastAt = 0;

    const start = async () => {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('Trình duyệt không hỗ trợ truy cập camera (getUserMedia).');
        }
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => undefined);
        tick();
      } catch (e) {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        onErrorRef.current?.(msg);
      }
    };

    const tick = () => {
      if (cancelled) return;
      raf = window.requestAnimationFrame(tick);
      const now = performance.now();
      if (now < pausedUntil || now - lastScan < 90) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
      lastScan = now;

      // Vùng nhìn thấy của video trong ô vuông (object-cover): vuông centered ở giữa khung hình
      const side = Math.min(video.videoWidth, video.videoHeight);
      const sx = (video.videoWidth - side) / 2;
      const sy = (video.videoHeight - side) / 2;
      const out = Math.min(480, side);
      canvas.width = out;
      canvas.height = out;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(video, sx, sy, side, side, 0, 0, out, out);
      let image: ImageData;
      try {
        image = ctx.getImageData(0, 0, out, out);
      } catch {
        return;
      }
      const res = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
      const text = res?.data?.trim();
      if (!text) return;
      // Bỏ qua cùng một mã quét lặp lại ngay lập tức
      if (text === lastText && now - lastAt < 1500) return;
      lastText = text;
      lastAt = now;
      pausedUntil = now + 1200;
      onDecodeRef.current(text);
    };

    start();

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      const video = videoRef.current;
      if (video) video.srcObject = null;
    };
  }, []);

  return (
    <div className={className}>
      <div className="relative mx-auto aspect-square w-full max-w-[340px] overflow-hidden rounded-lg border-2 border-pccc-ink bg-black">
        <video
          ref={videoRef}
          className="h-full w-full object-cover"
          muted
          playsInline
          autoPlay
          aria-label="Camera quét mã QR"
        />
        <canvas ref={canvasRef} className="hidden" aria-hidden />
        {/* Khung căn giữa + đường lướt */}
        <div className="pointer-events-none absolute inset-6 rounded-md border-2 border-white/85 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" aria-hidden />
        <div className="pointer-events-none absolute inset-x-10 top-1/2 h-0.5 -translate-y-1/2 bg-pccc-red/90" aria-hidden />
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
