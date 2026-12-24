import Dexie, { type Table } from 'dexie';
import type { Inspection, Replacement } from '../types';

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

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      pending_inspections: 'id, created_at, status',
      pending_images: '++id, record_id, qr_code_id',
      pending_replacements: 'id, created_at, status',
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
