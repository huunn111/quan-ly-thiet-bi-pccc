#!/usr/bin/env node
// Giai đoạn 1: đọc 5 sổ Excel mẫu Sơn La -> app/src/data/sonla_seed_data.json
// Chạy: npm run seed   (hoặc node scripts/generate-seed.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import XLSX from 'xlsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SEED_DIR = path.join(ROOT, 'seed_data');
const OUT_FILE = path.join(ROOT, 'app', 'src', 'data', 'sonla_seed_data.json');

// 5 sổ gốc -> vị trí trực / khu vực con
const BOOKS = [
  { file: '01. DKTT- PCCC.xlsx', duty_position: 'DKTT', sub_zone: 'DKTT' },
  { file: '02. TGM1 - PCCC.xlsx', duty_position: 'GM', sub_zone: 'GM1' },
  { file: '03. TGM2 - PCCC.xlsx', duty_position: 'GM', sub_zone: 'GM2' },
  { file: '04. TGM3 - PCCC.xlsx', duty_position: 'GM', sub_zone: 'GM3' },
  { file: '05. TPP- PCCC.xlsx', duty_position: 'TPP', sub_zone: 'TPP' },
];

// Bảng đối chiếu §3.9 đặc tả v5.0 (đã hiệu chỉnh: loại dòng đánh số cột (1)(2)(3) của BCH)
const EXPECTED = {
  DKTT: { BINH_CHUA_CHAY: 30, HOP_CUU_HOA: 1, DEN_EXIT: 21, CHIEU_SANG_SU_CO: 2, TRANG_THIET_BI_CA_NHAN: 0 },
  GM1: { BINH_CHUA_CHAY: 32, HOP_CUU_HOA: 11, DEN_EXIT: 12, CHIEU_SANG_SU_CO: 1, TRANG_THIET_BI_CA_NHAN: 13 },
  GM2: { BINH_CHUA_CHAY: 18, HOP_CUU_HOA: 11, DEN_EXIT: 6, CHIEU_SANG_SU_CO: 3, TRANG_THIET_BI_CA_NHAN: 0 },
  GM3: { BINH_CHUA_CHAY: 18, HOP_CUU_HOA: 9, DEN_EXIT: 7, CHIEU_SANG_SU_CO: 0, TRANG_THIET_BI_CA_NHAN: 0 },
  TPP: { BINH_CHUA_CHAY: 206, HOP_CUU_HOA: 14, DEN_EXIT: 81, CHIEU_SANG_SU_CO: 8, TRANG_THIET_BI_CA_NHAN: 0 },
};

const ABBR = {
  BINH_CHUA_CHAY: 'BCH',
  HOP_CUU_HOA: 'HCH',
  DEN_EXIT: 'EXIT',
  CHIEU_SANG_SU_CO: 'CSSC',
  TRANG_THIET_BI_CA_NHAN: 'TTB',
};

const DUTY_POSITIONS = [
  { code: 'DKTT', name: 'Điều khiển trung tâm', sub_zones: [{ code: 'DKTT', name: 'ĐKTT' }] },
  { code: 'GM', name: 'Gian máy', sub_zones: [{ code: 'GM1', name: 'TGM 1' }, { code: 'GM2', name: 'TGM 2' }, { code: 'GM3', name: 'TGM 3' }] },
  { code: 'TPP', name: 'TPP', sub_zones: [{ code: 'TPP', name: 'TPP' }] },
];

const SKIP_SHEETS = /^(bìa|bia|trang đầu|trang dau|nhật ký|nhat ky)/i;

function text(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n+/g, ' ').trim();
}
function norm(v) {
  return text(v).toLowerCase().normalize('NFC');
}
function pad2(n) { return String(n).padStart(2, '0'); }

// Chuẩn hoá ngày: Date | số serial Excel | dd/mm/yyyy | yyyy-mm-dd -> YYYY-MM-DD | null
function toDateStr(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date && !isNaN(v)) {
    return `${v.getFullYear()}-${pad2(v.getMonth() + 1)}-${pad2(v.getDate())}`;
  }
  if (typeof v === 'number' && isFinite(v)) {
    const d = XLSX.SSF.parse_date_code(v);
    if (d && d.y) return `${d.y}-${pad2(d.m)}-${pad2(d.d)}`;
    return null;
  }
  const s = text(v);
  if (!s) return null;
  let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/); // dd/mm/yyyy
  if (m) return `${m[3]}-${pad2(+m[2])}-${pad2(+m[1])}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); // yyyy-mm-dd
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

function isNum(v) { return typeof v === 'number' && isFinite(v); }
function toNumber(v) {
  if (isNum(v)) return v;
  const s = text(v).replace(/[^\d.,-]/g, '').replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return isFinite(n) ? n : null;
}
function isStt(v) {
  if (isNum(v)) return true;
  return /^\d+$/.test(text(v));
}
function isSection(v) { return /^[IVXLC]+\s*[.)]/i.test(text(v)); }

function findHeaderRow(rows, names) {
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const a = norm(rows[i]?.[0]);
    if (names.includes(a)) return i;
  }
  return -1;
}

// Tìm chỉ số cột theo điều kiện trên tiêu đề (dòng header)
function colOf(headerRow, pred, fallback = -1) {
  for (let c = 0; c < headerRow.length; c++) {
    if (pred(norm(headerRow[c]))) return c;
  }
  return fallback;
}

function cell(row, idx) { return idx >= 0 && row ? row[idx] : null; }

// Tách ghi chú trong ngoặc ở mã hiệu tủ CSSC: "20SLA00GH118*\n(Lưu ý: ...)"
function splitCodeNote(raw) {
  const s = String(raw ?? '').replace(/\r/g, '').trim();
  const nl = s.indexOf('\n');
  let code = nl >= 0 ? s.slice(0, nl) : s;
  let note = nl >= 0 ? s.slice(nl + 1) : '';
  code = code.replace(/\*+\s*$/, '').trim();
  note = note.replace(/^\(?\s*(Lưu ý|lưu ý)\s*:?\s*/i, '').replace(/\)\s*$/, '').trim();
  return { code, note };
}

function parseBch(rows, book, push) {
  const h = findHeaderRow(rows, ['tt']);
  if (h < 0) throw new Error('BCH: không tìm thấy dòng tiêu đề TT');
  const hr = rows[h];
  const cStt = 0;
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
    const a = row[cStt];
    if (a === null || a === undefined || text(a) === '') continue;
    if (isStt(a)) {
      // Dòng đánh số cột ngay dưới tiêu đề: A=1, B=2, C=3 (cả 3 cột đều là số) -> bỏ qua
      if (isNum(row[cStt]) && isNum(row[cName]) && isNum(row[cCode])) continue;
      const code = text(cell(row, cCode));
      if (!code) continue;
      push({
        category: 'BINH_CHUA_CHAY',
        stt_excel: toNumber(a),
        device_name: text(cell(row, cName)),
        device_code: code,
        commissioned_date: toDateStr(cell(row, cDate)),
        expiry_date: cExpiry >= 0 ? toDateStr(cell(row, cExpiry)) : null,
        origin_country: text(cell(row, cOrigin)),
        room_corridor: text(cell(row, cRoom)),
        location_detail: text(cell(row, cLoc)),
        elevation_section: section,
      });
    } else if (isSection(a)) {
      section = text(a);
    }
  }
}

function parseHch(rows, book, push) {
  const h = findHeaderRow(rows, ['stt']);
  if (h < 0) throw new Error('HCH: không tìm thấy dòng tiêu đề Stt');
  const hr = rows[h];
  const cName = colOf(hr, (s) => s.includes('loại tủ'), 1);
  const cCode = colOf(hr, (s) => s === 'mã hiệu', 2);
  const cDate = colOf(hr, (s) => s.includes('ngày đưa vào'), 3);
  const cRoom = colOf(hr, (s) => s.includes('phòng, hành lang'), 4);
  const cLoc = colOf(hr, (s) => s.includes('vị trí đặt tủ'), 5);
  const cComp = colOf(hr, (s) => s.includes('thiết bị') && s.includes('trong tủ'), 6);

  let section = '';
  let cur = null;
  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r]; if (!row) continue;
    const a = row[0];
    if (a !== null && a !== undefined && text(a) !== '') {
      if (isStt(a)) {
        const code = text(cell(row, cCode));
        if (!code) continue;
        cur = {
          category: 'HOP_CUU_HOA',
          stt_excel: toNumber(a),
          device_name: text(cell(row, cName)),
          device_code: code,
          commissioned_date: toDateStr(cell(row, cDate)),
          room_corridor: text(cell(row, cRoom)),
          location_detail: text(cell(row, cLoc)),
          elevation_section: section,
          cabinet_components: [],
        };
        push(cur);
        const comp = text(cell(row, cComp));
        if (comp) cur.cabinet_components.push({ name: comp, quantity: 1, note: '' });
        continue;
      }
      if (isSection(a)) { section = text(a); continue; }
    }
    // Dòng tiếp theo của cùng tủ: chỉ có cột "Thiết bị trong tủ"
    if (cur) {
      const comp = text(cell(row, cComp));
      if (comp && !cur.cabinet_components.some((x) => x.name === comp)) {
        cur.cabinet_components.push({ name: comp, quantity: 1, note: '' });
      }
    }
  }
}

function parseExit(rows, book, push) {
  const h = findHeaderRow(rows, ['stt']);
  if (h < 0) throw new Error('EXIT: không tìm thấy dòng tiêu đề Stt');
  const hr = rows[h];
  const cName = colOf(hr, (s) => s.includes('loại đèn'), 1);
  // Một số sổ không ghi tiêu đề cột "Mã hiệu" (ô gộp) nhưng dữ liệu vẫn ở cột C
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
      const code = text(cell(row, cCode));
      if (!code) continue;
      push({
        category: 'DEN_EXIT',
        stt_excel: toNumber(a),
        device_name: text(cell(row, cName)),
        device_code: code,
        commissioned_date: toDateStr(cell(row, cDate)),
        room_corridor: text(cell(row, cRoom)),
        location_detail: text(cell(row, cLoc)),
        elevation_section: section,
      });
    } else if (isSection(a)) {
      section = text(a);
    }
  }
}

function firstNumericIn(row, from, to) {
  for (let c = from; c <= to; c++) {
    if (isNum(row[c])) return row[c];
  }
  return null;
}

function parseCssc(rows, book, push) {
  if (!rows) return; // TGM3 không có sheet CSSC
  const h = findHeaderRow(rows, ['stt']);
  if (h < 0) throw new Error('CSSC: không tìm thấy dòng tiêu đề Stt');
  const hr = rows[h];
  const cCode = colOf(hr, (s) => s.includes('mã hiệu tủ nguồn'), 1);
  const cDate = colOf(hr, (s) => s.includes('ngày đưa vào'), 2);
  const cRoom = colOf(hr, (s) => s.includes('phòng, hành lang'), 3);
  const cEquip = colOf(hr, (s) => s.includes('thiết bị') && s.includes('trong tủ'), 4);
  const cMonth = colOf(hr, (s) => s.includes('kết quả kiểm tra'), 6);

  const devices = [];
  const notes = []; // ghi chú chung cuối sheet
  let section = '';
  let cur = null;
  let pendingTotal = false;

  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r]; if (!row) continue;
    const a = row[0];
    const aTxt = text(a);
    // Ghi chú cuối bảng ("* Lưu ý: ...", "* Chú ý: ...")
    const anyNote = row.map((v) => text(v)).find((s) => s.startsWith('*'));
    if (anyNote) { notes.push(anyNote.replace(/^\*+\s*/, '')); continue; }

    if (aTxt !== '') {
      if (isStt(a)) {
        const { code, note } = splitCodeNote(cell(row, cCode));
        if (!code) continue;
        const equip = text(cell(row, cEquip));
        const monthCell = cell(row, cMonth);
        let coord = '';
        if (monthCell !== null && !isNum(monthCell) && text(monthCell)) coord = text(monthCell);
        if (note) coord = coord ? `${coord}; ${note}` : note;
        cur = {
          category: 'CHIEU_SANG_SU_CO',
          stt_excel: toNumber(a),
          device_name: equip && !/tổng số bóng/i.test(equip) ? equip : 'Hệ thống chiếu sáng sự cố',
          device_code: code,
          commissioned_date: toDateStr(cell(row, cDate)),
          room_corridor: text(cell(row, cRoom)),
          location_detail: '',
          elevation_section: section,
          total_bulbs: null,
          coordination_note: coord,
        };
        devices.push(cur);
        // Một số tủ ghi luôn "Tổng số bóng" trên dòng tiêu đề tủ
        if (/tổng số bóng/i.test(equip)) {
          cur.total_bulbs = firstNumericIn(row, cMonth, cMonth + 11);
          pendingTotal = false;
        } else {
          pendingTotal = true;
        }
        continue;
      }
      if (isSection(a)) { section = text(a); continue; }
    }

    // Các dòng "Tổng số bóng" / "Số bóng đạt" / "Số bóng không đạt" / "Không đạt"
    const rowText = row.map((v) => norm(v)).join(' ');
    if (cur && /tổng số bóng/.test(rowText)) {
      const n = firstNumericIn(row, cMonth, cMonth + 11);
      if (n !== null) cur.total_bulbs = n;
      pendingTotal = false;
    }
  }
  // Gắn ghi chú chung cuối sheet vào tủ được nhắc tên
  for (const note of notes) {
    const hit = devices.find((d) => note.includes(d.device_code));
    if (hit) {
      hit.coordination_note = hit.coordination_note ? `${hit.coordination_note}; ${note}` : note;
    } else if (devices.length === 1) {
      devices[0].coordination_note = devices[0].coordination_note ? `${devices[0].coordination_note}; ${note}` : note;
    } else {
      console.warn(`  ! CSSC ${book.sub_zone}: ghi chú không khớp tủ nào: ${note.slice(0, 80)}`);
    }
  }
  for (const d of devices) push(d);
}

function parsePersonal(rows, book, push) {
  const h = findHeaderRow(rows, ['tt']);
  if (h < 0) throw new Error('Trang thiet bi Ca nhan: không tìm thấy dòng tiêu đề TT');
  const hr = rows[h];
  const cName = colOf(hr, (s) => s.includes('loại phương tiện'), 1);
  const cCode = colOf(hr, (s) => s === 'mã hiệu', 2);
  const cDate = colOf(hr, (s) => s.includes('ngày đưa vào'), 3);
  const cRoom = colOf(hr, (s) => s.includes('vt đặt') || s.includes('phòng, hành lang'), 4);

  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r]; if (!row) continue;
    const a = row[0];
    if (!isStt(a)) continue;
    const rawName = text(cell(row, cName));
    const code = text(cell(row, cCode));
    if (!code) continue;

    // Số lượng: ưu tiên dải mã "VH.CC.118.001÷010" -> 10; nếu không có thì tiền tố số trong tên ("10 chăn chiên...")
    let quantity = 1;
    const rangeMatch = code.match(/(\d+)\s*[÷–-]\s*(\d+)\s*$/);
    if (rangeMatch) {
      const from = parseInt(rangeMatch[1], 10);
      const to = parseInt(rangeMatch[2], 10);
      if (to >= from) quantity = to - from + 1;
    }
    const nameMatch = rawName.match(/^(\d+)\s+(.+)$/);
    let name = rawName;
    if (nameMatch) {
      const q = parseInt(nameMatch[1], 10);
      if (!rangeMatch && q > 0) quantity = q;
      name = nameMatch[2].trim();
      name = name.charAt(0).toUpperCase() + name.slice(1);
    }
    push({
      category: 'TRANG_THIET_BI_CA_NHAN',
      stt_excel: toNumber(a),
      device_name: name,
      device_code: code,
      commissioned_date: toDateStr(cell(row, cDate)),
      room_corridor: text(cell(row, cRoom)),
      location_detail: '',
      elevation_section: '',
      quantity,
    });
  }
}

function main() {
  if (!fs.existsSync(SEED_DIR)) throw new Error('Không tìm thấy thư mục seed_data');
  const files = fs.readdirSync(SEED_DIR).filter((f) => f.toLowerCase().endsWith('.xlsx') && !f.startsWith('~$'));
  const devices = [];
  const warnings = [];

  for (const book of BOOKS) {
    if (!files.includes(book.file)) throw new Error(`Thiếu file: ${book.file}`);
    const wb = XLSX.readFile(path.join(SEED_DIR, book.file), { cellDates: false });
    const sheetRows = (name) => {
      const ws = wb.Sheets[name];
      if (!ws) return null;
      return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
    };
    // Bỏ qua sheet không thuộc danh mục (Bìa, trang đầu, nhật ký...)
    const usable = wb.SheetNames.filter((n) => !SKIP_SHEETS.test(n.trim()));
    console.log(`\n[${book.sub_zone}] ${book.file} — sheet dùng: ${usable.join(', ')}`);

    const before = devices.length;
    const perCat = {};
    const push = (d) => {
      d._book = book;
      d.sub_zone = book.sub_zone;
      d.duty_position = book.duty_position;
      d._order = devices.length;
      devices.push(d);
      perCat[d.category] = (perCat[d.category] || 0) + 1;
    };

    const bch = sheetRows('BCH (OK)');
    if (bch) parseBch(bch, book, push);
    const hch = sheetRows('HCH');
    if (hch) parseHch(hch, book, push);
    const exit = sheetRows('EXIT');
    if (exit) parseExit(exit, book, push);
    const cssc = sheetRows('CSSC');
    if (cssc) parseCssc(cssc, book, push);
    else warnings.push(`${book.sub_zone}: không có sheet CSSC -> 0 tủ`);
    const ttb = sheetRows('Trang thiet bi Ca nhan');
    if (ttb) parsePersonal(ttb, book, push);

    // Sinh qr_code_id cố định theo vị trí: [sub_zone]-[viết tắt nhóm]-[3 số]
    const counters = {};
    for (let i = before; i < devices.length; i++) {
      const d = devices[i];
      const abbr = ABBR[d.category];
      const key = `${d.sub_zone}|${abbr}`;
      counters[key] = (counters[key] || 0) + 1;
      d.qr_code_id = `${d.sub_zone}-${abbr}-${String(counters[key]).padStart(3, '0')}`;
    }
    console.log(`  -> ${devices.length - before} thiết bị:`, Object.entries(perCat).map(([k, v]) => `${k}=${v}`).join(', '));
  }

  // Đối chiếu §3.9
  const actual = {};
  for (const d of devices) {
    const z = d.sub_zone || d._book.sub_zone;
    actual[z] ||= { BINH_CHUA_CHAY: 0, HOP_CUU_HOA: 0, DEN_EXIT: 0, CHIEU_SANG_SU_CO: 0, TRANG_THIET_BI_CA_NHAN: 0 };
    actual[z][d.category] += 1;
  }
  let ok = true;
  console.log('\n=== ĐỐI CHIẾU SỐ LƯỢNG (mục 3.9) ===');
  for (const [zone, exp] of Object.entries(EXPECTED)) {
    for (const [cat, n] of Object.entries(exp)) {
      const got = actual[zone]?.[cat] ?? 0;
      const match = got === n;
      if (!match) ok = false;
      console.log(`${match ? 'OK  ' : 'LỆCH'} ${zone.padEnd(5)} ${cat.padEnd(24)} mong đợi=${String(n).padStart(3)} thực tế=${String(got).padStart(3)}`);
    }
  }
  const total = devices.length;
  console.log(`TỔNG thiết bị: ${total}`);
  if (!ok) {
    console.error('\n❌ Số lượng không khớp bảng đối chiếu §3.9');
    process.exit(1);
  }

  // Làm sạch trường nội bộ, chuẩn hoá mặc định
  const clean = devices.map((d) => ({
    qr_code_id: d.qr_code_id,
    stt_excel: d.stt_excel ?? null,
    duty_position: d._book.duty_position,
    sub_zone: d.sub_zone || d._book.sub_zone,
    category: d.category,
    elevation_section: d.elevation_section || '',
    room_corridor: d.room_corridor || '',
    location_detail: d.location_detail || '',
    device_code: d.device_code || '',
    device_name: d.device_name || '',
    specifications: d.specifications || '',
    origin_country: d.origin_country || '',
    commissioned_date: d.commissioned_date || null,
    inspection_stamp_no: d.inspection_stamp_no || '',
    cabinet_components: d.cabinet_components && d.cabinet_components.length ? d.cabinet_components : null,
    total_bulbs: d.total_bulbs ?? null,
    coordination_note: d.coordination_note || '',
    quantity: d.quantity ?? 1,
    last_recharge_date: d.last_recharge_date || null,
    expiry_date: d.expiry_date || null,
  }));
  // sub_zone phải khớp sổ
  clean.forEach((d, i) => { d.sub_zone = devices[i]._book.sub_zone; d.duty_position = devices[i]._book.duty_position; });

  const bySubZone = {};
  const byCategory = {};
  for (const d of clean) {
    bySubZone[d.sub_zone] = (bySubZone[d.sub_zone] || 0) + 1;
    byCategory[d.category] = (byCategory[d.category] || 0) + 1;
  }

  const out = {
    meta: {
      generated_at: new Date().toISOString(),
      source: 'seed_data/*.xlsx',
      schema_version: '5.0',
      total_devices: clean.length,
      counts_by_sub_zone: bySubZone,
      counts_by_category: byCategory,
      counts_by_sub_zone_category: actual,
      warnings,
    },
    duty_positions: DUTY_POSITIONS,
    devices: clean,
  };
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(out, null, 1), 'utf8');
  console.log(`\n✅ Đã ghi ${OUT_FILE} (${clean.length} thiết bị)`);
  if (warnings.length) console.log('Cảnh báo:', warnings);
}

main();
