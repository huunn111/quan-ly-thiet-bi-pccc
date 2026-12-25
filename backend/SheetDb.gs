/**
 * SheetDb.gs — Lớp truy cập Google Sheet PCCC_Database (8 tab).
 * Dòng 1 là tiêu đề cột; dữ liệu là object keyed theo tiêu đề.
 */
var SHEET_HEADERS = {
  Config: ['key', 'value'],
  Users: ['id', 'tenant_id', 'username', 'full_name', 'role', 'password_hash', 'password_salt', 'is_active', 'last_login_at', 'created_by', 'created_at', 'updated_at'],
  Devices: ['id', 'tenant_id', 'qr_code_id', 'stt_excel', 'duty_position', 'sub_zone', 'category', 'elevation_section', 'room_corridor', 'location_detail', 'device_code', 'device_name', 'specifications', 'origin_country', 'commissioned_date', 'inspection_stamp_no', 'cabinet_components', 'total_bulbs', 'coordination_note', 'quantity', 'last_recharge_date', 'expiry_date', 'decommissioned_reason', 'decommissioned_at', 'last_inspected_at', 'last_inspected_by', 'last_inspection_month', 'last_inspection_result', 'last_note', 'created_at', 'updated_at'],
  Inspections: ['id', 'tenant_id', 'device_id', 'qr_code_id', 'duty_position', 'sub_zone', 'category', 'inspection_month', 'captured_at_device', 'synced_at_server', 'inspector_id', 'inspector_name', 'result', 'checklist_details', 'measured_weight_kg', 'yellow_gauge_note', 'cssc_total_bulbs', 'cssc_passed_bulbs', 'cssc_failed_bulbs', 'note', 'evidence_images', 'paper_card_signed', 'voided', 'void_reason', 'voided_by', 'voided_at', 'need_refill'],
  Replacements: ['id', 'tenant_id', 'device_id', 'qr_code_id', 'replaced_at', 'confirmed_by_id', 'confirmed_by_name', 'action_type', 'old_specs_snapshot', 'new_specs_snapshot', 'reason', 'evidence_images', 'synced_at_server'],
  AuditLogs: ['id', 'tenant_id', 'created_at', 'entity_type', 'entity_id', 'action', 'actor_id', 'actor_name', 'actor_role', 'reason', 'changes_summary'],
  ImportLogs: ['id', 'created_at', 'actor_id', 'actor_name', 'file_name', 'total_rows', 'created_count', 'updated_count', 'skipped_count', 'error_count', 'error_summary', 'status'],
  Sessions: ['token', 'user_id', 'role', 'created_at', 'expires_at', 'device_info']
};

var SHEET_NAMES = ['Config', 'Users', 'Devices', 'Inspections', 'Replacements', 'AuditLogs', 'ImportLogs', 'Sessions'];

function spreadsheetId_() {
  var id = PropertiesService.getScriptProperties().getProperty('PCCC_SPREADSHEET_ID');
  if (!id) throw new ApiError('SERVER_ERROR', 'Chưa chạy setup() để khởi tạo cơ sở dữ liệu.');
  return id;
}

function ss_() {
  return SpreadsheetApp.openById(spreadsheetId_());
}

function getSheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) throw new ApiError('SERVER_ERROR', 'Thiếu tab dữ liệu: ' + name + '. Hãy chạy lại setup().');
  return sh;
}

function cellOut_(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}

/** Chuẩn hoá giá trị tháng (yyyy-MM): chấp nhận Date (Google Sheets tự đổi "2026-12" thành ngày 1/12), ISO hoặc chuỗi. */
function monthKey_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return '';
    return Utilities.formatDate(v, TZ, 'yyyy-MM');
  }
  var s = String(v).trim();
  var m = /^(\d{4})-(\d{2})/.exec(s);
  if (m && s.length <= 10) return m[1] + '-' + m[2];
  if (m) {
    var d = new Date(s);
    if (!isNaN(d.getTime())) return Utilities.formatDate(d, TZ, 'yyyy-MM');
    return m[1] + '-' + m[2];
  }
  return s;
}

function rowFromObject_(headers, obj) {
  var row = [];
  for (var i = 0; i < headers.length; i++) {
    var key = headers[i];
    row.push(cellOut_(obj[key]));
  }
  return row;
}

/** Đọc toàn bộ tab thành mảng object (kèm _row là số dòng thật trên Sheet, 1-based). */
function readTable_(name) {
  var sh = getSheet_(name);
  var values = sh.getDataRange().getValues();
  var headers = SHEET_HEADERS[name];
  var out = [];
  if (values.length < 2) return out;
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var empty = true;
    for (var c = 0; c < headers.length; c++) {
      if (row[c] !== '' && row[c] !== null && row[c] !== undefined) { empty = false; break; }
    }
    if (empty) continue;
    var obj = { _row: r + 1 };
    for (var k = 0; k < headers.length; k++) obj[headers[k]] = row[k];
    if (name === 'Inspections') {
      var capAt = parseDate_(obj.captured_at_device);
      obj.inspection_month = capAt ? vnPeriodOf_(capAt) : monthKey_(obj.inspection_month);
    }
    if (name === 'Devices') {
      var lastAt = parseDate_(obj.last_inspected_at);
      obj.last_inspection_month = lastAt ? vnPeriodOf_(lastAt) : monthKey_(obj.last_inspection_month);
    }
    out.push(obj);
  }
  return out;
}

/** Thêm 1 dòng mới vào cuối tab. */
function appendRow_(name, obj) {
  var sh = getSheet_(name);
  var headers = SHEET_HEADERS[name];
  sh.appendRow(rowFromObject_(headers, obj));
}

/** Thêm nhiều dòng một lần. */
function appendRows_(name, objects) {
  if (!objects || !objects.length) return;
  var sh = getSheet_(name);
  var headers = SHEET_HEADERS[name];
  var rows = [];
  for (var i = 0; i < objects.length; i++) rows.push(rowFromObject_(headers, objects[i]));
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, headers.length).setValues(rows);
}

/** Ghi đè 1 dòng (theo _row). */
function writeRow_(name, rowIndex, obj) {
  var sh = getSheet_(name);
  var headers = SHEET_HEADERS[name];
  sh.getRange(rowIndex, 1, 1, headers.length).setValues([rowFromObject_(headers, obj)]);
}

/** Ghi lại toàn bộ dữ liệu (giữ dòng tiêu đề), xoá phần dư. */
function rewriteTable_(name, objects) {
  var sh = getSheet_(name);
  var headers = SHEET_HEADERS[name];
  var lastRow = sh.getLastRow();
  var rows = [];
  for (var i = 0; i < objects.length; i++) rows.push(rowFromObject_(headers, objects[i]));
  if (rows.length) {
    sh.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }
  if (lastRow > rows.length + 1) {
    sh.getRange(rows.length + 2, 1, lastRow - rows.length - 1, headers.length).clearContent();
  }
}

/** Xoá trắng dữ liệu (giữ dòng tiêu đề). */
function clearTable_(name) {
  var sh = getSheet_(name);
  var lastRow = sh.getLastRow();
  if (lastRow > 1) sh.getRange(2, 1, lastRow - 1, SHEET_HEADERS[name].length).clearContent();
}

function parseJson_(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch (e) { return fallback; }
}

function toBool_(v) {
  return v === true || v === 'TRUE' || v === 'true' || v === 1 || v === '1';
}

function toNum_(v) {
  if (v === '' || v === null || v === undefined) return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}

function str_(v) {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

/** Ghi AuditLogs (không ném lỗi nếu thiếu dữ liệu phụ). */
function audit_(entityType, entityId, action, actor, reason, changes, tenantId) {
  try {
    var cfgTenant = tenantId || '';
    if (!cfgTenant) { try { cfgTenant = getConfigMap_().tenant_id || ''; } catch (e0) { cfgTenant = ''; } }
    appendRow_('AuditLogs', {
      id: newId_(),
      tenant_id: cfgTenant,
      created_at: nowIso_(),
      entity_type: entityType || '',
      entity_id: entityId || '',
      action: action || '',
      actor_id: actor ? (actor.id || '') : '',
      actor_name: actor ? (actor.full_name || actor.username || '') : '',
      actor_role: actor ? (actor.role || '') : '',
      reason: reason || '',
      changes_summary: changes ? JSON.stringify(changes) : ''
    });
  } catch (e) {
    Logger.log('audit_ error: ' + e);
  }
}
