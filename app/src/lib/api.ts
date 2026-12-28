import type { Device, Workspace } from '../types';
import { cacheDevice, cacheDevices } from './db';

/** Báo cho AppContext biết máy chủ không tới được / đã tới được lại (để hiện cảnh báo, tự tải lại). */
function netSignal(ok: boolean): void {
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(ok ? 'pccc:net-ok' : 'pccc:net-error'));
  } catch { /* bỏ qua */ }
}

export class ApiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'ApiError';
  }
}

export function isNetworkError(e: unknown): boolean {
  return e instanceof ApiError ? e.code === 'NETWORK' : true;
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return String(e);
}

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

/**
 * Gọi Apps Script Web App: POST JSON dạng Content-Type: text/plain (tránh preflight CORS).
 * Body: { action, token, payload } -> { ok, data } | { ok:false, error:{code,message} }
 */
export async function callApi<T>(
  apiUrl: string,
  action: string,
  payload: Record<string, unknown> = {},
  token = '',
  timeoutMs = 45000
): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(apiUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, token: token || '', payload }),
      signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    netSignal(false);
    throw new ApiError('NETWORK', 'Mất kết nối tới máy chủ công trình. Kiểm tra mạng và thử lại.');
  }
  clearTimeout(timer);
  netSignal(true);
  if (!res.ok) {
    throw new ApiError('NETWORK', `Máy chủ trả về lỗi HTTP ${res.status}.`);
  }
  const text = await res.text();
  let env: ApiEnvelope<T>;
  try {
    env = JSON.parse(text) as ApiEnvelope<T>;
  } catch {
    throw new ApiError('SERVER_ERROR', 'Phản hồi máy chủ không hợp lệ (không phải JSON).');
  }
  if (!env || typeof env !== 'object') throw new ApiError('SERVER_ERROR', 'Phản hồi máy chủ rỗng.');
  if (!env.ok) {
    throw new ApiError(env.error?.code || 'SERVER_ERROR', env.error?.message || 'Lỗi không xác định từ máy chủ.');
  }
  return env.data as T;
}

export async function callWorkspace<T>(ws: Workspace, action: string, payload: Record<string, unknown> = {}, token = '', timeoutMs?: number): Promise<T> {
  const res = await callApi<T>(ws.api_url, action, payload, token, timeoutMs);
  // Lưu bản sao thiết bị vào máy để quét QR kiểm tra được khi không có mạng
  try {
    const r = res as unknown as { devices?: Device[]; device?: Device };
    if (action === 'listDevices' && Array.isArray(r?.devices)) cacheDevices(ws.workspace_id, r.devices).catch(() => undefined);
    else if (action === 'getDevice' && r?.device) cacheDevice(ws.workspace_id, r.device).catch(() => undefined);
  } catch { /* bỏ qua */ }
  return res;
}
