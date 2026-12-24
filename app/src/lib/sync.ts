import { getDb, queueCounts } from './db';
import { callWorkspace, isNetworkError, errorMessage } from './api';
import type { Workspace, EvidenceImage } from '../types';

let syncing = false;

export interface SyncRunResult {
  uploadedImages: number;
  submittedInspections: number;
  submittedReplacements: number;
  errors: number;
  stoppedByNetwork: boolean;
}

/**
 * Đồng bộ hàng đợi offline theo đúng thứ tự: pending_images -> pending_inspections -> pending_replacements.
 * Idempotent nhờ id (UUID) sinh sẵn từ app; retry không tạo trùng trên server.
 */
export async function processQueue(ws: Workspace, token: string): Promise<SyncRunResult> {
  const result: SyncRunResult = { uploadedImages: 0, submittedInspections: 0, submittedReplacements: 0, errors: 0, stoppedByNetwork: false };
  if (syncing) return result;
  syncing = true;
  const db = getDb(ws.workspace_id);
  try {
    // --- 1) Ảnh minh chứng + 2) Bản ghi kiểm tra ---
    const inspections = await db.pending_inspections.orderBy('created_at').toArray();
    for (const item of inspections) {
      if (item.status === 'error') continue; // lỗi nghiệp vụ -> chờ người dùng xử lý
      try {
        const imgs = await db.pending_images.where('record_id').equals(item.id).toArray();
        let evidence: EvidenceImage[] = Array.isArray(item.payload.evidence_images) ? item.payload.evidence_images.slice() : [];
        for (const img of imgs) {
          const res = await callWorkspace<{ drive_file_id: string; url: string }>(
            ws,
            'uploadEvidenceImage',
            { record_id: item.id, qr_code_id: img.qr_code_id, index: img.index, filename: img.file_name, base64_jpeg: img.data_url },
            token,
            60000
          );
          evidence = evidence.filter((e) => e.id !== 'img' + img.index);
          evidence.push({ id: 'img' + img.index, drive_file_id: res.drive_file_id, url: res.url, uploaded: true, name: img.file_name });
          await db.pending_images.delete(img.id!);
          result.uploadedImages++;
          item.payload.evidence_images = evidence;
          await db.pending_inspections.put({ ...item, payload: item.payload });
        }
        await callWorkspace(ws, 'submitInspection', { ...item.payload, evidence_images: evidence }, token);
        await db.pending_inspections.delete(item.id);
        result.submittedInspections++;
      } catch (e) {
        if (isNetworkError(e)) {
          result.stoppedByNetwork = true;
          break;
        }
        result.errors++;
        await db.pending_inspections.put({ ...item, status: 'error', error: errorMessage(e), retries: (item.retries || 0) + 1 });
      }
    }

    // --- 3) Thay mới / nạp sạc ---
    if (!result.stoppedByNetwork) {
      const reps = await db.pending_replacements.orderBy('created_at').toArray();
      for (const r of reps) {
        if (r.status === 'error') continue;
        try {
          await callWorkspace(ws, 'replaceDevice', r.payload, token);
          await db.pending_replacements.delete(r.id);
          result.submittedReplacements++;
        } catch (e) {
          if (isNetworkError(e)) {
            result.stoppedByNetwork = true;
            break;
          }
          result.errors++;
          await db.pending_replacements.put({ ...r, status: 'error', error: errorMessage(e) });
        }
      }
    }
  } finally {
    syncing = false;
  }
  return result;
}

export async function getQueueCounts(workspaceId: string) {
  return queueCounts(workspaceId);
}

/** Đưa các bản ghi bị lỗi trở lại trạng thái chờ để thử lại. */
export async function retryFailedItems(workspaceId: string): Promise<void> {
  const db = getDb(workspaceId);
  const badInsp = await db.pending_inspections.where('status').equals('error').toArray();
  for (const it of badInsp) await db.pending_inspections.put({ ...it, status: 'pending', error: '' });
  const badRep = await db.pending_replacements.where('status').equals('error').toArray();
  for (const it of badRep) await db.pending_replacements.put({ ...it, status: 'pending', error: '' });
}

/** Xoá các bản ghi lỗi không thể đồng bộ (sau khi người dùng xem lý do). */
export async function discardFailedItems(workspaceId: string): Promise<void> {
  const db = getDb(workspaceId);
  const badInsp = await db.pending_inspections.where('status').equals('error').toArray();
  for (const it of badInsp) {
    await db.pending_images.where('record_id').equals(it.id).delete();
    await db.pending_inspections.delete(it.id);
  }
  const badRep = await db.pending_replacements.where('status').equals('error').toArray();
  for (const it of badRep) await db.pending_replacements.delete(it.id);
}
