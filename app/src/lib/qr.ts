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

/** QR Kết nối Công trình: https://<app-domain>/#/connect?d=Base64URL(JSON{api_url, tenant_id, org_name}) */
export function buildConnectUrl(appBase: string, p: ConnectPayload): string {
  const base = baseWithSlash(appBase);
  return `${base}#/connect?d=${b64urlEncode({ api_url: p.api_url, tenant_id: p.tenant_id, org_name: p.org_name || '', app_url: base })}`;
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
      if (obj.qr_code_id && obj.api_url) {
        return {
          type: 'card',
          api_url: String(obj.api_url),
          tenant_id: String(obj.tenant_id || ''),
          qr_code_id: String(obj.qr_code_id).toUpperCase(),
        };
      }
      if (obj.api_url) {
        return {
          type: 'connect',
          api_url: String(obj.api_url),
          tenant_id: String(obj.tenant_id || ''),
          org_name: String(obj.org_name || ''),
          app_url: obj.app_url ? String(obj.app_url) : undefined,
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
