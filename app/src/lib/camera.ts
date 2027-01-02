export interface CameraInfo {
  deviceId: string;
  label: string;
}

export type CameraSide = 'rear' | 'front' | 'unknown';

/** Bỏ dấu tiếng Việt để so khớp nhãn camera ở mọi ngôn ngữ ("Camera sau", "Camera trước", "siêu rộng"…). */
function norm(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
}

export function cameraSide(label: string): CameraSide {
  const s = norm(label);
  if (/facing front|\bfront\b|\btruoc\b|selfie|facetime|\buser\b/.test(s)) return 'front';
  if (/facing back|\bback\b|\brear\b|environment|\bsau\b|arriere|trasera|hinten|posteriore|背面|后置/.test(s)) return 'rear';
  return 'unknown';
}

/** Ống kính phụ (siêu rộng, tele, macro…) — ảnh bị kéo góc, mã QR nhỏ nên không dùng để quét. */
export function isExtraLens(label: string): boolean {
  return /ultra|sieu rong|tele|macro|depth|tof|bokeh|mono|periscope|zoom/.test(norm(label));
}

/** Nhãn kiểu "camera2 3, facing back" của Chrome Android → số camera2 (trên Samsung: 0 = camera sau chính). */
function camNumber(label: string): number | null {
  const m = /\bcamera2 (\d+)\b/.exec(norm(label));
  return m ? Number(m[1]) : null;
}

/**
 * Xếp thứ tự camera: camera sau chính trước (camera2 số nhỏ nhất), rồi ống kính sau phụ,
 * rồi camera chưa rõ (webcam máy tính), camera trước cuối cùng.
 */
export function orderCameras(list: CameraInfo[]): CameraInfo[] {
  const rank = (c: CameraInfo): number => {
    const side = cameraSide(c.label);
    if (side === 'front') return 3;
    if (side === 'unknown') return 2;
    return isExtraLens(c.label) ? 1 : 0;
  };
  return list
    .map((c, i) => ({ c, i, r: rank(c), n: camNumber(c.label) }))
    .sort((a, b) => a.r - b.r || (a.n ?? 1e6) - (b.n ?? 1e6) || a.i - b.i)
    .map((x) => x.c);
}

/** Camera tốt nhất để quét QR (phần tử đầu sau khi xếp thứ tự); '' nếu không có camera nào. */
export function pickQrCamera(list: CameraInfo[]): string {
  return orderCameras(list)[0]?.deviceId || '';
}

/** Camera kế tiếp khi người dùng bấm "Đổi camera" (vòng lại từ đầu); null nếu chỉ có ≤ 1 camera. */
export function nextCamera(list: CameraInfo[], currentId: string): CameraInfo | null {
  if (list.length < 2) return null;
  const ordered = orderCameras(list);
  const i = ordered.findIndex((c) => c.deviceId === currentId);
  return ordered[(i + 1) % ordered.length];
}
