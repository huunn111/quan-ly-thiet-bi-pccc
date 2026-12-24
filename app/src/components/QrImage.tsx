import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export function QrImage({ text, size = 200, className }: { text: string; size?: number; className?: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    if (!text) { setSrc(''); return; }
    QRCode.toDataURL(text, { width: size * 2, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0F172A', light: '#FFFFFF' } })
      .then((url) => { if (alive) setSrc(url); })
      .catch(() => { if (alive) setSrc(''); });
    return () => { alive = false; };
  }, [text, size]);
  if (!src) return <div className="flex items-center justify-center rounded-lg border border-dashed border-pccc-line text-xs text-slate-500" style={{ width: size, height: size }}>Đang tạo QR…</div>;
  return <img src={src} width={size} height={size} alt="Mã QR" className={className} />;
}
