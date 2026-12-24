import { b64urlEncode, b64urlDecode } from './utils';

export interface ConnectPayload {
  api_url: string;
  tenant_id: string;
  org_name?: string;
  app_url?: string;
}

export interface CardPayload {
  api_url: string;
  tenant_id: string;
  qr_code_id: string;
}

export interface ParsedQr {
  type: 'card' | 'connect' | 'qr';
  api_url?: string;
  tenant_id?: string;
  org_name?: string;
  qr_code_id?: string;
  app_url?: string;
}

function baseWithSlash(appBase: string): string {
  return appBase.endsWith('/') ? appBase : appBase + '/';
}

/** QR Kết nối Công trình: https://<app-domain>/#/connect?d=Base64URL(JSON{a, t, u}) — khóa ngắn để QR thưa, dễ quét.
 *  Tên đơn vị lấy từ ping; vẫn đọc được định dạng cũ {api_url, tenant_id, org_name, app_url}. */
export function buildConnectUrl(appBase: string, p: ConnectPayload): string {
  const base = baseWithSlash(appBase);
  return `${base}#/connect?d=${b64urlEncode({ a: p.api_url, t: p.tenant_id, u: base })}`;
}

/** QR tem thiết bị (Thẻ theo dõi điện tử công khai): https://<app-domain>/#/card?d=Base64URL(JSON{api_url, tenant_id, qr_code_id}) */
export function buildCardUrl(appBase: string, apiUrl: string, tenantId: string, qrCodeId: string): string {
  const base = baseWithSlash(appBase);
  return `${base}#/card?d=${b64urlEncode({ api_url: apiUrl, tenant_id: tenantId, qr_code_id: qrCodeId })}`;
}

/** Đọc tham số `d` từ hash/query hiện tại (dùng cho trang /connect và /card). */
export function readDParamFromLocation(search: string, hash: string): string {
  const pick = (s: string) => {
    const i = s.indexOf('?');
    if (i < 0) return '';
    const params = new URLSearchParams(s.slice(i + 1));
    return params.get('d') || '';
  };
  return pick(hash) || pick(search) || new URLSearchParams(search).get('d') || '';
}

export function parseQrText(raw: string): ParsedQr | null {
  const text = (raw || '').trim();
  if (!text) return null;
  // Mã QR chỉ chứa qr_code_id thuần: DKTT-BCH-001
  if (/^[A-Z0-9]+-[A-Z]+-\d{3,}$/i.test(text)) {
    return { type: 'qr', qr_code_id: text.toUpperCase() };
  }
  // URL có tham số d=
  const m = text.match(/[?&#]d=([A-Za-z0-9_-]+)/);
  if (m) {
    const obj = b64urlDecode<Record<string, unknown>>(m[1]);
    if (obj && typeof obj === 'object') {
      const apiUrl = obj.api_url ?? obj.a;
      const qrCodeId = obj.qr_code_id ?? obj.q;
      const tenantId = obj.tenant_id ?? obj.t ?? '';
      const appUrl = obj.app_url ?? obj.u;
      if (apiUrl && qrCodeId) {
        return {
          type: 'card',
          api_url: String(apiUrl),
          tenant_id: String(tenantId),
          qr_code_id: String(qrCodeId).toUpperCase(),
        };
      }
      if (apiUrl) {
        return {
          type: 'connect',
          api_url: String(apiUrl),
          tenant_id: String(tenantId),
          org_name: String(obj.org_name ?? obj.o ?? ''),
          app_url: appUrl ? String(appUrl) : undefined,
        };
      }
    }
  }
  // Dán thẳng URL Web App Apps Script
  if (/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/i.test(text)) {
    return { type: 'connect', api_url: text };
  }
  return null;
}
