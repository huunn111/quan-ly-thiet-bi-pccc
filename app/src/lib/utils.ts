import type { Category, ComputedStatus } from '../types';

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/** SHA-1 hex (đồng bộ) — dùng cho workspace_id = sha1(api_url + "|" + tenant_id).slice(0,16) */
export function sha1Hex(input: string): string {
  const msg = new TextEncoder().encode(input);
  const bitLen = msg.length * 8;
  const total = (((msg.length + 1 + 8 + 63) >> 6) << 6);
  const buf = new Uint8Array(total);
  buf.set(msg);
  buf[msg.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 4, bitLen >>> 0, false);
  dv.setUint32(total - 8, Math.floor(bitLen / 0x100000000), false);
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);
  for (let i = 0; i < total; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = dv.getUint32(i + j * 4, false);
    for (let j = 16; j < 80; j++) {
      const x = w[j - 3] ^ w[j - 8] ^ w[j - 14] ^ w[j - 16];
      w[j] = (x << 1) | (x >>> 31);
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let j = 0; j < 80; j++) {
      let f: number, k: number;
      if (j < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
      else if (j < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (j < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      const t = ((((a << 5) | (a >>> 27)) >>> 0) + f + e + k + w[j]) >>> 0;
      e = d; d = c; c = ((b << 30) | (b >>> 2)) >>> 0; b = a; a = t;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  return [h0, h1, h2, h3, h4].map((x) => x.toString(16).padStart(8, '0')).join('');
}

export function workspaceIdOf(apiUrl: string, tenantId: string): string {
  return sha1Hex(apiUrl + '|' + tenantId).slice(0, 16);
}

/**
 * Khóa (workspace_id) của công trình khi kết nối. Một địa chỉ máy chủ chỉ thuộc một công trình:
 * nếu đã có công trình cùng api_url (kể cả mang mã công trình cũ sau khi đổi mã) thì giữ nguyên khóa cũ
 * để không tạo mục trùng và giữ phiên đăng nhập, hàng đợi, thiết bị lưu offline trên máy.
 */
export function workspaceKeyFor(list: Array<{ workspace_id: string; api_url: string }>, apiUrl: string, tenantId: string): string {
  const byId = workspaceIdOf(apiUrl, tenantId);
  const hit = list.find((w) => w.workspace_id === byId) || list.find((w) => w.api_url === apiUrl);
  return hit ? hit.workspace_id : byId;
}

export function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function b64urlEncode(obj: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode<T>(s: string): T | null {
  try {
    const p = s.replace(/-/g, '+').replace(/_/g, '/');
    const pad = p + '='.repeat((4 - (p.length % 4)) % 4);
    const bin = atob(pad);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    return null;
  }
}

/** Ngày giờ Việt Nam dạng YYYY-MM-DD */
export function vnYmd(date: Date | string = new Date()): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Tháng lịch YYYY-MM theo giờ Việt Nam (dùng khi quy đổi dữ liệu cũ Google Sheets tự đổi kiểu ngày). */
export function vnCalendarMonth(date: Date | string = new Date()): string {
  return vnYmd(date).slice(0, 7);
}

/** Kỳ kiểm tra YYYY-MM: từ ngày bắt đầu kỳ (mặc định 15, đổi trong Cài đặt) đến hết ngày liền trước của tháng sau. */
export function vnMonth(date: Date | string = new Date(), startDay = 15): string {
  const [y, m, d] = vnYmd(date).split('-').map(Number);
  let yy = y, mm = m;
  if (d < (startDay || 15)) { mm -= 1; if (mm < 1) { mm = 12; yy -= 1; } }
  return `${yy}-${String(mm).padStart(2, '0')}`;
}

/** Khoảng ngày của kỳ YYYY-MM: từ ngày bắt đầu kỳ MM đến hết ngày liền trước ngày bắt đầu kỳ MM+1 */
export function periodRange(period?: string | null, startDay = 15): { start: string; end: string } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(String(period || ''));
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]);
  const s = Math.min(28, Math.max(1, Math.round(Number(startDay) || 15)));
  const ny = mo === 12 ? y + 1 : y, nm = mo === 12 ? 1 : mo + 1;
  const pad = (n: number) => String(n).padStart(2, '0');
  const end = new Date(Date.UTC(ny, nm - 1, s) - 86400000);
  return { start: `${pad(s)}/${pad(mo)}/${y}`, end: `${pad(end.getUTCDate())}/${pad(end.getUTCMonth() + 1)}/${end.getUTCFullYear()}` };
}

/** Kỳ (YYYY-MM, hoặc chuỗi ngày/ISO do Google Sheets tự đổi) → hiển thị MM/YYYY */
export function formatPeriod(period?: string | null): string {
  if (!period) return '—';
  const s = String(period).trim();
  const m = /^(\d{4})-(\d{2})/.exec(s);
  if (m && s.length <= 10) return `${m[2]}/${m[1]}`;
  const d = new Date(s);
  if (!isNaN(d.getTime())) {
    const ym = vnCalendarMonth(d);
    const k = /^(\d{4})-(\d{2})$/.exec(ym);
    if (k) return `${k[2]}/${k[1]}`;
  }
  return m ? `${m[2]}/${m[1]}` : s;
}

/** Nhãn cột "Kỳ": Tháng MM/YYYY */
export function formatPeriodLabel(period?: string | null): string {
  const v = formatPeriod(period);
  return v === '—' ? v : `Tháng ${v}`;
}

/** Chu kỳ bảo dưỡng chuyên sâu / nạp sạc mặc định (tháng) — theo bảng quy định PCCC (QCVN 10:2025/BCA, TCVN 7435-2) */
export const DEFAULT_CYCLES: Record<string, number> = {
  'bột': 60, 'CO2': 60, 'hộp cứu hỏa': 12, 'đèn EXIT': 12, 'chiếu sáng sự cố': 12, 'trang thiết bị cá nhân': 12,
};

/** Chọn chu kỳ bảo dưỡng (tháng) theo tên thiết bị / nhóm thiết bị */
export function cycleMonthsFor(name: string, category: string, cycles?: Record<string, number> | null): number {
  const c = { ...DEFAULT_CYCLES, ...(cycles || {}) };
  if (/CO2/i.test(name)) return Number(c['CO2'] || 0);
  if (/bột/i.test(name)) return Number(c['bột'] || 0);
  if (category === 'HOP_CUU_HOA') return Number(c['hộp cứu hỏa'] || 0);
  if (category === 'DEN_EXIT') return Number(c['đèn EXIT'] || 0);
  if (category === 'CHIEU_SANG_SU_CO') return Number(c['chiếu sáng sự cố'] || 0);
  if (category === 'TRANG_THIET_BI_CA_NHAN') return Number(c['trang thiết bị cá nhân'] || 0);
  return 0;
}

export function todayVnYmd(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export type GaugeStyle = 'pressure' | 'ring' | 'bar' | 'none';

/** Kiểu hiển thị đồng hồ tiến độ ở Tổng quan (lưu trên thiết bị này). */
export function gaugeStyle(): GaugeStyle {
  try {
    const v = localStorage.getItem('pccc_gauge_style');
    return v === 'ring' || v === 'bar' || v === 'none' ? v : 'pressure';
  } catch { return 'pressure'; }
}

export function setGaugeStyle(style: GaugeStyle): void {
  try { localStorage.setItem('pccc_gauge_style', style); } catch { /* bỏ qua */ }
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d);
}

export function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso.length <= 10 ? iso + 'T00:00:00+07:00' : iso);
  if (isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}

export function daysUntil(ymd?: string | null): number | null {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const a = todayVnYmd().split('-').map(Number);
  const b = ymd.split('-').map(Number);
  const t1 = Date.UTC(a[0], a[1] - 1, a[2]);
  const t2 = Date.UTC(b[0], b[1] - 1, b[2]);
  return Math.round((t2 - t1) / 86400000);
}

export function nowIsoLocal(): string {
  return new Date().toISOString();
}

/** Địa chỉ gốc của app (GitHub Pages: https://owner.github.io/repo/) */
export function currentAppBase(): string {
  const u = new URL(window.location.href);
  let path = u.pathname;
  if (path.endsWith('/index.html')) path = path.slice(0, -'index.html'.length);
  if (!path.endsWith('/')) path += '/';
  return u.origin + path;
}

export function isLocalhostBase(base: string): boolean {
  try {
    const h = new URL(base).hostname;
    return h === 'localhost' || h === '127.0.0.1';
  } catch {
    return false;
  }
}

export function categoryLabel(cat: Category | string): string {
  return {
    BINH_CHUA_CHAY: 'Bình chữa cháy',
    HOP_CUU_HOA: 'Hộp cứu hỏa',
    DEN_EXIT: 'Đèn thoát hiểm EXIT',
    CHIEU_SANG_SU_CO: 'Chiếu sáng sự cố',
    TRANG_THIET_BI_CA_NHAN: 'Trang thiết bị cá nhân',
  }[cat] || cat;
}

export const STATUS_TONE: Record<ComputedStatus, { bg: string; text: string; border: string }> = {
  ACTIVE: { bg: 'bg-pccc-greenSoft', text: 'text-pccc-greenDark', border: 'border-pccc-green' },
  EXPIRING_SOON: { bg: 'bg-pccc-amberSoft', text: 'text-pccc-amberDark', border: 'border-pccc-amber' },
  EXPIRED: { bg: 'bg-pccc-amberSoft', text: 'text-pccc-amberDark', border: 'border-pccc-amber' },
  DEFECTIVE: { bg: 'bg-pccc-redSoft', text: 'text-pccc-redDark', border: 'border-pccc-red' },
  DECOMMISSIONED: { bg: 'bg-slate-200', text: 'text-slate-700', border: 'border-slate-400' },
};

export function loadImageFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Không đọc được ảnh.')); };
    img.src = url;
  });
}

/** Nén ảnh: maxWidth 1024px, JPEG quality 0.7, giảm dần đến khi < 300KB (§5.5) */
export async function compressImage(file: File): Promise<{ dataUrl: string; sizeBytes: number; width: number; height: number }> {
  const img = await loadImageFile(file);
  const maxW = 1024;
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (w > maxW) { h = Math.round((h * maxW) / w); w = maxW; }
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ nén ảnh.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const sizeOf = (d: string) => Math.floor(((d.length - d.indexOf(',') - 1) * 3) / 4);
  let quality = 0.7;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (sizeOf(dataUrl) > 300 * 1024 && quality > 0.32) {
    quality -= 0.08;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  let outW = w, outH = h;
  if (sizeOf(dataUrl) > 300 * 1024) {
    const c2 = document.createElement('canvas');
    outW = Math.round(w * 0.75); outH = Math.round(h * 0.75);
    c2.width = outW; c2.height = outH;
    const ctx2 = c2.getContext('2d');
    if (ctx2) {
      ctx2.fillStyle = '#fff'; ctx2.fillRect(0, 0, outW, outH);
      ctx2.drawImage(canvas, 0, 0, outW, outH);
      dataUrl = c2.toDataURL('image/jpeg', 0.6);
    }
  }
  return { dataUrl, sizeBytes: sizeOf(dataUrl), width: outW, height: outH };
}

export function dataUrlToBase64(dataUrl: string): string {
  const i = dataUrl.indexOf(',');
  return i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
}

export function downloadDataUrl(filename: string, dataUrl: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function normalizeApiUrl(url: string): string {
  return url.trim().replace(/\?.*$/, '');
}

export function isMobileViewport(): boolean {
  return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
}
