import Dexie, { type Table } from 'dexie';
import type { Device, Inspection, Replacement } from '../types';

export interface PendingInspection {
  id: string;
  created_at: string;
  payload: Inspection & { paper_card_signed?: boolean };
  status: 'pending' | 'error';
  error?: string;
  retries?: number;
}

export interface PendingImage {
  id?: number;
  record_id: string;
  qr_code_id: string;
  index: number;
  data_url: string;
  file_name: string;
  created_at: string;
}

export interface PendingReplacement {
  id: string;
  created_at: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'error';
  error?: string;
}

export class PcccDb extends Dexie {
  pending_inspections!: Table<PendingInspection, string>;
  pending_images!: Table<PendingImage, number>;
  pending_replacements!: Table<PendingReplacement, string>;
  /** Bản sao danh sách thiết bị lấy từ máy chủ — để quét QR kiểm tra được khi không có mạng. */
  devices!: Table<Device, string>;
  meta!: Table<{ key: string; value: string }, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      pending_inspections: 'id, created_at, status',
      pending_images: '++id, record_id, qr_code_id',
      pending_replacements: 'id, created_at, status',
    });
    this.version(2).stores({
      pending_inspections: 'id, created_at, status',
      pending_images: '++id, record_id, qr_code_id',
      pending_replacements: 'id, created_at, status',
      devices: 'id, qr_code_id, device_code, sub_zone',
      meta: 'key',
    });
  }
}

const dbCache = new Map<string, PcccDb>();

/** Mỗi workspace 1 IndexedDB riêng: pccc_offline_db_${workspace_id} */
export function getDb(workspaceId: string): PcccDb {
  const name = `pccc_offline_db_${workspaceId}`;
  let db = dbCache.get(name);
  if (!db) {
    db = new PcccDb(name);
    dbCache.set(name, db);
  }
  return db;
}

export async function clearWorkspaceDb(workspaceId: string): Promise<void> {
  const db = getDb(workspaceId);
  await db.pending_inspections.clear();
  await db.pending_images.clear();
  await db.pending_replacements.clear();
}

/** Lưu danh sách thiết bị vào máy (gọi sau mỗi lần listDevices thành công). */
export async function cacheDevices(workspaceId: string, list: Device[]): Promise<void> {
  if (!Array.isArray(list) || !list.length) return;
  const db = getDb(workspaceId);
  const now = new Date().toISOString();
  await db.transaction('rw', db.devices, db.meta, async () => {
    await db.devices.bulkPut(list.map((d) => ({ ...d, qr_code_id: String(d.qr_code_id || '').toUpperCase() })));
    await db.meta.put({ key: 'devices_cached_at', value: now });
  });
}

export async function cacheDevice(workspaceId: string, d: Device): Promise<void> {
  if (!d || !d.id) return;
  await getDb(workspaceId).devices.put({ ...d, qr_code_id: String(d.qr_code_id || '').toUpperCase() });
}

/** Tìm thiết bị đã lưu trên máy theo mã QR, id hoặc mã hiệu (không phân biệt hoa thường). */
export async function getCachedDevice(workspaceId: string, key: string): Promise<Device | null> {
  const k = String(key || '').trim();
  if (!k) return null;
  const db = getDb(workspaceId);
  const ku = k.toUpperCase();
  const byQr = await db.devices.where('qr_code_id').equals(ku).first();
  if (byQr) return byQr;
  const byId = await db.devices.get(k);
  if (byId) return byId;
  const all = await db.devices.toArray();
  return all.find((d) => String(d.qr_code_id).toUpperCase() === ku || String(d.device_code).toUpperCase() === ku) || null;
}

/** Tìm kiếm thiết bị đã lưu trên máy (dùng khi không có mạng). */
export async function searchCachedDevices(workspaceId: string, q: string, limit = 30): Promise<Device[]> {
  const needle = String(q || '').trim().toLowerCase();
  if (!needle) return [];
  const all = await getDb(workspaceId).devices.toArray();
  return all
    .filter((d) => [d.qr_code_id, d.device_code, d.device_name, d.location_detail, d.room_corridor].join(' ').toLowerCase().includes(needle))
    .slice(0, limit);
}

export async function cachedDeviceCount(workspaceId: string): Promise<number> {
  try { return await getDb(workspaceId).devices.count(); } catch { return 0; }
}

export async function queueCounts(workspaceId: string): Promise<{ inspections: number; images: number; replacements: number; errors: number }> {
  const db = getDb(workspaceId);
  const [inspections, images, replacements, errInsp, errRep] = await Promise.all([
    db.pending_inspections.count(),
    db.pending_images.count(),
    db.pending_replacements.count(),
    db.pending_inspections.where('status').equals('error').count(),
    db.pending_replacements.where('status').equals('error').count(),
  ]);
  return { inspections, images, replacements, errors: errInsp + errRep };
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && navigator.storage.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    /* bỏ qua */
  }
  return false;
}

export type { Inspection, Replacement };
