/**
 * Code.gs — Điểm vào Web App: doGet / doPost, định tuyến action, setup(), onOpen(), sao lưu.
 */
var APP_VERSION = '1.1.0';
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

/** Ghi log ra cả Logger.log (tab Nhật ký) lẫn console.log (tab Nhật ký thực thi). */
function logLine_(s) {
  try { Logger.log(s); } catch (e1) { /* bỏ qua */ }
  try { console.log(s); } catch (e2) { /* bỏ qua */ }
}

/**
 * Ghi/ghi đè file THONG_TIN_CAI_DAT.txt trong thư mục PCCC_System_* trên Drive
 * để Owner đọc được TENANT_ID / SETUP_CODE / PIN mà không phụ thuộc vào tab log.
 */
function writeSetupInfoFile_(folderId, tenantId, setupCode, adminPin, ssId, note) {
  try {
    if (!folderId) return null;
    var folder = DriveApp.getFolderById(folderId);
    var props = PropertiesService.getScriptProperties();
    var lines = [
      'THÔNG TIN CÀI ĐẶT HỆ THỐNG PCCC',
      'Cập nhật lúc: ' + nowIso_(),
      '',
      'TENANT_ID            : ' + (tenantId || ''),
      'SPREADSHEET_ID       : ' + (ssId || ''),
      'DRIVE_FOLDER_ID      : ' + folderId,
      '',
      'SETUP_CODE           : ' + (setupCode || '(không còn — chỉ dùng 1 lần khi kích hoạt Owner)'),
      'PIN_QUẢN_TRỊ_MẶC_ĐỊNH : ' + (adminPin || '(không còn — PIN đã đổi)'),
      '',
      'TIẾP THEO:',
      '1. Deploy -> New deployment -> Web app -> Execute as: Me -> Who has access: Anyone -> copy URL (/exec).',
      '2. Mở app -> Kết nối Công trình -> Thiết lập Công trình mới -> dán URL -> Kiểm tra kết nối (ping).',
      '3. Nhập SETUP_CODE, tạo tài khoản Owner + PIN mới -> Onboarding.',
      '4. Đổi PIN ngay trong app (Cấu hình hệ thống -> Admin PIN).'
    ];
    if (note) lines.push('', note);
    var content = lines.join('\n');
    var fileId = props.getProperty('PCCC_SETUP_INFO_FILE_ID');
    var file = null;
    if (fileId) { try { file = DriveApp.getFileById(fileId); } catch (e1) { file = null; } }
    if (file) {
      file.setContent(content);
    } else {
      file = folder.createFile('THONG_TIN_CAI_DAT.txt', content, MimeType.PLAIN_TEXT);
      props.setProperty('PCCC_SETUP_INFO_FILE_ID', file.getId());
    }
    return file;
  } catch (e) {
    Logger.log('writeSetupInfoFile_ lỗi: ' + e);
    return null;
  }
}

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

/** Kỳ kiểm tra YYYY-MM: từ ngày bắt đầu kỳ (mặc định 15/MM, đổi trong Cài đặt) đến hết ngày liền trước (14/MM+1) — giờ Việt Nam. */
function vnPeriodOf_(dateOrIso) {
  var d = parseDate_(dateOrIso);
  if (!d) return '';
  var y = Number(Utilities.formatDate(d, TZ, 'yyyy'));
  var m = Number(Utilities.formatDate(d, TZ, 'MM'));
  var day = Number(Utilities.formatDate(d, TZ, 'dd'));
  if (day < getPeriodStartDay_()) {
    m -= 1;
    if (m < 1) { m = 12; y -= 1; }
  }
  return y + '-' + (m < 10 ? '0' + m : String(m));
}

function currentMonthVn_() {
  return vnPeriodOf_(new Date());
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
      logLine_('=== PCCC_Database đã tồn tại — KHÔNG tạo lại, không ghi đè dữ liệu ===');
      logLine_('TENANT_ID: ' + (cfg0.tenant_id || ''));
      logLine_('SPREADSHEET_ID: ' + existingId);
      logLine_('DRIVE_FOLDER_ID: ' + (cfg0.drive_folder_id || props.getProperty('PCCC_FOLDER_ID') || ''));
      logLine_('SETUP_CODE: ' + (props.getProperty('PCCC_SETUP_CODE_PLAIN') || '(không còn — chỉ dùng 1 lần khi kích hoạt Owner)'));
      logLine_('PIN_QUẢN_TRỊ_MẶC_ĐỊNH: ' + (props.getProperty('PCCC_ADMIN_PIN_PLAIN') || '(không còn — PIN đã đổi)'));
      logLine_('ĐÃ KÍCH HOẠT OWNER: ' + (cfg0.owner_activated_at ? 'RỒI' : 'CHƯA'));
      writeSetupInfoFile_(cfg0.drive_folder_id || props.getProperty('PCCC_FOLDER_ID'), cfg0.tenant_id || '', props.getProperty('PCCC_SETUP_CODE_PLAIN'), props.getProperty('PCCC_ADMIN_PIN_PLAIN'), existingId, cfg0.owner_activated_at ? 'Owner đã kích hoạt lúc ' + cfg0.owner_activated_at : '');
      logLine_('Đã ghi/cập nhật file THONG_TIN_CAI_DAT.txt trong thư mục PCCC_System_' + (cfg0.tenant_id || '') + ' trên Google Drive.');
      logLine_('Nếu chưa kích hoạt Owner và không thấy SETUP_CODE, hãy xoá thư mục PCCC_System_* cũ trên Drive, xoá Script Property PCCC_SPREADSHEET_ID (Project Settings → Script properties) rồi chạy lại setup() để nhận SETUP_CODE mới.');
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
  // Lưu tạm dạng chữ để Owner xem lại bằng showSetupInfo() nếu lỡ mất log (xoá khi kích hoạt / đổi PIN)
  props.setProperty('PCCC_SETUP_CODE_PLAIN', setupCode);
  props.setProperty('PCCC_ADMIN_PIN_PLAIN', adminPin);
  var now = nowIso_();
  var dutyPositions = JSON.stringify([
    { code: 'DKTT', name: 'Điều khiển trung tâm', sub_zones: [{ code: 'DKTT', name: 'ĐKTT' }] },
    { code: 'GM', name: 'Gian máy', sub_zones: [{ code: 'GM1', name: 'TGM 1' }, { code: 'GM2', name: 'TGM 2' }, { code: 'GM3', name: 'TGM 3' }] },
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
    recharge_cycle_months: JSON.stringify({ 'bột': 60, 'CO2': 60, 'hộp cứu hỏa': 12, 'đèn EXIT': 12, 'chiếu sáng sự cố': 12, 'trang thiết bị cá nhân': 12 }),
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
    logLine_('Không tạo được trigger tự động (vẫn có thể sao lưu tay trong app): ' + eTrig);
  }

  logLine_('======================================================');
  logLine_(' KHỞI TẠO PCCC_Database THÀNH CÔNG');
  logLine_(' TENANT_ID            : ' + tenantId);
  logLine_(' SETUP_CODE           : ' + setupCode + '   (dùng 1 lần để kích hoạt Owner trong app)');
  logLine_(' PIN_QUẢN_TRỊ_MẶC_ĐỊNH : ' + adminPin + '   (Owner đổi ngay trong app)');
  logLine_(' SPREADSHEET_ID       : ' + ss.getId());
  logLine_(' DRIVE_FOLDER_ID      : ' + root.getId());
  logLine_(' TIẾP THEO: Deploy -> New deployment -> Web app -> Execute as: Me -> Who has access: Anyone -> copy URL');
  logLine_(' Mất log? Mở Google Drive -> thư mục PCCC_System_' + tenantId + ' -> file THONG_TIN_CAI_DAT.txt (hoặc chạy lại hàm showSetupInfo).');
  logLine_('======================================================');
  writeSetupInfoFile_(root.getId(), tenantId, setupCode, adminPin, ss.getId(), '');
  return { tenant_id: tenantId, spreadsheet_id: ss.getId(), folder_id: root.getId(), existed: false };
}

/** Chạy tay trong trình soạn Apps Script để xem lại thông tin cài đặt (kể cả SETUP_CODE / PIN còn hiệu lực). */
function showSetupInfo() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PCCC_SPREADSHEET_ID')) {
    logLine_('Chưa chạy setup(): chưa có PCCC_SPREADSHEET_ID. Hãy chọn đúng hàm "setup" ở ô chọn hàm cạnh nút Run rồi bấm Run.');
    return null;
  }
  var cfg = getConfigMap_();
  logLine_('================ THÔNG TIN CÀI ĐẶT PCCC ================');
  logLine_('TENANT_ID            : ' + (cfg.tenant_id || ''));
  logLine_('SPREADSHEET_ID       : ' + props.getProperty('PCCC_SPREADSHEET_ID'));
  logLine_('DRIVE_FOLDER_ID      : ' + (cfg.drive_folder_id || props.getProperty('PCCC_FOLDER_ID') || ''));
  logLine_('ĐÃ KÍCH HOẠT OWNER   : ' + (cfg.owner_activated_at ? 'RỒI (' + cfg.owner_activated_at + ')' : 'CHƯA'));
  logLine_('SETUP_CODE           : ' + (props.getProperty('PCCC_SETUP_CODE_PLAIN') || '(không còn — chỉ dùng 1 lần khi kích hoạt Owner)'));
  logLine_('PIN_QUẢN_TRỊ_MẶC_ĐỊNH : ' + (props.getProperty('PCCC_ADMIN_PIN_PLAIN') || '(không còn — PIN đã đổi)'));
  writeSetupInfoFile_(cfg.drive_folder_id || props.getProperty('PCCC_FOLDER_ID'), cfg.tenant_id || '', props.getProperty('PCCC_SETUP_CODE_PLAIN'), props.getProperty('PCCC_ADMIN_PIN_PLAIN'), props.getProperty('PCCC_SPREADSHEET_ID'), cfg.owner_activated_at ? 'Owner đã kích hoạt lúc ' + cfg.owner_activated_at : '');
  logLine_('Đã ghi/cập nhật file THONG_TIN_CAI_DAT.txt trong thư mục PCCC_System_' + (cfg.tenant_id || '') + ' trên Google Drive.');
  logLine_('========================================================');
  return { tenant_id: cfg.tenant_id || '', owner_activated: !!cfg.owner_activated_at };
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
