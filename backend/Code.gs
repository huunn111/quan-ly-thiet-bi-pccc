/**
 * Code.gs — Điểm vào Web App: doGet / doPost, định tuyến action, setup(), onOpen(), sao lưu.
 */
var APP_VERSION = '5.0.0';
var SCHEMA_VERSION = '5.0';
var TZ = 'Asia/Ho_Chi_Minh';
var DEFAULT_SESSION_DAYS = 30;

function ApiError(code, message) {
  this.code = code || 'SERVER_ERROR';
  this.message = message || 'Lỗi hệ thống';
}
ApiError.prototype = Object.create(Error.prototype);
ApiError.prototype.constructor = ApiError;
ApiError.prototype.name = 'ApiError';

function fail_(code, message) { throw new ApiError(code, message); }

function newId_() { return Utilities.getUuid(); }

function pad2_(n) { return n < 10 ? '0' + n : String(n); }

/** ISO timestamp giờ Việt Nam: 2026-01-05T08:30:00+07:00 */
function nowIso_() {
  return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function toIso_(d) {
  return Utilities.formatDate(d, TZ, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function parseDate_(v) {
  if (!v) return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  var d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

/** Tháng lịch YYYY-MM theo giờ Việt Nam của một mốc thời gian bất kỳ. */
function vnMonthOf_(dateOrIso) {
  var d = parseDate_(dateOrIso);
  if (!d) return '';
  return Utilities.formatDate(d, TZ, 'yyyy-MM');
}

function todayVn_() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
}

function currentMonthVn_() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
}

function daysBetween_(fromYmd, toYmd) {
  var a = fromYmd.split('-'); var b = toYmd.split('-');
  var t1 = Date.UTC(Number(a[0]), Number(a[1]) - 1, Number(a[2]));
  var t2 = Date.UTC(Number(b[0]), Number(b[1]) - 1, Number(b[2]));
  return Math.round((t2 - t1) / 86400000);
}

function isYmd_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function errorOut_(err) {
  if (err && err.code && err.message) {
    return { ok: false, error: { code: err.code, message: err.message } };
  }
  var msg = err && err.message ? String(err.message) : String(err);
  Logger.log('SERVER_ERROR: ' + msg + (err && err.stack ? ('\n' + err.stack) : ''));
  return { ok: false, error: { code: 'SERVER_ERROR', message: 'Lỗi máy chủ: ' + msg } };
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) fail_('LOCKED', 'Hệ thống đang xử lý thao tác khác, vui lòng thử lại sau ít giây.');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/** Đăng ký quyền tối thiểu cho từng action (đã đăng nhập). */
var ACTION_ROLES = {
  logout: ['OPERATOR', 'CO_ADMIN', 'OWNER_ADMIN'],
  getMe: ['OPERATOR', 'CO_ADMIN', 'OWNER_ADMIN'],
  changeOwnPassword: ['OPERATOR', 'CO_ADMIN', 'OWNER_ADMIN'],
  getDashboard: ['OPERATOR', 'CO_ADMIN', 'OWNER_ADMIN'],
  listDevices: ['OPERATOR', 'CO_ADMIN', 'OWNER_ADMIN'],
  getDevice: ['OPERATOR', 'CO_ADMIN', 'OWNER_ADMIN'],
  getInspectionHistory: ['OPERATOR', 'CO_ADMIN', 'OWNER_ADMIN'],
  submitInspection: ['OPERATOR', 'CO_ADMIN', 'OWNER_ADMIN'],
  uploadEvidenceImage: ['OPERATOR', 'CO_ADMIN', 'OWNER_ADMIN'],
  replaceDevice: ['CO_ADMIN', 'OWNER_ADMIN'],
  upsertDevice: ['CO_ADMIN', 'OWNER_ADMIN'],
  decommissionDevice: ['CO_ADMIN', 'OWNER_ADMIN'],
  restoreDevice: ['CO_ADMIN', 'OWNER_ADMIN'],
  importDevices: ['CO_ADMIN', 'OWNER_ADMIN'],
  exportReport: ['CO_ADMIN', 'OWNER_ADMIN'],
  listAuditLogs: ['CO_ADMIN', 'OWNER_ADMIN'],
  voidInspection: ['OWNER_ADMIN'],
  listUsers: ['OWNER_ADMIN'],
  upsertUser: ['OWNER_ADMIN'],
  resetUserPassword: ['OWNER_ADMIN'],
  updateConfig: ['OWNER_ADMIN'],
  factoryResetDevices: ['OWNER_ADMIN'],
  backupNow: ['OWNER_ADMIN'],
  exportMigration: ['OWNER_ADMIN'],
  importMigration: ['OWNER_ADMIN'],
  finalizeMigration: ['OWNER_ADMIN'],
  setForward: ['OWNER_ADMIN']
};

var PUBLIC_ACTIONS = { ping: true, getPublicCard: true, activateOwner: true, login: true };

function handlers_() {
  return {
    ping: ping_,
    getPublicCard: getPublicCard_,
    activateOwner: activateOwner_,
    login: login_,
    logout: logout_,
    getMe: getMe_,
    changeOwnPassword: changeOwnPassword_,
    getDashboard: getDashboard_,
    listDevices: listDevices_,
    getDevice: getDevice_,
    getInspectionHistory: getInspectionHistory_,
    submitInspection: submitInspection_,
    uploadEvidenceImage: uploadEvidenceImage_,
    replaceDevice: replaceDevice_,
    upsertDevice: upsertDevice_,
    decommissionDevice: decommissionDevice_,
    restoreDevice: restoreDevice_,
    importDevices: importDevices_,
    exportReport: exportReport_,
    listAuditLogs: listAuditLogs_,
    voidInspection: voidInspection_,
    listUsers: listUsers_,
    upsertUser: upsertUser_,
    resetUserPassword: resetUserPassword_,
    updateConfig: updateConfig_,
    factoryResetDevices: factoryResetDevices_,
    backupNow: backupNow_,
    exportMigration: exportMigration_,
    importMigration: importMigration_,
    finalizeMigration: finalizeMigration_,
    setForward: setForward_
  };
}

/** Định tuyến chung: kiểm quyền ở server (không tin role từ app). */
function route_(action, token, payload) {
  action = str_(action);
  if (!action) fail_('VALIDATION', 'Thiếu tham số action.');
  // Máy chủ cũ đã chuyển nhà lưu trữ: chuyển tiếp mọi yêu cầu sang máy chủ mới (giữ tem QR cũ hoạt động).
  if (action !== 'setForward') {
    var forwardUrl = getForwardUrl_();
    if (forwardUrl) return forwardTo_(forwardUrl, action, token, payload);
  }
  var map = handlers_();
  var fn = map[action];
  if (!fn) fail_('VALIDATION', 'Action không hợp lệ: ' + action);
  payload = payload && typeof payload === 'object' ? payload : {};
  if (PUBLIC_ACTIONS[action]) return fn(payload, null);
  var ctx = requireAuth_(token);
  var roles = ACTION_ROLES[action] || ['OWNER_ADMIN'];
  if (roles.indexOf(ctx.user.role) < 0) fail_('FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.');
  return fn(payload, ctx);
}

function doPost(e) {
  try {
    var body = {};
    if (e && e.postData && e.postData.contents) {
      try { body = JSON.parse(e.postData.contents); }
      catch (pe) { fail_('VALIDATION', 'Nội dung JSON không hợp lệ.'); }
    }
    var data = route_(body.action, body.token, body.payload);
    return jsonOut_({ ok: true, data: data === undefined ? null : data });
  } catch (err) {
    return jsonOut_(errorOut_(err));
  }
}

function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    if (!p.action) {
      return jsonOut_({
        ok: true,
        data: {
          app: 'PCCC_System',
          app_version: APP_VERSION,
          schema_version: SCHEMA_VERSION,
          message: 'PCCC Apps Script Web App đang hoạt động. Gửi POST JSON {action, token, payload}.'
        }
      });
    }
    var payload = {};
    if (p.data) {
      try { payload = JSON.parse(p.data); } catch (de) { fail_('VALIDATION', 'Tham số data không phải JSON hợp lệ.'); }
    }
    var data = route_(p.action, p.token || '', payload);
    return jsonOut_({ ok: true, data: data === undefined ? null : data });
  } catch (err) {
    return jsonOut_(errorOut_(err));
  }
}

/* ============================================================
 * SETUP — chạy 1 lần (idempotent)
 * ============================================================ */
function setup(tenantArg) {
  var props = PropertiesService.getScriptProperties();
  var existingId = props.getProperty('PCCC_SPREADSHEET_ID');
  if (existingId) {
    try {
      SpreadsheetApp.openById(existingId);
      var cfg0 = getConfigMap_();
      Logger.log('=== PCCC_Database đã tồn tại — KHÔNG tạo lại, không ghi đè dữ liệu ===');
      Logger.log('TENANT_ID: ' + (cfg0.tenant_id || ''));
      Logger.log('SPREADSHEET_ID: ' + existingId);
      Logger.log('DRIVE_FOLDER_ID: ' + (cfg0.drive_folder_id || props.getProperty('PCCC_FOLDER_ID') || ''));
      Logger.log('Nếu chưa kích hoạt Owner, hãy xoá thư mục PCCC_System_* cũ và Script Properties (PCCC_SPREADSHEET_ID) rồi chạy lại setup() để nhận SETUP_CODE mới.');
      return { tenant_id: cfg0.tenant_id || '', spreadsheet_id: existingId, existed: true };
    } catch (eOpen) {
      // Spreadsheet cũ không còn -> tạo mới
    }
  }

  var tenantId = str_(tenantArg) || ('T-' + randomCode_(6));
  var root = DriveApp.createFolder('PCCC_System_' + tenantId);
  var fAnh = root.createFolder('Anh_Minh_Chung');
  var fBaoCao = root.createFolder('BaoCao');
  var fSaoLuu = root.createFolder('SaoLuu');

  var ss = SpreadsheetApp.create('PCCC_Database');
  DriveApp.getFileById(ss.getId()).moveTo(root);
  ss.setSpreadsheetTimeZone(TZ);

  // Tạo đủ 8 tab đúng thứ tự, dòng 1 là tiêu đề cột
  var first = ss.getSheets()[0];
  for (var i = 0; i < SHEET_NAMES.length; i++) {
    var name = SHEET_NAMES[i];
    var sh = i === 0 ? first : ss.insertSheet(name);
    sh.setName(name);
    var headers = SHEET_HEADERS[name];
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#0F172A').setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
  }
  // Xoá các sheet mặc định thừa (nếu có)
  var all = ss.getSheets();
  for (var s = 0; s < all.length; s++) {
    if (SHEET_NAMES.indexOf(all[s].getName()) < 0) ss.deleteSheet(all[s]);
  }

  props.setProperty('PCCC_SPREADSHEET_ID', ss.getId());
  props.setProperty('PCCC_FOLDER_ID', root.getId());

  var setupCode = randomCode_(8);
  var adminPin = randomDigits_(6);
  var pinSalt = randomHex_(32);
  var codeSalt = randomHex_(32);
  var now = nowIso_();
  var dutyPositions = JSON.stringify([
    { code: 'DKTT', name: 'Điều khiển trung tâm', sub_zones: [{ code: 'DKTT', name: 'ĐKTT' }] },
    { code: 'GM', name: 'Tổ máy', sub_zones: [{ code: 'GM1', name: 'TGM 1' }, { code: 'GM2', name: 'TGM 2' }, { code: 'GM3', name: 'TGM 3' }] },
    { code: 'TPP', name: 'TPP', sub_zones: [{ code: 'TPP', name: 'TPP' }] }
  ]);

  setConfigValues_({
    tenant_id: tenantId,
    organization_name: '',
    department_name: '',
    logo_base64: '',
    admin_pin_hash: sha256Hex_(pinSalt + ':' + adminPin),
    admin_pin_salt: pinSalt,
    setup_code_hash: sha256Hex_(codeSalt + ':' + setupCode),
    setup_code_salt: codeSalt,
    owner_activated_at: '',
    expiry_warning_days: 90,
    recharge_cycle_months: JSON.stringify({ 'bột': 12, 'CO2': 60 }),
    require_paper_card_sign: false,
    duty_positions: dutyPositions,
    schema_version: SCHEMA_VERSION,
    drive_folder_id: root.getId(),
    spreadsheet_id: ss.getId(),
    last_backup_at: '',
    session_days: DEFAULT_SESSION_DAYS,
    created_at: now,
    updated_at: now
  });

  // Trigger sao lưu hằng tuần (thứ 2, 02:00)
  try {
    var hasTrigger = false;
    var triggers = ScriptApp.getProjectTriggers();
    for (var t = 0; t < triggers.length; t++) {
      if (triggers[t].getHandlerFunction() === 'weeklyBackup') hasTrigger = true;
    }
    if (!hasTrigger) {
      ScriptApp.newTrigger('weeklyBackup').timeBased().everyWeeks(1).onDay(ScriptApp.DayOfWeek.MONDAY).atHour(2).create();
    }
  } catch (eTrig) {
    Logger.log('Không tạo được trigger tự động (vẫn có thể sao lưu tay trong app): ' + eTrig);
  }

  Logger.log('======================================================');
  Logger.log(' KHỞI TẠO PCCC_Database THÀNH CÔNG');
  Logger.log(' TENANT_ID            : ' + tenantId);
  Logger.log(' SETUP_CODE           : ' + setupCode + '   (dùng 1 lần để kích hoạt Owner trong app)');
  Logger.log(' PIN_QUẢN_TRỊ_MẶC_ĐỊNH : ' + adminPin + '   (Owner đổi ngay trong app)');
  Logger.log(' SPREADSHEET_ID       : ' + ss.getId());
  Logger.log(' DRIVE_FOLDER_ID      : ' + root.getId());
  Logger.log(' TIẾP THEO: Deploy -> New deployment -> Web app -> Execute as: Me -> Who has access: Anyone -> copy URL');
  Logger.log('======================================================');
  return { tenant_id: tenantId, spreadsheet_id: ss.getId(), folder_id: root.getId(), existed: false };
}

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('PCCC')
      .addItem('Sao lưu ngay (SaoLuu)', 'backupNowManual')
      .addItem('Thông tin công trình (tenant_id)', 'showTenantInfo')
      .addToUi();
  } catch (e) { /* chỉ chạy khi gắn với bảng tính */ }
}

function backupNowManual() {
  var res = makeBackup_();
  Logger.log('Đã sao lưu: ' + res.name + ' — ' + res.url);
}

function showTenantInfo() {
  var cfg = getConfigMap_();
  Logger.log('TENANT_ID: ' + (cfg.tenant_id || '') + ' | SPREADSHEET_ID: ' + (cfg.spreadsheet_id || ''));
}

/** Trigger hằng tuần — giữ 8 bản gần nhất trong SaoLuu/. */
function weeklyBackup() {
  try {
    makeBackup_();
  } catch (e) {
    Logger.log('weeklyBackup lỗi: ' + e);
  }
}

function makeBackup_() {
  var ssId = spreadsheetId_();
  var res = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + ssId + '/export?format=xlsx', {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) {
    fail_('SERVER_ERROR', 'Không xuất được bản sao lưu (HTTP ' + res.getResponseCode() + ').');
  }
  var folder = getSubfolder_('SaoLuu');
  var stamp = Utilities.formatDate(new Date(), TZ, 'yyyyMMdd_HHmmss');
  var name = 'PCCC_Database_backup_' + stamp + '.xlsx';
  var file = folder.createFile(res.getBlob().setName(name));
  // Giữ 8 bản gần nhất
  var files = [];
  var it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (/^PCCC_Database_backup_\d{8}_\d{6}\.xlsx$/.test(f.getName())) files.push(f);
  }
  files.sort(function (a, b) { return b.getDateCreated().getTime() - a.getDateCreated().getTime(); });
  for (var i = 8; i < files.length; i++) files[i].setTrashed(true);
  setConfigValues_({ last_backup_at: nowIso_() });
  return { file_id: file.getId(), name: name, url: 'https://drive.google.com/file/d/' + file.getId() + '/view' };
}

/** Thư mục con trong PCCC_System_[tenant_id]/ (tự tạo nếu thiếu). */
function getSubfolder_(sub) {
  var cfg = getConfigMap_();
  var rootId = cfg.drive_folder_id || PropertiesService.getScriptProperties().getProperty('PCCC_FOLDER_ID');
  if (!rootId) fail_('SERVER_ERROR', 'Chưa có drive_folder_id. Hãy chạy setup().');
  var root = DriveApp.getFolderById(rootId);
  var it = root.getFoldersByName(sub);
  if (it.hasNext()) return it.next();
  return root.createFolder(sub);
}

function getMonthSubfolder_(sub, month) {
  var parent = getSubfolder_(sub);
  var it = parent.getFoldersByName(month);
  if (it.hasNext()) return it.next();
  return parent.createFolder(month);
}
