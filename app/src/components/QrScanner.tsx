import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { nextCamera, orderCameras, type CameraInfo } from '../lib/camera';
import { cn } from '../lib/utils';
import { Spinner } from './ui';

interface QrScannerProps {
  onDecode: (text: string) => void;
  onError?: (message: string) => void;
  className?: string;
  hint?: string;
}

/**
 * Camera quét QR: khung hình là một ô vuông ở giữa giao diện (video được crop centered 1:1
 * bằng object-cover), chỉ giải mã phần vuông này bằng jsQR để quét nhanh và đúng vùng người
 * dùng đang nhìn thấy. Video ẩn cho đến khi soi được kích thước thật + vài khung hình đầu, nên
 * người dùng không thấy cảnh video gốc hình chữ nhật chuyển sang khung vuông.
 * Trên APK Capacitor cần quyền CAMERA trong AndroidManifest.xml.
 * Camera: mở camera sau (facingMode environment) rồi đối chiếu danh sách camera để chọn camera sau chính —
 * trình duyệt tự chọn có thể trúng camera siêu rộng (vd. Galaxy S10) làm mã QR nhỏ, không quét được.
 * Nút "Đổi camera" cho phép chọn tay khi máy có nhiều camera.
 */
export function QrScanner({ onDecode, onError, className, hint }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [cams, setCams] = useState<CameraInfo[]>([]);
  const [camId, setCamId] = useState(''); // '' = tự chọn camera sau chính; hoặc deviceId người dùng chọn
  const curCamRef = useRef('');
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
        const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: camId ? { deviceId: { exact: camId }, ...size } : { facingMode: { ideal: 'environment' }, ...size },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (!camId) {
          try {
            // Nhãn camera chỉ có sau khi được cấp quyền → liệt kê rồi mở lại camera sau chính nếu trình duyệt chọn nhầm ống kính khác
            const devices = await navigator.mediaDevices.enumerateDevices();
            const list = orderCameras(devices.filter((d) => d.kind === 'videoinput').map((d) => ({ deviceId: d.deviceId, label: d.label })));
            if (cancelled) return;
            setCams(list);
            const cur = stream.getVideoTracks()[0]?.getSettings?.().deviceId || '';
            const best = list[0]?.deviceId || '';
            if (best && cur && best !== cur) {
              setCamId(best); // effect chạy lại với camera chính; cleanup tắt stream này
              return;
            }
          } catch { /* không liệt kê được thì dùng camera trình duyệt đã chọn */ }
        }
        curCamRef.current = stream.getVideoTracks()[0]?.getSettings?.().deviceId || camId;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => undefined);
        // Chờ có kích thước thật của camera rồi chờ thêm vài khung hình để tỉ lệ crop 1:1 ổn định
        if (!video.videoWidth || !video.videoHeight) {
          await new Promise<void>((resolve) => {
            let done = false;
            const finish = () => { if (done) return; done = true; video.removeEventListener('loadedmetadata', finish); resolve(); };
            video.addEventListener('loadedmetadata', finish);
            window.setTimeout(finish, 1500);
          });
        }
        await new Promise<void>((resolve) => window.setTimeout(resolve, 220));
        if (cancelled) return;
        setReady(true);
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
      // Quét dày hơn (≈20 khung/giây) để bắt mã nhanh, đỡ phải giữ máy lâu
      if (now < pausedUntil || now - lastScan < 50) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
      lastScan = now;

      // Vùng nhìn thấy của video trong ô vuông (object-cover): vuông centered ở giữa khung hình
      const side = Math.min(video.videoWidth, video.videoHeight);
      const sx = (video.videoWidth - side) / 2;
      const sy = (video.videoHeight - side) / 2;
      // Giải mã ở độ phân giải cao (tối đa 640px) để đọc được tem nhỏ / đặt xa hơn
      const out = Math.min(640, side);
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
  }, [camId]);

  const switchCamera = () => {
    const next = nextCamera(cams, curCamRef.current);
    if (!next) return;
    setError('');
    setReady(false);
    setCamId(next.deviceId);
  };

  return (
    <div className={className}>
      <div
        className="relative mx-auto w-full max-w-[340px] overflow-hidden rounded-lg border-2 border-pccc-ink bg-black"
        style={{ aspectRatio: '1 / 1' }}
      >
        <video
          ref={videoRef}
          className={cn('absolute inset-0 h-full w-full object-cover transition-opacity duration-200', ready ? 'opacity-100' : 'opacity-0')}
          style={{ objectFit: 'cover', objectPosition: 'center' }}
          muted
          playsInline
          autoPlay
          preload="auto"
          aria-label="Camera quét mã QR"
        />
        {!ready && !error ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white" aria-live="polite">
            <Spinner className="text-white" />
            <span className="text-xs font-semibold">Đang mở camera…</span>
          </div>
        ) : null}
        <canvas ref={canvasRef} className="hidden" aria-hidden />
        {/* Khung căn giữa + đường lướt */}
        <div className="pointer-events-none absolute inset-6 rounded-md border-2 border-white/85 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" aria-hidden />
        <div className="pointer-events-none absolute inset-x-10 top-1/2 h-0.5 -translate-y-1/2 bg-pccc-red/90" aria-hidden />
      </div>
      {hint ? <p className="mt-2 text-center text-xs font-medium text-slate-600">{hint}</p> : null}
      {cams.length > 1 ? (
        <button type="button" onClick={switchCamera} className="mx-auto mt-2 block rounded-lg border border-pccc-line bg-white px-3 py-1.5 text-xs font-semibold text-pccc-ink2">
          ↻ Đổi camera
        </button>
      ) : null}
      {error ? (
        <p className="mt-2 rounded-lg border border-pccc-red bg-pccc-redSoft px-3 py-2 text-xs font-medium text-pccc-redDark">
          Không mở được camera: {error}. Hãy cấp quyền Camera cho trình duyệt/ứng dụng rồi thử lại, hoặc dùng nút "Tìm thiết bị" / dán liên kết.
        </p>
      ) : null}
    </div>
  );
}
