import * as XLSX from 'xlsx';
import type { Category, SeedDevice } from '../types';

export interface ImportRow {
  category: Category;
  sub_zone: string;
  duty_position: string;
  device_code: string;
  device_name: string;
  elevation_section?: string;
  room_corridor?: string;
  location_detail?: string;
  origin_country?: string;
  commissioned_date?: string;
  expiry_date?: string;
  last_recharge_date?: string;
  inspection_stamp_no?: string;
  specifications?: string;
  cabinet_components?: Array<{ name: string; quantity: number; note?: string }> | null;
  total_bulbs?: number | null;
  coordination_note?: string;
  quantity?: number;
  qr_code_id?: string;
  stt_excel?: number | null;
}

type Cell = unknown;

function text(v: Cell): string {
  if (v === null || v === undefined) return '';
  return String(v).replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n+/g, ' ').trim();
}
function norm(v: Cell): string {
  return text(v).toLowerCase();
}
function pad2(n: number): string { return n < 10 ? '0' + n : String(n); }
function isNum(v: Cell): v is number { return typeof v === 'number' && isFinite(v); }
function isStt(v: Cell): boolean { return isNum(v) || /^\d+$/.test(text(v)); }
function isSection(v: Cell): boolean { return /^[IVXLC]+\s*[.)]/i.test(text(v)); }

function toDateStr(v: Cell): string {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date && !isNaN(v.getTime())) return `${v.getFullYear()}-${pad2(v.getMonth() + 1)}-${pad2(v.getDate())}`;
  if (isNum(v)) {
    const d = XLSX.SSF.parse_date_code(v);
    if (d && d.y) return `${d.y}-${pad2(d.m)}-${pad2(d.d)}`;
    return '';
  }
  const s = text(v);
  let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (m) return `${m[3]}-${pad2(+m[2])}-${pad2(+m[1])}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return '';
}

function findHeader(rows: Cell[][], names: string[]): number {
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    if (names.includes(norm(rows[i]?.[0]))) return i;
  }
  return -1;
}
function colOf(hr: Cell[], pred: (s: string) => boolean, fallback: number): number {
  for (let c = 0; c < hr.length; c++) if (pred(norm(hr[c]))) return c;
  return fallback;
}
function firstNum(row: Cell[], from: number, to: number): number | null {
  for (let c = from; c <= to; c++) if (isNum(row[c])) return row[c] as number;
  return null;
}

function sheetRows(wb: XLSX.WorkBook, name: string): Cell[][] | null {
  const ws = wb.Sheets[name];
  if (!ws) return null;
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true }) as Cell[][];
}

function parseBch(rows: Cell[][], base: { sub_zone: string; duty_position: string }, out: ImportRow[], warnings: string[]) {
  const h = findHeader(rows, ['tt']);
  if (h < 0) { warnings.push('BCH: không thấy dòng tiêu đề TT'); return; }
  const hr = rows[h];
  const cName = colOf(hr, (s) => s.includes('loại phương tiện'), 1);
  const cCode = colOf(hr, (s) => s === 'mã hiệu', 2);
  const cDate = colOf(hr, (s) => s.includes('ngày đưa vào'), 3);
  const cExpiry = colOf(hr, (s) => s.includes('hạn sử dụng'), -1);
  const cOrigin = colOf(hr, (s) => s.includes('nước sx'), -1);
  const cRoom = colOf(hr, (s) => s.includes('vt đặt') || s.includes('phòng, hành lang'), -1);
  const cLoc = colOf(hr, (s) => s === 'vị trí đặt', -1);
  let section = '';
  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r]; if (!row) continue;
    const a = row[0];
    if (a === null || a === undefined || text(a) === '') continue;
    if (isStt(a)) {
      if (isNum(row[0]) && isNum(row[cName]) && isNum(row[cCode])) continue; // dòng đánh số cột (1)(2)(3)
      const code = text(row[cCode]);
      if (!code) continue;
      out.push({
        category: 'BINH_CHUA_CHAY', ...base,
        stt_excel: Number(a) || null,
        device_name: text(row[cName]), device_code: code,
        commissioned_date: toDateStr(row[cDate]),
        expiry_date: cExpiry >= 0 ? toDateStr(row[cExpiry]) : '',
        origin_country: text(row[cOrigin]),
        room_corridor: text(row[cRoom]), location_detail: text(row[cLoc]),
        elevation_section: section,
      });
    } else if (isSection(a)) section = text(a);
  }
}

function parseHch(rows: Cell[][], base: { sub_zone: string; duty_position: string }, out: ImportRow[], warnings: string[]) {
  const h = findHeader(rows, ['stt']);
  if (h < 0) { warnings.push('HCH: không thấy dòng tiêu đề Stt'); return; }
  const hr = rows[h];
  const cName = colOf(hr, (s) => s.includes('loại tủ'), 1);
  const cCode = colOf(hr, (s) => s === 'mã hiệu', 2);
  const cDate = colOf(hr, (s) => s.includes('ngày đưa vào'), 3);
  const cRoom = colOf(hr, (s) => s.includes('phòng, hành lang'), 4);
  const cLoc = colOf(hr, (s) => s.includes('vị trí đặt tủ'), 5);
  const cComp = colOf(hr, (s) => s.includes('thiết bị') && s.includes('trong tủ'), 6);
  let section = '';
  let cur: ImportRow | null = null;
  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r]; if (!row) continue;
    const a = row[0];
    if (a !== null && a !== undefined && text(a) !== '') {
      if (isStt(a)) {
        const code = text(row[cCode]);
        if (!code) continue;
        cur = {
          category: 'HOP_CUU_HOA', ...base,
          stt_excel: Number(a) || null,
          device_name: text(row[cName]), device_code: code,
          commissioned_date: toDateStr(row[cDate]),
          room_corridor: text(row[cRoom]), location_detail: text(row[cLoc]),
          elevation_section: section, cabinet_components: [],
        };
        out.push(cur);
        const comp = text(row[cComp]);
        if (comp) cur.cabinet_components!.push({ name: comp, quantity: 1, note: '' });
        continue;
      }
      if (isSection(a)) { section = text(a); continue; }
    }
    if (cur) {
      const comp = text(row[cComp]);
      if (comp && !cur.cabinet_components!.some((x) => x.name === comp)) cur.cabinet_components!.push({ name: comp, quantity: 1, note: '' });
    }
  }
}

function parseExit(rows: Cell[][], base: { sub_zone: string; duty_position: string }, out: ImportRow[], warnings: string[]) {
  const h = findHeader(rows, ['stt']);
  if (h < 0) { warnings.push('EXIT: không thấy dòng tiêu đề Stt'); return; }
  const hr = rows[h];
  const cName = colOf(hr, (s) => s.includes('loại đèn'), 1);
  const cCode = colOf(hr, (s) => s === 'mã hiệu', 2);
  const cDate = colOf(hr, (s) => s.includes('ngày đưa vào'), 3);
  const cRoom = colOf(hr, (s) => s.includes('phòng, hành lang'), 4);
  const cLoc = colOf(hr, (s) => s.includes('vị trí đèn'), 5);
  let section = '';
  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r]; if (!row) continue;
    const a = row[0];
    if (a === null || a === undefined || text(a) === '') continue;
    if (isStt(a)) {
      const code = text(row[cCode]);
      if (!code) continue;
      out.push({
        category: 'DEN_EXIT', ...base,
        stt_excel: Number(a) || null,
        device_name: text(row[cName]), device_code: code,
        commissioned_date: toDateStr(row[cDate]),
        room_corridor: text(row[cRoom]), location_detail: text(row[cLoc]),
        elevation_section: section,
      });
    } else if (isSection(a)) section = text(a);
  }
}

function parseCssc(rows: Cell[][], base: { sub_zone: string; duty_position: string }, out: ImportRow[], warnings: string[]) {
  const h = findHeader(rows, ['stt']);
  if (h < 0) { warnings.push('CSSC: không thấy dòng tiêu đề Stt'); return; }
  const hr = rows[h];
  const cCode = colOf(hr, (s) => s.includes('mã hiệu tủ nguồn'), 1);
  const cDate = colOf(hr, (s) => s.includes('ngày đưa vào'), 2);
  const cRoom = colOf(hr, (s) => s.includes('phòng, hành lang'), 3);
  const cEquip = colOf(hr, (s) => s.includes('thiết bị') && s.includes('trong tủ'), 4);
  const cMonth = colOf(hr, (s) => s.includes('kết quả kiểm tra'), 6);
  let section = '';
  let cur: ImportRow | null = null;
  const notes: string[] = [];
  const startIdx = out.length;
  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r]; if (!row) continue;
    const a = row[0];
    const aTxt = text(a);
    const anyNote = row.map((v) => text(v)).find((s) => s.startsWith('*'));
    if (anyNote) { notes.push(anyNote.replace(/^\*+\s*/, '')); continue; }
    if (aTxt !== '') {
      if (isStt(a)) {
        const raw = String(row[cCode] ?? '').replace(/\r/g, '').trim();
        const nl = raw.indexOf('\n');
        let code = nl >= 0 ? raw.slice(0, nl) : raw;
        let note = nl >= 0 ? raw.slice(nl + 1) : '';
        code = code.replace(/\*+\s*$/, '').trim();
        note = note.replace(/^\(?\s*(Lưu ý|lưu ý)\s*:?\s*/i, '').replace(/\)\s*$/, '').trim();
        if (!code) continue;
        const equip = text(row[cEquip]);
        const monthCell = row[cMonth];
        let coord = monthCell !== null && !isNum(monthCell) ? text(monthCell) : '';
        if (note) coord = coord ? `${coord}; ${note}` : note;
        cur = {
          category: 'CHIEU_SANG_SU_CO', ...base,
          stt_excel: Number(a) || null,
          device_name: equip && !/tổng số bóng/i.test(equip) ? equip : 'Hệ thống chiếu sáng sự cố',
          device_code: code,
          commissioned_date: toDateStr(row[cDate]),
          room_corridor: text(row[cRoom]), location_detail: '',
          elevation_section: section,
          total_bulbs: /tổng số bóng/i.test(equip) ? firstNum(row, cMonth, cMonth + 11) : null,
          coordination_note: coord,
        };
        out.push(cur);
        continue;
      }
      if (isSection(a)) { section = text(a); continue; }
    }
    const rowText = row.map((v) => norm(v)).join(' ');
    if (cur && /tổng số bóng/.test(rowText)) {
      const n = firstNum(row, cMonth, cMonth + 11);
      if (n !== null) cur.total_bulbs = n;
    }
  }
  for (const note of notes) {
    const mine = out.slice(startIdx);
    const hit = mine.find((d) => note.includes(d.device_code));
    if (hit) hit.coordination_note = hit.coordination_note ? `${hit.coordination_note}; ${note}` : note;
    else if (mine.length === 1) mine[0].coordination_note = mine[0].coordination_note ? `${mine[0].coordination_note}; ${note}` : note;
  }
}

function parsePersonal(rows: Cell[][], base: { sub_zone: string; duty_position: string }, out: ImportRow[], warnings: string[]) {
  const h = findHeader(rows, ['tt']);
  if (h < 0) { warnings.push('Trang thiết bị cá nhân: không thấy dòng tiêu đề TT'); return; }
  const hr = rows[h];
  const cName = colOf(hr, (s) => s.includes('loại phương tiện'), 1);
  const cCode = colOf(hr, (s) => s === 'mã hiệu', 2);
  const cDate = colOf(hr, (s) => s.includes('ngày đưa vào'), 3);
  const cRoom = colOf(hr, (s) => s.includes('vt đặt') || s.includes('phòng, hành lang'), 4);
  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r]; if (!row) continue;
    if (!isStt(row[0])) continue;
    const rawName = text(row[cName]);
    const code = text(row[cCode]);
    if (!code) continue;
    let quantity = 1;
    const rm = code.match(/(\d+)\s*[÷–-]\s*(\d+)\s*$/);
    if (rm) { const from = parseInt(rm[1], 10), to = parseInt(rm[2], 10); if (to >= from) quantity = to - from + 1; }
    const nm = rawName.match(/^(\d+)\s+(.+)$/);
    let name = rawName;
    if (nm) { if (!rm) quantity = parseInt(nm[1], 10) || 1; name = nm[2].trim(); name = name.charAt(0).toUpperCase() + name.slice(1); }
    out.push({
      category: 'TRANG_THIET_BI_CA_NHAN', ...base,
      stt_excel: Number(row[0]) || null,
      device_name: name, device_code: code,
      commissioned_date: toDateStr(row[cDate]),
      room_corridor: text(row[cRoom]), location_detail: '',
      quantity,
    });
  }
}

/** Giá trị đặc biệt của ô chọn khu vực: tự nhận diện khu vực theo tiêu đề file Excel. */
export const ALL_SUB_ZONES = '__ALL__';

export interface SubZoneOption {
  code: string;
  name: string;
  duty: string;
}

function normToken(s: string): string {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Nhận diện khu vực (sub_zone) từ tiêu đề trong file Excel, VD "BÌNH CỨU HỎA PHẠM VI TGM 1", "PHẠM VI TRỰC TGM 1", "PHẠM VI ĐKTT". */
export function detectSubZoneFromWorkbook(wb: XLSX.WorkBook, subs: SubZoneOption[]): SubZoneOption | null {
  const titles: string[] = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false }) as Cell[][];
    // Chỉ xét các dòng tiêu đề đầu trang, bỏ ghi chú dài (VD "Lưu ý: phối hợp với TGM2 … trong phạm vi quản lý")
    for (let r = 0; r < Math.min(rows.length, 8); r++) {
      for (const c of rows[r] || []) {
        if (typeof c !== 'string') continue;
        const nk = normToken(c);
        if (!nk.includes('pham vi') || nk.length > 90 || nk.includes('luu y') || nk.includes('quan ly')) continue;
        titles.push(nk.replace(/\s+/g, ''));
      }
    }
  }
  if (!titles.length) return null;
  // Đếm số tiêu đề khớp cho từng khu vực, chọn khu vực khớp nhiều nhất
  let best: SubZoneOption | null = null;
  let bestCount = 0;
  for (const s of subs) {
    const cands = [s.code, s.name].map((x) => normToken(x).replace(/\s+/g, '')).filter((x) => x.length >= 2);
    const count = titles.filter((t) => cands.some((c) => t.includes(c))).length;
    if (count > bestCount) { bestCount = count; best = s; }
  }
  return best;
}

/** Đọc file Excel theo mẫu 5 sổ (BCH (OK), HCH, EXIT, CSSC, Trang thiet bi Ca nhan).
 *  subZone = ALL_SUB_ZONES (hoặc rỗng) → tự nhận diện khu vực theo tiêu đề file. */
export function parseWorkbookToRows(data: ArrayBuffer, subZone: string, dutyPosition: string, subs?: SubZoneOption[]): { rows: ImportRow[]; warnings: string[]; sub_zone?: string } {
  const wb = XLSX.read(data, { type: 'array' });
  const rows: ImportRow[] = [];
  const warnings: string[] = [];
  let zone = subZone;
  let duty = dutyPosition;
  if (!zone || zone === ALL_SUB_ZONES) {
    const det = subs && subs.length ? detectSubZoneFromWorkbook(wb, subs) : null;
    if (!det) throw new Error('Không nhận diện được khu vực trong file Excel (không thấy dòng tiêu đề "PHẠM VI …"). Hãy chọn khu vực cụ thể ở ô "Khu vực".');
    zone = det.code;
    duty = det.duty || det.code;
  }
  const base = { sub_zone: zone, duty_position: duty };
  for (const name of wb.SheetNames) {
    const n = name.trim();
    if (/^(bìa|bia|trang đầu|trang dau|nhật ký|nhat ky)/i.test(n)) continue;
    if (/^bch/i.test(n)) { const r = sheetRows(wb, name); if (r) parseBch(r, base, rows, warnings); continue; }
    if (/^hch/i.test(n)) { const r = sheetRows(wb, name); if (r) parseHch(r, base, rows, warnings); continue; }
    if (/^exit/i.test(n)) { const r = sheetRows(wb, name); if (r) parseExit(r, base, rows, warnings); continue; }
    if (/^cssc/i.test(n)) { const r = sheetRows(wb, name); if (r) parseCssc(r, base, rows, warnings); continue; }
    if (/trang.*(cá nhân|ca nhan)/i.test(n)) { const r = sheetRows(wb, name); if (r) parsePersonal(r, base, rows, warnings); continue; }
    warnings.push(`Bỏ qua sheet không thuộc danh mục: ${name}`);
  }
  return { rows, warnings, sub_zone: zone };
}

/** Chuyển dữ liệu seed Sơn La (JSON) thành rows cho importDevices (giữ nguyên qr_code_id). */
export function seedDevicesToImportRows(devices: SeedDevice[]): ImportRow[] {
  return devices.map((d) => ({
    category: d.category,
    sub_zone: d.sub_zone,
    duty_position: d.duty_position,
    device_code: d.device_code,
    device_name: d.device_name,
    elevation_section: d.elevation_section,
    room_corridor: d.room_corridor,
    location_detail: d.location_detail,
    origin_country: d.origin_country,
    commissioned_date: d.commissioned_date || '',
    expiry_date: d.expiry_date || '',
    last_recharge_date: d.last_recharge_date || '',
    inspection_stamp_no: d.inspection_stamp_no,
    specifications: d.specifications,
    cabinet_components: d.cabinet_components,
    total_bulbs: d.total_bulbs,
    coordination_note: d.coordination_note,
    quantity: d.quantity,
    qr_code_id: d.qr_code_id,
    stt_excel: d.stt_excel,
  }));
}
