/**
 * PCCC Backend — BỘ CÀI NHANH 1 FILE (tự sinh từ backend/*.gs — chạy lại: npm run bundle:backend)
 *
 * CÀI ĐẶT (khoảng 2 phút, không cần tạo nhiều file):
 * 1. Mở https://script.google.com → New project → đặt tên tùy ý.
 * 2. Xoá toàn bộ nội dung mặc định trong Code.gs (Ctrl+A → Delete), dán TOÀN BỘ nội dung file này vào, Ctrl+S.
 * 3. Bấm Run (hàm mặc định "myFunction" cũng đã được gán sẵn để chạy setup(); hoặc chọn "setup" ở ô chọn hàm)
 *    → Allow (cấp quyền) → xem kết quả ở tab "Nhật ký thực thi" (hoặc tab "Nhật ký"), ghi lại:
 *    TENANT_ID, SETUP_CODE, PIN_QUẢN_TRỊ_MẶC_ĐỊNH. Lỡ mất log: chạy hàm "showSetupInfo", hoặc mở Google Drive →
 *    thư mục PCCC_System_* → file THONG_TIN_CAI_DAT.txt (setup tự ghi file này).
 * 4. Deploy → New deployment → Web app → Execute as: Me → Who has access: Anyone → Deploy → copy Web app URL.
 * 5. Mở app → Kết nối Công trình → Thiết lập Công trình mới → dán URL → Kiểm tra kết nối.
 *
 * MẸO: Muốn công trình dùng tài khoản Google Drive khác → tạo máy chủ mới theo đúng 4 bước trên bằng
 * tài khoản Google mới, rồi trong app vào Cài đặt → Chuyển nhà lưu trữ (di trú dữ liệu, tem QR cũ vẫn dùng được).
 */

// ======================== Checklists.gs ========================
/**
 * Checklists.gs — Danh mục kiểm tra CỐ ĐỊNH (5 nhóm) theo §5.4 đặc tả v5.0.
 * Mỗi hạng mục chỉ có PASS / FAIL. Không đọc từ Sheet.
 */
var CATEGORY_LABELS = {
  BINH_CHUA_CHAY: 'Bình chữa cháy',
  HOP_CUU_HOA: 'Hộp cứu hỏa',
  DEN_EXIT: 'Đèn thoát hiểm EXIT',
  CHIEU_SANG_SU_CO: 'Chiếu sáng sự cố',
  TRANG_THIET_BI_CA_NHAN: 'Trang thiết bị cá nhân'
};

var CATEGORY_ABBR = {
  BINH_CHUA_CHAY: 'BCH',
  HOP_CUU_HOA: 'HCH',
  DEN_EXIT: 'EXIT',
  CHIEU_SANG_SU_CO: 'CSSC',
  TRANG_THIET_BI_CA_NHAN: 'TTB'
};

var CATEGORY_ORDER = [
  'BINH_CHUA_CHAY',
  'HOP_CUU_HOA',
  'DEN_EXIT',
  'CHIEU_SANG_SU_CO',
  'TRANG_THIET_BI_CA_NHAN'
];

var CHECKLISTS = {
  BINH_CHUA_CHAY: [
    { code: 'BCH-01', label: 'Vị trí & Niêm phong (đúng vị trí, chốt hãm & kẹp chì nguyên vẹn)' },
    { code: 'BCH-02', label: 'Vỏ bình & Tem nhãn (không rỉ sét, móp méo, tem kiểm định rõ)' },
    { code: 'BCH-03', label: 'Áp suất / Trọng lượng (bình bột: kim xanh/vàng = Đạt, đỏ = Không đạt; bình CO2: cân ≥ ngưỡng)' },
    { code: 'BCH-04', label: 'Vòi phun & Loa phun (không nứt gãy, tắc nghẽn)' },
    { code: 'BCH-05', label: 'Thời hạn sử dụng / Nạp sạc (nếu đã nhập hạn)' }
  ],
  HOP_CUU_HOA: [
    { code: 'HCH-01', label: 'Vỏ tủ & Cửa tủ' },
    { code: 'HCH-02', label: 'Cuộn vòi chữa cháy' },
    { code: 'HCH-03', label: 'Lăng phun & Van góc (đủ số lượng theo thành phần trong tủ)' },
    { code: 'HCH-04', label: 'Vệ sinh bên trong tủ' }
  ],
  DEN_EXIT: [
    { code: 'EXIT-01', label: 'Nguồn điện lưới & mặt đèn EXIT' },
    { code: 'EXIT-02', label: 'Chế độ dự phòng (bấm TEST / cắt ATM)' },
    { code: 'EXIT-03', label: 'Vỏ & lắp đặt chắc chắn, không che khuất' }
  ],
  CHIEU_SANG_SU_CO: [
    { code: 'CSSC-01', label: 'Tủ nguồn & mạch ATS hoạt động bình thường (Đạt/Không đạt)' },
    { code: 'CSSC-02', label: 'Số bóng đèn sáng (nhập tổng số bóng và số bóng đạt; không đạt = tổng - đạt)' }
  ],
  TRANG_THIET_BI_CA_NHAN: [
    { code: 'TTB-01', label: 'Số lượng & Niêm phong (đủ số lượng theo lô/hộp/túi)' },
    { code: 'TTB-02', label: 'Tình trạng vật lý / Áp suất (bình dưỡng khí đủ áp suất, mặt nạ kín)' }
  ]
};

function getChecklist_(category) {
  return CHECKLISTS[category] || null;
}

function categoryLabel_(category) {
  return CATEGORY_LABELS[category] || category;
}

// ======================== Code.gs ========================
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

// ======================== SheetDb.gs ========================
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

// ======================== Auth.gs ========================
/**
 * Auth.gs — Băm mật khẩu, phiên đăng nhập, kích hoạt Owner, đổi mật khẩu.
 * Mật khẩu lưu SHA-256(salt + ":" + password), không bao giờ trả hash/salt ra API.
 */
function sha256Hex_(input) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, input, Utilities.Charset.UTF_8);
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] & 0xff;
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

function randomHex_(len) {
  var s = '';
  while (s.length < len) s += Utilities.getUuid().replace(/-/g, '');
  return s.substring(0, len);
}

function randomCode_(len) {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var s = '';
  var rnd = randomHex_(len * 2);
  for (var i = 0; i < len; i++) {
    var n = parseInt(rnd.substr(i * 2, 2), 16);
    s += chars.charAt(n % chars.length);
  }
  return s;
}

function randomDigits_(len) {
  var s = '';
  var rnd = randomHex_(len * 2);
  for (var i = 0; i < len; i++) {
    s += String(parseInt(rnd.substr(i * 2, 2), 16) % 10);
  }
  return s;
}

function hashPassword_(password, salt) {
  return sha256Hex_(salt + ':' + password);
}

function normalizeUsername_(u) {
  return String(u || '').trim().toLowerCase().replace(/\s+/g, '');
}

function sanitizeUser_(u) {
  return {
    id: u.id,
    username: u.username,
    full_name: u.full_name,
    role: u.role,
    is_active: toBool_(u.is_active),
    last_login_at: u.last_login_at || '',
    created_at: u.created_at || '',
    updated_at: u.updated_at || ''
  };
}

function findUserByUsername_(username) {
  var users = readTable_('Users');
  var u = normalizeUsername_(username);
  for (var i = 0; i < users.length; i++) {
    if (normalizeUsername_(users[i].username) === u) return users[i];
  }
  return null;
}

function findUserById_(id) {
  var users = readTable_('Users');
  for (var i = 0; i < users.length; i++) if (String(users[i].id) === String(id)) return users[i];
  return null;
}

function createSession_(user, deviceInfo) {
  var cfg = getConfigMap_();
  var days = Number(cfg.session_days) || DEFAULT_SESSION_DAYS;
  var created = new Date();
  var expires = new Date(created.getTime() + days * 86400000);
  var token = randomHex_(64);
  // Dọn phiên hết hạn (gọi trong khóa ghi)
  var rows = readTable_('Sessions');
  var kept = [];
  var changed = false;
  var nowMs = created.getTime();
  for (var i = 0; i < rows.length; i++) {
    var exp = parseDate_(rows[i].expires_at);
    if (!exp || exp.getTime() <= nowMs) { changed = true; continue; }
    kept.push(rows[i]);
  }
  kept.push({
    token: token,
    user_id: user.id,
    role: user.role,
    created_at: toIso_(created),
    expires_at: toIso_(expires),
    device_info: str_(deviceInfo)
  });
  if (changed) rewriteTable_('Sessions', kept); else appendRow_('Sessions', kept[kept.length - 1]);
  return { token: token, expires_at: toIso_(expires) };
}

function deleteSessionByToken_(token) {
  if (!token) return;
  var rows = readTable_('Sessions');
  var kept = [];
  var changed = false;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].token) === String(token)) { changed = true; continue; }
    kept.push(rows[i]);
  }
  if (changed) rewriteTable_('Sessions', kept);
}

function deleteSessionsOfUser_(userId) {
  var rows = readTable_('Sessions');
  var kept = [];
  var changed = false;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].user_id) === String(userId)) { changed = true; continue; }
    kept.push(rows[i]);
  }
  if (changed) rewriteTable_('Sessions', kept);
}

/** Kiểm token còn hạn, lấy role từ Users (không tin role gửi từ app). */
function requireAuth_(token) {
  token = str_(token);
  if (!token) fail_('UNAUTHENTICATED', 'Bạn cần đăng nhập để thực hiện thao tác này.');
  var sessions = readTable_('Sessions');
  var now = new Date().getTime();
  var found = null;
  for (var i = 0; i < sessions.length; i++) {
    var s = sessions[i];
    if (String(s.token) !== token) continue;
    var exp = parseDate_(s.expires_at);
    if (!exp || exp.getTime() <= now) fail_('UNAUTHENTICATED', 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    found = s;
    break;
  }
  if (!found) fail_('UNAUTHENTICATED', 'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.');
  var user = findUserById_(found.user_id);
  if (!user) fail_('UNAUTHENTICATED', 'Tài khoản không tồn tại.');
  if (!toBool_(user.is_active)) fail_('UNAUTHENTICATED', 'Tài khoản đã bị khóa.');
  return { user: sanitizeUser_(user), rawUser: user, session: found };
}

function requireAdminPin_(pin) {
  var cfg = getConfigMap_();
  if (!cfg.admin_pin_hash || !cfg.admin_pin_salt) fail_('VALIDATION', 'Chưa cấu hình Admin PIN.');
  var given = str_(pin);
  if (!given) fail_('VALIDATION', 'Cần nhập Admin PIN.');
  if (sha256Hex_(cfg.admin_pin_salt + ':' + given) !== String(cfg.admin_pin_hash)) {
    fail_('VALIDATION', 'Admin PIN không đúng.');
  }
  return true;
}

/* ---------------- ACTION: activateOwner ---------------- */
function activateOwner_(payload) {
  return withLock_(function () {
    var cfg = getConfigMap_();
    if (str_(cfg.owner_activated_at)) {
      fail_('FORBIDDEN', 'Công trình đã được kích hoạt Owner. Vui lòng đăng nhập.');
    }
    var users = readTable_('Users');
    for (var i = 0; i < users.length; i++) {
      if (users[i].role === 'OWNER_ADMIN') fail_('FORBIDDEN', 'Công trình đã có tài khoản Owner.');
    }
    var code = str_(payload.setup_code).toUpperCase();
    var ok = cfg.setup_code_hash && cfg.setup_code_salt &&
      sha256Hex_(cfg.setup_code_salt + ':' + code) === String(cfg.setup_code_hash);
    if (!ok) fail_('VALIDATION', 'Mã kích hoạt (SETUP_CODE) không đúng.');

    var username = normalizeUsername_(payload.username);
    var fullName = str_(payload.full_name);
    var password = String(payload.password || '');
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) fail_('VALIDATION', 'Tên đăng nhập phải 3–32 ký tự, chỉ gồm chữ thường không dấu, số, dấu chấm, gạch dưới, gạch ngang.');
    if (!fullName) fail_('VALIDATION', 'Cần nhập họ tên.');
    if (password.length < 6) fail_('VALIDATION', 'Mật khẩu phải từ 6 ký tự.');

    var now = nowIso_();
    var salt = randomHex_(32);
    var user = {
      id: newId_(),
      tenant_id: cfg.tenant_id || '',
      username: username,
      full_name: fullName,
      role: 'OWNER_ADMIN',
      password_hash: hashPassword_(password, salt),
      password_salt: salt,
      is_active: true,
      last_login_at: '',
      created_by: 'SETUP',
      created_at: now,
      updated_at: now
    };
    appendRow_('Users', user);

    // Đổi PIN mặc định -> PIN mới, trả 1 lần
    var newPin = randomDigits_(6);
    var pinSalt = randomHex_(32);
    setConfigValues_({
      admin_pin_hash: sha256Hex_(pinSalt + ':' + newPin),
      admin_pin_salt: pinSalt,
      owner_activated_at: now,
      setup_code_hash: '',
      setup_code_salt: '',
      updated_at: now
    });
    try {
      var sp = PropertiesService.getScriptProperties();
      sp.deleteProperty('PCCC_SETUP_CODE_PLAIN');
      sp.setProperty('PCCC_ADMIN_PIN_PLAIN', newPin); // xem lại được bằng showSetupInfo() cho tới khi đổi PIN
      writeSetupInfoFile_(cfg.drive_folder_id || sp.getProperty('PCCC_FOLDER_ID'), cfg.tenant_id || '', '', newPin, spreadsheetId_(), 'Owner đã kích hoạt lúc ' + now);
    } catch (eSp) { /* bỏ qua */ }
    audit_('USER', user.id, 'ACTIVATE_OWNER', user, 'Kích hoạt Owner bằng SETUP_CODE', null, cfg.tenant_id);

    var session = createSession_(user, str_(payload.device_info) || 'activateOwner');
    return {
      user: sanitizeUser_(user),
      token: session.token,
      expires_at: session.expires_at,
      pin: newPin,
      pin_note: 'PIN quản trị mới chỉ hiển thị 1 lần. Hãy ghi lại ngay.'
    };
  });
}

/* ---------------- ACTION: login ---------------- */
function login_(payload) {
  var username = normalizeUsername_(payload.username);
  var password = String(payload.password || '');
  if (!username || !password) fail_('VALIDATION', 'Cần nhập tên đăng nhập và mật khẩu.');

  var cache = CacheService.getScriptCache();
  var failKey = 'login_fail_' + username;
  var fails = Number(cache.get(failKey) || 0);
  if (fails >= 5) {
    fail_('LOCKED', 'Sai mật khẩu quá 5 lần. Tài khoản tạm khóa 5 phút, vui lòng thử lại sau.');
  }

  var user = findUserByUsername_(username);
  var passOk = false;
  if (user) {
    passOk = hashPassword_(password, user.password_salt) === String(user.password_hash);
  }
  if (!user || !passOk) {
    cache.put(failKey, String(fails + 1), 300);
    audit_('AUTH', user ? user.id : '', 'LOGIN_FAILED', { id: user ? user.id : '', full_name: username, role: '' }, 'Sai tên đăng nhập hoặc mật khẩu', null, '');
    fail_('UNAUTHENTICATED', 'Sai tên đăng nhập hoặc mật khẩu.');
  }
  if (!toBool_(user.is_active)) fail_('FORBIDDEN', 'Tài khoản đã bị khóa. Liên hệ Owner Admin.');

  cache.remove(failKey);
  var session = withLock_(function () {
    var s = createSession_(user, str_(payload.device_info));
    user.last_login_at = nowIso_();
    writeRow_('Users', user._row, user);
    return s;
  });
  return {
    token: session.token,
    user: sanitizeUser_(user),
    expires_at: session.expires_at
  };
}

/* ---------------- ACTION: logout ---------------- */
function logout_(payload, ctx) {
  withLock_(function () {
    deleteSessionByToken_(ctx.session.token);
  });
  return { ok: true };
}

/* ---------------- ACTION: getMe ---------------- */
function getMe_(payload, ctx) {
  return {
    user: ctx.user,
    config: getPublicConfig_(),
    server_time: nowIso_(),
    app_version: APP_VERSION
  };
}

/* ---------------- ACTION: changeOwnPassword ---------------- */
function changeOwnPassword_(payload, ctx) {
  return withLock_(function () {
    var oldPw = String(payload.old_password || '');
    var newPw = String(payload.new_password || '');
    if (newPw.length < 6) fail_('VALIDATION', 'Mật khẩu mới phải từ 6 ký tự.');
    if (oldPw === newPw) fail_('VALIDATION', 'Mật khẩu mới phải khác mật khẩu cũ.');
    var user = findUserById_(ctx.user.id);
    if (!user) fail_('NOT_FOUND', 'Không tìm thấy tài khoản.');
    if (hashPassword_(oldPw, user.password_salt) !== String(user.password_hash)) {
      fail_('VALIDATION', 'Mật khẩu hiện tại không đúng.');
    }
    var salt = randomHex_(32);
    user.password_hash = hashPassword_(newPw, salt);
    user.password_salt = salt;
    user.updated_at = nowIso_();
    writeRow_('Users', user._row, user);
    audit_('AUTH', user.id, 'CHANGE_PASSWORD', ctx.user, 'Người dùng tự đổi mật khẩu', null, '');
    return { ok: true };
  });
}

// ======================== Config.gs ========================
/**
 * Config.gs — Cấu hình công trình, quản lý tài khoản, Admin PIN, AuditLogs, Factory Reset, Backup.
 */
var DEFAULT_RECHARGE_CYCLES = { 'bột': 60, 'CO2': 60, 'hộp cứu hỏa': 12, 'đèn EXIT': 12, 'chiếu sáng sự cố': 12, 'trang thiết bị cá nhân': 12 };
var DEFAULT_DUTY_POSITIONS = [
  { code: 'DKTT', name: 'Điều khiển trung tâm', sub_zones: [{ code: 'DKTT', name: 'ĐKTT' }] },
  { code: 'GM', name: 'Gian máy', sub_zones: [{ code: 'GM1', name: 'TGM 1' }, { code: 'GM2', name: 'TGM 2' }, { code: 'GM3', name: 'TGM 3' }] },
  { code: 'TPP', name: 'TPP', sub_zones: [{ code: 'TPP', name: 'TPP' }] }
];

function getConfigMap_() {
  var rows = readTable_('Config');
  var map = {};
  for (var i = 0; i < rows.length; i++) map[String(rows[i].key)] = rows[i].value === null || rows[i].value === undefined ? '' : String(rows[i].value);
  return map;
}

function setConfigValues_(obj) {
  var rows = readTable_('Config');
  var index = {};
  for (var i = 0; i < rows.length; i++) index[String(rows[i].key)] = i;
  var keys = Object.keys(obj);
  for (var k = 0; k < keys.length; k++) {
    var key = keys[k];
    var val = obj[key];
    var strVal = val === null || val === undefined ? '' : (typeof val === 'object' ? JSON.stringify(val) : String(val));
    if (index[key] !== undefined) {
      rows[index[key]].value = strVal;
    } else {
      var nr = { _row: rows.length + 2, key: key, value: strVal };
      rows.push(nr);
      index[key] = rows.length - 1;
    }
  }
  rewriteTable_('Config', rows);
}

function getDutyPositions_() {
  var cfg = getConfigMap_();
  var list = parseJson_(cfg.duty_positions, null);
  if (!list || !list.length) return DEFAULT_DUTY_POSITIONS;
  return list;
}

function getRechargeCycles_() {
  var cfg = getConfigMap_();
  var obj = parseJson_(cfg.recharge_cycle_months, null);
  if (!obj || typeof obj !== 'object') return DEFAULT_RECHARGE_CYCLES;
  return obj;
}

function getExpiryWarningDays_() {
  var cfg = getConfigMap_();
  var n = toNum_(cfg.expiry_warning_days);
  return n && n > 0 ? n : 90;
}

function requirePaperCardSign_() {
  var cfg = getConfigMap_();
  return toBool_(cfg.require_paper_card_sign);
}

var _periodStartDayMemo = null;
/** Ngày bắt đầu kỳ kiểm tra hằng tháng (1–28, mặc định 15). Nhớ trong 1 lần chạy để khỏi đọc Sheet nhiều lần. */
function getPeriodStartDay_() {
  if (_periodStartDayMemo !== null) return _periodStartDayMemo;
  var day = 15;
  try {
    var n = toNum_(getConfigMap_().period_start_day);
    if (n !== null && n >= 1 && n <= 28) day = Math.round(n);
  } catch (e) { /* bảng Config chưa có */ }
  _periodStartDayMemo = day;
  return day;
}

function getPublicConfig_() {
  var cfg = getConfigMap_();
  return {
    tenant_id: cfg.tenant_id || '',
    app_base_url: cfg.app_base_url || '',
    organization_name: cfg.organization_name || '',
    department_name: cfg.department_name || '',
    logo_base64: cfg.logo_base64 || '',
    duty_positions: getDutyPositions_(),
    expiry_warning_days: getExpiryWarningDays_(),
    period_start_day: getPeriodStartDay_(),
    require_paper_card_sign: requirePaperCardSign_(),
    recharge_cycle_months: getRechargeCycles_(),
    schema_version: cfg.schema_version || SCHEMA_VERSION,
    owner_activated: !!str_(cfg.owner_activated_at),
    last_backup_at: cfg.last_backup_at || '',
    forward_api_url: cfg.forward_api_url || ''
  };
}

/** Tên hiển thị của vị trí trực / khu vực con. */
function dutyNameOf_(code) {
  var list = getDutyPositions_();
  for (var i = 0; i < list.length; i++) if (list[i].code === code) return list[i].name || code;
  return code || '';
}

function subZoneNameOf_(code) {
  var list = getDutyPositions_();
  for (var i = 0; i < list.length; i++) {
    var subs = list[i].sub_zones || [];
    for (var j = 0; j < subs.length; j++) if (subs[j].code === code) return subs[j].name || code;
  }
  return code || '';
}

/* ---------------- ACTION: listUsers ---------------- */
function listUsers_(payload, ctx) {
  var rows = readTable_('Users');
  var out = [];
  for (var i = 0; i < rows.length; i++) out.push(sanitizeUser_(rows[i]));
  out.sort(function (a, b) { return String(a.username).localeCompare(String(b.username)); });
  return { users: out };
}

/* ---------------- ACTION: upsertUser ---------------- */
function upsertUser_(payload, ctx) {
  return withLock_(function () {
    var cfg = getConfigMap_();
    var rows = readTable_('Users');
    var role = str_(payload.role).toUpperCase();
    if (['OWNER_ADMIN', 'CO_ADMIN', 'OPERATOR'].indexOf(role) < 0) fail_('VALIDATION', 'Vai trò không hợp lệ.');
    var username = normalizeUsername_(payload.username);
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) fail_('VALIDATION', 'Tên đăng nhập phải 3–32 ký tự: chữ thường không dấu, số, dấu chấm, gạch dưới, gạch ngang.');
    var fullName = str_(payload.full_name);
    if (!fullName) fail_('VALIDATION', 'Cần nhập họ tên.');
    var isActive = payload.is_active === undefined ? true : toBool_(payload.is_active);
    var now = nowIso_();

    if (payload.id) {
      var idx = -1;
      for (var i = 0; i < rows.length; i++) if (String(rows[i].id) === String(payload.id)) { idx = i; break; }
      if (idx < 0) fail_('NOT_FOUND', 'Không tìm thấy tài khoản.');
      var target = rows[idx];
      for (var j = 0; j < rows.length; j++) {
        if (j !== idx && normalizeUsername_(rows[j].username) === username) fail_('DUPLICATE', 'Tên đăng nhập đã tồn tại.');
      }
      // Không thể khóa / đổi vai trò tài khoản OWNER duy nhất
      if (target.role === 'OWNER_ADMIN') {
        var ownerCount = 0;
        for (var k = 0; k < rows.length; k++) if (rows[k].role === 'OWNER_ADMIN' && toBool_(rows[k].is_active)) ownerCount++;
        if (ownerCount <= 1 && (role !== 'OWNER_ADMIN' || !isActive)) {
          fail_('VALIDATION', 'Không thể khóa hoặc đổi vai trò tài khoản OWNER duy nhất.');
        }
      }
      var changes = {};
      if (target.username !== username) changes.username = { old: target.username, new: username };
      if (target.full_name !== fullName) changes.full_name = { old: target.full_name, new: fullName };
      if (target.role !== role) changes.role = { old: target.role, new: role };
      if (toBool_(target.is_active) !== isActive) changes.is_active = { old: toBool_(target.is_active), new: isActive };

      target.username = username;
      target.full_name = fullName;
      target.role = role;
      target.is_active = isActive;
      target.updated_at = now;
      if (payload.password) {
        if (String(payload.password).length < 6) fail_('VALIDATION', 'Mật khẩu phải từ 6 ký tự.');
        var salt = randomHex_(32);
        target.password_salt = salt;
        target.password_hash = hashPassword_(String(payload.password), salt);
        changes.password = { old: '***', new: '***' };
      }
      writeRow_('Users', target._row, target);
      if (payload.password) deleteSessionsOfUser_(target.id);
      audit_('USER', target.id, 'UPDATE_USER', ctx.user, str_(payload.reason), changes, cfg.tenant_id);
      return { user: sanitizeUser_(target), updated: true };
    }

    // Tạo mới
    for (var m = 0; m < rows.length; m++) {
      if (normalizeUsername_(rows[m].username) === username) fail_('DUPLICATE', 'Tên đăng nhập đã tồn tại.');
    }
    if (!payload.password || String(payload.password).length < 6) fail_('VALIDATION', 'Mật khẩu ban đầu phải từ 6 ký tự.');
    var salt2 = randomHex_(32);
    var user = {
      id: newId_(),
      tenant_id: cfg.tenant_id || '',
      username: username,
      full_name: fullName,
      role: role,
      password_hash: hashPassword_(String(payload.password), salt2),
      password_salt: salt2,
      is_active: isActive,
      last_login_at: '',
      created_by: ctx.user.id,
      created_at: now,
      updated_at: now
    };
    appendRow_('Users', user);
    audit_('USER', user.id, 'CREATE_USER', ctx.user, str_(payload.reason), { username: { old: '', new: username }, role: { old: '', new: role }, full_name: { old: '', new: fullName } }, cfg.tenant_id);
    return { user: sanitizeUser_(user), created: true };
  });
}

/* ---------------- ACTION: resetUserPassword ---------------- */
function resetUserPassword_(payload, ctx) {
  return withLock_(function () {
    var cfg = getConfigMap_();
    var newPw = String(payload.new_password || '');
    if (newPw.length < 6) fail_('VALIDATION', 'Mật khẩu mới phải từ 6 ký tự.');
    var user = findUserById_(payload.user_id);
    if (!user) fail_('NOT_FOUND', 'Không tìm thấy tài khoản.');
    var salt = randomHex_(32);
    user.password_hash = hashPassword_(newPw, salt);
    user.password_salt = salt;
    user.updated_at = nowIso_();
    writeRow_('Users', user._row, user);
    deleteSessionsOfUser_(user.id);
    audit_('USER', user.id, 'RESET_PASSWORD', ctx.user, str_(payload.reason) || 'Owner đặt lại mật khẩu', null, cfg.tenant_id);
    return { ok: true };
  });
}

/** Đổi mã công trình (tenant_id) ở cột tenant_id của các bảng dữ liệu (chỉ dòng đang mang mã cũ). */
function renameTenantIdInTables_(oldTenant, newTenant) {
  var names = ['Users', 'Devices', 'Inspections', 'Replacements', 'AuditLogs'];
  for (var n = 0; n < names.length; n++) {
    var name = names[n];
    var col = SHEET_HEADERS[name].indexOf('tenant_id') + 1;
    if (col < 1) continue;
    var sh = getSheet_(name);
    var lastRow = sh.getLastRow();
    if (lastRow < 2) continue;
    var rng = sh.getRange(2, col, lastRow - 1, 1);
    var vals = rng.getValues();
    var changed = false;
    for (var i = 0; i < vals.length; i++) {
      if (String(vals[i][0]) === String(oldTenant)) { vals[i][0] = newTenant; changed = true; }
    }
    if (changed) rng.setValues(vals);
  }
}

/* ---------------- ACTION: updateConfig ---------------- */
function updateConfig_(payload, ctx) {
  return withLock_(function () {
    var cfg = getConfigMap_();
    var patch = payload.patch && typeof payload.patch === 'object' ? payload.patch : {};
    var allowed = ['tenant_id', 'app_base_url', 'organization_name', 'department_name', 'logo_base64', 'expiry_warning_days', 'period_start_day', 'recharge_cycle_months', 'require_paper_card_sign', 'duty_positions'];
    var updates = {};
    var changes = {};

    if (patch.tenant_id !== undefined) {
      var newTenant = str_(patch.tenant_id).toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9-]{2,23}$/.test(newTenant)) fail_('VALIDATION', 'Mã công trình (tenant_id) phải dài 3–24 ký tự, gồm chữ cái A–Z, số 0–9 và dấu gạch ngang (-).');
      if (newTenant !== str_(cfg.tenant_id)) {
        requireAdminPin_(payload.admin_pin);
        updates.tenant_id = newTenant;
        changes.tenant_id = { old: cfg.tenant_id || '', new: newTenant };
      }
    }
    if (patch.app_base_url !== undefined) {
      var appBase = str_(patch.app_base_url);
      if (appBase && !/^https?:\/\/[^\s]+$/i.test(appBase)) fail_('VALIDATION', 'Địa chỉ ứng dụng phải là URL hợp lệ, VD https://ten.github.io/repo/');
      updates.app_base_url = appBase;
      if (appBase !== (cfg.app_base_url || '')) changes.app_base_url = { old: cfg.app_base_url || '', new: appBase };
    }
    if (patch.organization_name !== undefined) {
      updates.organization_name = str_(patch.organization_name);
      if (updates.organization_name !== (cfg.organization_name || '')) changes.organization_name = { old: cfg.organization_name || '', new: updates.organization_name };
    }
    if (patch.department_name !== undefined) {
      updates.department_name = str_(patch.department_name);
      if (updates.department_name !== (cfg.department_name || '')) changes.department_name = { old: cfg.department_name || '', new: updates.department_name };
    }
    if (patch.logo_base64 !== undefined) {
      var logo = String(patch.logo_base64 || '');
      if (logo && logo.length > 300000) fail_('VALIDATION', 'Logo quá lớn (tối đa ~200KB).');
      updates.logo_base64 = logo;
      changes.logo_base64 = { old: cfg.logo_base64 ? 'đã có' : 'trống', new: logo ? 'đã cập nhật' : 'đã xoá' };
    }
    if (patch.expiry_warning_days !== undefined) {
      var d = toNum_(patch.expiry_warning_days);
      if (d === null || d < 1 || d > 365) fail_('VALIDATION', 'Ngưỡng cảnh báo hạn (ngày) phải từ 1 đến 365.');
      updates.expiry_warning_days = Math.round(d);
      changes.expiry_warning_days = { old: cfg.expiry_warning_days || '', new: String(updates.expiry_warning_days) };
    }
    if (patch.period_start_day !== undefined) {
      var psd = toNum_(patch.period_start_day);
      if (psd === null || psd < 1 || psd > 28 || Math.round(psd) !== psd) fail_('VALIDATION', 'Ngày bắt đầu kỳ phải là số nguyên từ 1 đến 28.');
      updates.period_start_day = Math.round(psd);
      changes.period_start_day = { old: getPeriodStartDay_(), new: updates.period_start_day };
    }
    if (patch.recharge_cycle_months !== undefined) {
      var rc = patch.recharge_cycle_months;
      if (typeof rc === 'string') rc = parseJson_(rc, null);
      if (!rc || typeof rc !== 'object') fail_('VALIDATION', 'Chu kỳ bảo dưỡng phải là JSON dạng {"bột":12,"CO2":60}.');
      var clean = {};
      var rcKeys = Object.keys(rc);
      for (var i = 0; i < rcKeys.length; i++) {
        var v = toNum_(rc[rcKeys[i]]);
        if (v === null || v <= 0) fail_('VALIDATION', 'Chu kỳ bảo dưỡng phải là số tháng dương.');
        clean[rcKeys[i]] = Math.round(v);
      }
      updates.recharge_cycle_months = JSON.stringify(clean);
      changes.recharge_cycle_months = { old: cfg.recharge_cycle_months || '', new: updates.recharge_cycle_months };
    }
    if (patch.require_paper_card_sign !== undefined) {
      updates.require_paper_card_sign = toBool_(patch.require_paper_card_sign);
      changes.require_paper_card_sign = { old: cfg.require_paper_card_sign || '', new: String(updates.require_paper_card_sign) };
    }
    if (patch.duty_positions !== undefined) {
      var dp = patch.duty_positions;
      if (typeof dp === 'string') dp = parseJson_(dp, null);
      if (!dp || !dp.length || typeof dp !== 'object') fail_('VALIDATION', 'Danh mục vị trí trực không hợp lệ.');
      for (var a = 0; a < dp.length; a++) {
        if (!str_(dp[a].code) || !str_(dp[a].name) || !dp[a].sub_zones || !dp[a].sub_zones.length) {
          fail_('VALIDATION', 'Mỗi vị trí trực cần code, name và ít nhất 1 khu vực con (sub_zones).');
        }
      }
      updates.duty_positions = JSON.stringify(dp);
      changes.duty_positions = { old: '...', new: '...' };
    }

    if (payload.new_admin_pin !== undefined && str_(payload.new_admin_pin) !== '') {
      requireAdminPin_(payload.admin_pin);
      var newPin = str_(payload.new_admin_pin);
      if (!/^\d{6}$/.test(newPin)) fail_('VALIDATION', 'Admin PIN mới phải gồm đúng 6 chữ số.');
      var pinSalt = randomHex_(32);
      updates.admin_pin_hash = sha256Hex_(pinSalt + ':' + newPin);
      updates.admin_pin_salt = pinSalt;
      changes.admin_pin = { old: '***', new: '***' };
    }

    var keys = Object.keys(updates);
    if (!keys.length && !changes.admin_pin) fail_('VALIDATION', 'Không có thay đổi nào.');
    updates.updated_at = nowIso_();
    setConfigValues_(updates);
    _periodStartDayMemo = null;
    if (updates.tenant_id) {
      renameTenantIdInTables_(cfg.tenant_id || '', updates.tenant_id);
      try { writeSetupInfoFile_(cfg.drive_folder_id || PropertiesService.getScriptProperties().getProperty('PCCC_FOLDER_ID'), updates.tenant_id, '', '', spreadsheetId_(), 'Mã công trình đổi từ ' + (cfg.tenant_id || '') + ' sang ' + updates.tenant_id + ' lúc ' + nowIso_()); } catch (eTen) { /* bỏ qua */ }
    }
    if (payload.new_admin_pin !== undefined && str_(payload.new_admin_pin) !== '') {
      try { PropertiesService.getScriptProperties().deleteProperty('PCCC_ADMIN_PIN_PLAIN'); } catch (eSp) { /* bỏ qua */ }
      try { writeSetupInfoFile_(cfg.drive_folder_id || PropertiesService.getScriptProperties().getProperty('PCCC_FOLDER_ID'), updates.tenant_id || cfg.tenant_id || '', '', '', spreadsheetId_(), 'PIN đã được đổi lúc ' + nowIso_()); } catch (eFi) { /* bỏ qua */ }
    }
    audit_('CONFIG', updates.tenant_id || cfg.tenant_id || 'CONFIG', 'UPDATE_CONFIG', ctx.user, str_(payload.reason) || 'Cập nhật cấu hình công trình', changes, updates.tenant_id || cfg.tenant_id);
    return { config: getPublicConfig_() };
  });
}

/* ---------------- ACTION: listAuditLogs ---------------- */
function listAuditLogs_(payload, ctx) {
  var from = str_(payload.from);
  var to = str_(payload.to);
  var limit = toNum_(payload.limit) || 200;
  if (limit > 1000) limit = 1000;
  var rows = readTable_('AuditLogs');
  var out = [];
  for (var i = rows.length - 1; i >= 0; i--) {
    var r = rows[i];
    var created = String(r.created_at || '');
    if (from && created < from) continue;
    if (to && created > to) continue;
    out.push({
      id: r.id, created_at: r.created_at, entity_type: r.entity_type, entity_id: r.entity_id, action: r.action,
      actor_name: r.actor_name, actor_role: r.actor_role, reason: r.reason, changes_summary: r.changes_summary
    });
    if (out.length >= limit) break;
  }
  return { logs: out, total: rows.length };
}

/* ---------------- ACTION: factoryResetDevices ---------------- */
function factoryResetDevices_(payload, ctx) {
  return withLock_(function () {
    var cfg = getConfigMap_();
    requireAdminPin_(payload.admin_pin);
    if (str_(payload.confirm_phrase) !== 'XOA TOAN BO THIET BI') {
      fail_('VALIDATION', 'Cụm từ xác nhận không đúng. Phải gõ chính xác: XOA TOAN BO THIET BI');
    }
    var counts = {
      devices: readTable_('Devices').length,
      inspections: readTable_('Inspections').length,
      replacements: readTable_('Replacements').length
    };
    clearTable_('Devices');
    clearTable_('Inspections');
    clearTable_('Replacements');

    // Xoá toàn bộ ảnh trong Anh_Minh_Chung/ (giữ thư mục gốc)
    var trashCount = 0;
    try {
      var root = getSubfolder_('Anh_Minh_Chung');
      var files = root.getFiles();
      while (files.hasNext()) { files.next().setTrashed(true); trashCount++; }
      var folders = root.getFolders();
      while (folders.hasNext()) { folders.next().setTrashed(true); trashCount++; }
    } catch (eImg) { Logger.log('factoryReset ảnh: ' + eImg); }

    audit_('FACTORY_RESET', cfg.tenant_id || 'ALL', 'FACTORY_RESET', ctx.user, 'Xóa toàn bộ danh sách thiết bị (Factory Reset)', counts, cfg.tenant_id);
    return { ok: true, deleted: counts, trashed_images: trashCount };
  });
}

/* ---------------- ACTION: backupNow ---------------- */
function backupNow_(payload, ctx) {
  return withLock_(function () {
    var res = makeBackup_();
    audit_('CONFIG', 'BACKUP', 'BACKUP_NOW', ctx.user, 'Sao lưu thủ công', null, '');
    return res;
  });
}

// ======================== Public.gs ========================
/**
 * Public.gs — Các API công khai (không cần đăng nhập): ping, getPublicCard.
 */
function ping_(payload) {
  var cfg = getConfigMap_();
  return {
    app_version: APP_VERSION,
    tenant_id: cfg.tenant_id || '',
    schema_version: cfg.schema_version || SCHEMA_VERSION,
    organization_name: cfg.organization_name || '',
    forwarding: !!str_(cfg.forward_api_url)
  };
}

/**
 * Thẻ theo dõi điện tử công khai (§4.4).
 * CHỈ trả các trường được phép — không trả ảnh minh chứng, void_reason,
 * decommissioned_reason, thông tin tài khoản, AuditLogs, danh sách thiết bị khác.
 */
function getPublicCard_(payload) {
  var qr = str_(payload.qr_code_id).toUpperCase();
  if (!qr) fail_('VALIDATION', 'Thiếu qr_code_id.');
  var cfg = getConfigMap_();
  var devices = readTable_('Devices');
  var device = null;
  for (var i = 0; i < devices.length; i++) {
    if (str_(devices[i].qr_code_id).toUpperCase() === qr) { device = devices[i]; break; }
  }
  if (!device) fail_('NOT_FOUND', 'Không tìm thấy thiết bị với mã QR này.');

  var base = {
    organization_name: cfg.organization_name || '',
    department_name: cfg.department_name || '',
    logo_base64: cfg.logo_base64 || '',
    qr_code_id: device.qr_code_id
  };

  if (str_(device.decommissioned_at)) {
    base.computed_status = 'DECOMMISSIONED';
    base.message = 'Vị trí đã ngừng sử dụng';
    base.device_code = device.device_code || '';
    base.device_name = device.device_name || '';
    return base;
  }

  var inspections = readTable_('Inspections');
  var latest = null;
  var list = [];
  for (var j = 0; j < inspections.length; j++) {
    var r = inspections[j];
    if (String(r.device_id) !== String(device.id)) continue;
    if (toBool_(r.voided)) continue;
    list.push(r);
  }
  list.sort(function (a, b) { return timeOf_(b.captured_at_device) - timeOf_(a.captured_at_device); });
  if (list.length) latest = list[0];
  var status = computeStatus_(device, latest, todayVn_(), getExpiryWarningDays_());

  var recent = [];
  for (var k = 0; k < list.length && k < 12; k++) {
    recent.push({
      inspection_month: list[k].inspection_month,
      captured_at_device: list[k].captured_at_device,
      result: list[k].result,
      inspector_name: list[k].inspector_name,
      note: list[k].note || ''
    });
  }

  return {
    organization_name: base.organization_name,
    department_name: base.department_name,
    logo_base64: base.logo_base64,
    qr_code_id: device.qr_code_id,
    device_code: device.device_code || '',
    device_name: device.device_name || '',
    category: categoryLabel_(device.category),
    duty_position: dutyNameOf_(device.duty_position),
    sub_zone: subZoneNameOf_(device.sub_zone),
    location_detail: device.location_detail || '',
    room_corridor: device.room_corridor || '',
    elevation_section: device.elevation_section || '',
    specifications: device.specifications || '',
    origin_country: device.origin_country || '',
    commissioned_date: device.commissioned_date || '',
    inspection_stamp_no: device.inspection_stamp_no || '',
    last_recharge_date: device.last_recharge_date || '',
    expiry_date: device.expiry_date || '',
    computed_status: status,
    last_inspected_at: latest ? latest.captured_at_device : '',
    last_inspected_by: latest ? latest.inspector_name : '',
    last_inspection_result: latest ? latest.result : 'UNCHECKED',
    inspections: recent
  };
}

// ======================== Devices.gs ========================
/**
 * Devices.gs — Trạng thái tính toán, Dashboard, danh sách/chi tiết thiết bị,
 * thêm/sửa thiết bị (Admin PIN cho định danh gốc), thu hồi/khôi phục, thay mới/nạp sạc.
 */

var SPEC_FIELDS = ['device_code', 'device_name', 'specifications', 'origin_country', 'commissioned_date', 'inspection_stamp_no', 'quantity', 'cabinet_components', 'total_bulbs', 'coordination_note', 'last_recharge_date', 'expiry_date'];
var MASTER_FIELDS = ['device_code', 'device_name', 'duty_position', 'sub_zone', 'category', 'room_corridor', 'location_detail', 'elevation_section'];
var DEVICE_EDITABLE_FIELDS = ['device_code', 'device_name', 'duty_position', 'sub_zone', 'category', 'elevation_section', 'room_corridor', 'location_detail', 'specifications', 'origin_country', 'commissioned_date', 'inspection_stamp_no', 'cabinet_components', 'total_bulbs', 'coordination_note', 'quantity', 'last_recharge_date', 'expiry_date'];

function timeOf_(iso) {
  var d = parseDate_(iso);
  return d ? d.getTime() : 0;
}

/** Thời điểm thay mới / nạp sạc gần nhất theo device_id (ms). */
function latestReplaceTimeByDevice_(replacements) {
  var map = {};
  for (var i = 0; i < replacements.length; i++) {
    var r = replacements[i];
    var t = timeOf_(r.replaced_at);
    if (!map[r.device_id] || t > map[r.device_id]) map[r.device_id] = t;
  }
  return map;
}

/** Thiết bị đang cần nạp/sạc bổ sung: bản ghi kiểm tra chính thức mới nhất có tích cờ và chưa thay mới/nạp sạc sau đó. */
function needsRefillOf_(latestOfficial, lastReplacementTime) {
  if (!latestOfficial || !toBool_(latestOfficial.need_refill)) return false;
  return timeOf_(latestOfficial.captured_at_device) > (lastReplacementTime || 0);
}

/** Bản ghi chính thức mới nhất (mọi kỳ, không voided) theo device_id. */
function latestOfficialMap_(inspections) {
  var map = {};
  for (var i = 0; i < inspections.length; i++) {
    var r = inspections[i];
    if (toBool_(r.voided)) continue;
    var t = timeOf_(r.captured_at_device);
    var cur = map[r.device_id];
    if (!cur || t > cur._t) map[r.device_id] = { rec: r, _t: t };
  }
  return map;
}

/** Bản ghi chính thức của kỳ `period` theo device_id. */
function officialForPeriodMap_(inspections, period) {
  var map = {};
  for (var i = 0; i < inspections.length; i++) {
    var r = inspections[i];
    if (toBool_(r.voided)) continue;
    if (String(r.inspection_month) !== String(period)) continue;
    var t = timeOf_(r.captured_at_device);
    var cur = map[r.device_id];
    if (!cur || t > cur._t) map[r.device_id] = { rec: r, _t: t };
  }
  return map;
}

/** §5.2 Trạng thái thiết bị theo thứ tự ưu tiên. */
function computeStatus_(device, latestOfficial, todayYmd, warningDays) {
  if (str_(device.decommissioned_at)) return 'DECOMMISSIONED';
  if (latestOfficial && latestOfficial.result === 'FAIL') return 'DEFECTIVE';
  var exp = str_(device.expiry_date);
  if (isYmd_(exp)) {
    if (exp <= todayYmd) return 'EXPIRED';
    var diff = daysBetween_(todayYmd, exp);
    if (diff > 0 && diff <= warningDays) return 'EXPIRING_SOON';
  }
  return 'ACTIVE';
}

function inspectionOut_(r) {
  return {
    id: r.id,
    device_id: r.device_id,
    qr_code_id: r.qr_code_id,
    duty_position: r.duty_position,
    sub_zone: r.sub_zone,
    category: r.category,
    inspection_month: r.inspection_month,
    captured_at_device: r.captured_at_device,
    synced_at_server: r.synced_at_server,
    inspector_id: r.inspector_id,
    inspector_name: r.inspector_name,
    result: r.result,
    checklist_details: parseJson_(r.checklist_details, []),
    measured_weight_kg: toNum_(r.measured_weight_kg),
    yellow_gauge_note: toBool_(r.yellow_gauge_note),
    cssc_total_bulbs: toNum_(r.cssc_total_bulbs),
    cssc_passed_bulbs: toNum_(r.cssc_passed_bulbs),
    cssc_failed_bulbs: toNum_(r.cssc_failed_bulbs),
    note: r.note || '',
    evidence_images: parseJson_(r.evidence_images, []),
    paper_card_signed: toBool_(r.paper_card_signed),
    need_refill: toBool_(r.need_refill),
    voided: toBool_(r.voided),
    void_reason: r.void_reason || '',
    voided_by: r.voided_by || '',
    voided_at: r.voided_at || ''
  };
}

function deviceOut_(d, status, inspectedInPeriod, periodResult, needsRefill) {
  var out = {};
  for (var i = 0; i < SHEET_HEADERS.Devices.length; i++) {
    var k = SHEET_HEADERS.Devices[i];
    out[k] = d[k];
  }
  out.stt_excel = toNum_(d.stt_excel);
  out.total_bulbs = toNum_(d.total_bulbs);
  out.quantity = toNum_(d.quantity) || 1;
  out.cabinet_components = parseJson_(d.cabinet_components, null);
  out.decommissioned = !!str_(d.decommissioned_at);
  out.computed_status = status;
  out.inspected_in_period = !!inspectedInPeriod;
  out.period_result = periodResult || '';
  out.needs_refill = !!needsRefill;
  out.needs_replacement = status === 'DEFECTIVE' || status === 'EXPIRED' || status === 'EXPIRING_SOON';
  return out;
}

/* ---------------- ACTION: getDashboard ---------------- */
function getDashboard_(payload, ctx) {
  var period = str_(payload.period) || currentMonthVn_();
  var dutyFilter = str_(payload.duty_position);
  var today = todayVn_();
  var warnDays = getExpiryWarningDays_();
  var devices = readTable_('Devices');
  var inspections = readTable_('Inspections');
  var replMap = latestReplaceTimeByDevice_(readTable_('Replacements'));
  var latestMap = latestOfficialMap_(inspections);
  var periodMap = officialForPeriodMap_(inspections, period);

  var dutyPositions = getDutyPositions_();
  var byPosition = {};
  for (var p = 0; p < dutyPositions.length; p++) {
    byPosition[dutyPositions[p].code] = { duty_position: dutyPositions[p].code, name: dutyPositions[p].name || dutyPositions[p].code, total: 0, inspected: 0, passed: 0, failed: 0, uninspected: 0 };
  }

  var res = {
    period: period,
    total: 0, inspected: 0, passed: 0, failed: 0, uninspected: 0,
    progress_percent: 0, need_recharge: 0, need_replacement: 0,
    by_status: { ACTIVE: 0, EXPIRING_SOON: 0, EXPIRED: 0, DEFECTIVE: 0, DECOMMISSIONED: 0 },
    by_position: []
  };

  for (var i = 0; i < devices.length; i++) {
    var d = devices[i];
    if (dutyFilter && d.duty_position !== dutyFilter) continue;
    var latest = latestMap[d.id] ? latestMap[d.id].rec : null;
    var status = computeStatus_(d, latest, today, warnDays);
    res.by_status[status] = (res.by_status[status] || 0) + 1;
    if (status === 'DECOMMISSIONED') continue;

    res.total++;
    var off = periodMap[d.id] ? periodMap[d.id].rec : null;
    if (off) {
      res.inspected++;
      if (off.result === 'FAIL') res.failed++; else res.passed++;
    } else {
      res.uninspected++;
    }
    if (needsRefillOf_(latest, replMap[d.id])) res.need_recharge++;
    if (status === 'DEFECTIVE' || status === 'EXPIRED' || status === 'EXPIRING_SOON') res.need_replacement++;

    if (!byPosition[d.duty_position]) {
      byPosition[d.duty_position] = { duty_position: d.duty_position, name: d.duty_position, total: 0, inspected: 0, passed: 0, failed: 0, uninspected: 0 };
    }
    var bp = byPosition[d.duty_position];
    bp.total++;
    if (off) { bp.inspected++; if (off.result === 'FAIL') bp.failed++; else bp.passed++; } else bp.uninspected++;
  }
  res.progress_percent = res.total ? Math.round((res.inspected / res.total) * 1000) / 10 : 0;
  var posKeys = Object.keys(byPosition);
  for (var q = 0; q < posKeys.length; q++) res.by_position.push(byPosition[posKeys[q]]);
  res.generated_at = nowIso_();
  return res;
}

/* ---------------- ACTION: listDevices ---------------- */
function listDevices_(payload, ctx) {
  var filters = payload.filters && typeof payload.filters === 'object' ? payload.filters : {};
  var period = str_(filters.period) || currentMonthVn_();
  var today = todayVn_();
  var warnDays = getExpiryWarningDays_();
  var devices = readTable_('Devices');
  var inspections = readTable_('Inspections');
  var replMap = latestReplaceTimeByDevice_(readTable_('Replacements'));
  var latestMap = latestOfficialMap_(inspections);
  var periodMap = officialForPeriodMap_(inspections, period);
  var search = str_(filters.search).toLowerCase();
  var statusFilter = str_(filters.status).toUpperCase();

  var out = [];
  for (var i = 0; i < devices.length; i++) {
    var d = devices[i];
    if (filters.duty_position && d.duty_position !== filters.duty_position) continue;
    if (filters.sub_zone && d.sub_zone !== filters.sub_zone) continue;
    if (filters.category && d.category !== filters.category) continue;

    var latest = latestMap[d.id] ? latestMap[d.id].rec : null;
    var status = computeStatus_(d, latest, today, warnDays);
    var off = periodMap[d.id] ? periodMap[d.id].rec : null;

    if (statusFilter) {
      if (statusFilter === 'INSPECTED') { if (!off) continue; }
      else if (statusFilter === 'UNINSPECTED') { if (off || status === 'DECOMMISSIONED') continue; }
      else if (status !== statusFilter) continue;
    }
    if (search) {
      var hay = [d.qr_code_id, d.device_code, d.device_name, d.location_detail, d.room_corridor, d.elevation_section].join(' ').toLowerCase();
      if (hay.indexOf(search) < 0) continue;
    }
    out.push(deviceOut_(d, status, !!off, off ? off.result : '', needsRefillOf_(latest, replMap[d.id])));
  }
  out.sort(function (a, b) { return String(a.qr_code_id).localeCompare(String(b.qr_code_id)); });
  return { period: period, total: out.length, devices: out };
}

/* ---------------- ACTION: getDevice ---------------- */
function getDevice_(payload, ctx) {
  var devices = readTable_('Devices');
  var device = null;
  var id = str_(payload.device_id);
  var qr = str_(payload.qr_code_id).toUpperCase();
  for (var i = 0; i < devices.length; i++) {
    if (id && String(devices[i].id) === id) { device = devices[i]; break; }
    if (qr && str_(devices[i].qr_code_id).toUpperCase() === qr) { device = devices[i]; break; }
  }
  if (!device) fail_('NOT_FOUND', 'Không tìm thấy thiết bị.');

  var inspections = readTable_('Inspections');
  var latest = null;
  var mine = [];
  for (var j = 0; j < inspections.length; j++) {
    if (String(inspections[j].device_id) !== String(device.id)) continue;
    if (toBool_(inspections[j].voided)) continue;
    mine.push(inspections[j]);
  }
  mine.sort(function (a, b) { return timeOf_(b.captured_at_device) - timeOf_(a.captured_at_device); });
  if (mine.length) latest = mine[0];
  var status = computeStatus_(device, latest, todayVn_(), getExpiryWarningDays_());

  var replacements = readTable_('Replacements');
  var reps = [];
  var lastReplTime = 0;
  for (var k = 0; k < replacements.length; k++) {
    if (String(replacements[k].device_id) !== String(device.id)) continue;
    var rp = replacements[k];
    var tRepl = timeOf_(rp.replaced_at);
    if (tRepl > lastReplTime) lastReplTime = tRepl;
    reps.push({
      id: rp.id, device_id: rp.device_id, qr_code_id: rp.qr_code_id, replaced_at: rp.replaced_at,
      confirmed_by_name: rp.confirmed_by_name, action_type: rp.action_type,
      old_specs_snapshot: parseJson_(rp.old_specs_snapshot, {}),
      new_specs_snapshot: parseJson_(rp.new_specs_snapshot, {}),
      reason: rp.reason || '', evidence_images: parseJson_(rp.evidence_images, []),
      synced_at_server: rp.synced_at_server
    });
  }
  reps.sort(function (a, b) { return timeOf_(b.replaced_at) - timeOf_(a.replaced_at); });

  var period = str_(payload.period) || currentMonthVn_();
  var offInPeriod = null;
  for (var m = 0; m < mine.length; m++) { if (String(mine[m].inspection_month) === String(period)) { offInPeriod = mine[m]; break; } }

  var recent = [];
  for (var n = 0; n < mine.length && n < 12; n++) recent.push(inspectionOut_(mine[n]));

  return {
    device: deviceOut_(device, status, !!offInPeriod, offInPeriod ? offInPeriod.result : '', needsRefillOf_(latest, lastReplTime)),
    inspections: recent,
    total_inspections: mine.length,
    replacements: reps.slice(0, 10),
    period: period,
    duty_positions: getDutyPositions_()
  };
}

/* ---------------- ACTION: getInspectionHistory ---------------- */
function getInspectionHistory_(payload, ctx) {
  var deviceId = str_(payload.device_id);
  if (!deviceId) fail_('VALIDATION', 'Thiếu device_id.');
  var limit = toNum_(payload.limit) || 100;
  if (limit > 500) limit = 500;
  var rows = readTable_('Inspections');
  var mine = [];
  for (var i = 0; i < rows.length; i++) if (String(rows[i].device_id) === deviceId) mine.push(rows[i]);
  mine.sort(function (a, b) { return timeOf_(b.captured_at_device) - timeOf_(a.captured_at_device); });
  var out = [];
  for (var k = 0; k < mine.length && k < limit; k++) out.push(inspectionOut_(mine[k]));
  return { total: mine.length, inspections: out };
}

/* ---------------- Sinh qr_code_id mới ---------------- */
function nextQrCode_(allDevices, subZone, category) {
  var abbr = CATEGORY_ABBR[category];
  if (!abbr) fail_('VALIDATION', 'Nhóm thiết bị không hợp lệ.');
  var prefix = subZone + '-' + abbr + '-';
  var max = 0;
  for (var i = 0; i < allDevices.length; i++) {
    var q = str_(allDevices[i].qr_code_id);
    if (q.indexOf(prefix) === 0) {
      var n = parseInt(q.substring(prefix.length), 10);
      if (isFinite(n) && n > max) max = n;
    }
  }
  var next = max + 1;
  var s = String(next);
  while (s.length < 3) s = '0' + s;
  return prefix + s;
}

function normalizeDevicePayload_(src, isNew) {
  var d = {};
  for (var i = 0; i < DEVICE_EDITABLE_FIELDS.length; i++) {
    var k = DEVICE_EDITABLE_FIELDS[i];
    if (src[k] !== undefined) d[k] = src[k];
  }
  if (d.category !== undefined) {
    d.category = str_(d.category).toUpperCase();
    if (!CATEGORY_ABBR[d.category]) fail_('VALIDATION', 'Nhóm thiết bị không hợp lệ: ' + d.category);
  }
  if (d.cabinet_components !== undefined) {
    d.cabinet_components = d.cabinet_components === null ? '' : (typeof d.cabinet_components === 'string' ? d.cabinet_components : JSON.stringify(d.cabinet_components));
  }
  if (d.total_bulbs !== undefined) d.total_bulbs = d.total_bulbs === null || d.total_bulbs === '' ? '' : toNum_(d.total_bulbs);
  if (d.quantity !== undefined) d.quantity = toNum_(d.quantity) || 1;
  if (d.commissioned_date !== undefined) d.commissioned_date = isYmd_(d.commissioned_date) ? d.commissioned_date : '';
  if (d.expiry_date !== undefined) d.expiry_date = isYmd_(d.expiry_date) ? d.expiry_date : '';
  if (d.last_recharge_date !== undefined) d.last_recharge_date = isYmd_(d.last_recharge_date) ? d.last_recharge_date : '';
  var textFields = ['device_code', 'device_name', 'duty_position', 'sub_zone', 'elevation_section', 'room_corridor', 'location_detail', 'specifications', 'origin_country', 'inspection_stamp_no', 'coordination_note'];
  for (var t = 0; t < textFields.length; t++) {
    if (d[textFields[t]] !== undefined) d[textFields[t]] = str_(d[textFields[t]]);
  }
  return d;
}

/* ---------------- ACTION: upsertDevice ---------------- */
function upsertDevice_(payload, ctx) {
  return withLock_(function () {
    var cfg = getConfigMap_();
    var src = payload.device && typeof payload.device === 'object' ? payload.device : {};
    var all = readTable_('Devices');
    var now = nowIso_();
    var idx = -1;
    if (src.id) {
      for (var i = 0; i < all.length; i++) if (String(all[i].id) === String(src.id)) { idx = i; break; }
    }

    if (idx < 0) {
      // ----- TẠO MỚI (vị trí mới) -----
      var d = normalizeDevicePayload_(src, true);
      if (!d.duty_position) fail_('VALIDATION', 'Thiếu vị trí trực (duty_position).');
      if (!d.sub_zone) fail_('VALIDATION', 'Thiếu khu vực (sub_zone).');
      if (!d.category) fail_('VALIDATION', 'Thiếu nhóm thiết bị (category).');
      if (!d.device_name) fail_('VALIDATION', 'Thiếu tên/loại thiết bị (device_name).');
      if (!d.device_code) fail_('VALIDATION', 'Thiếu mã hiệu (device_code).');
      var room = str_(d.room_corridor).toLowerCase();
      var loc = str_(d.location_detail).toLowerCase();
      for (var a = 0; a < all.length; a++) {
        var x = all[a];
        if (str_(x.decommissioned_at)) continue;
        if (x.sub_zone === d.sub_zone && x.category === d.category &&
            str_(x.room_corridor).toLowerCase() === room && str_(x.location_detail).toLowerCase() === loc) {
          fail_('DUPLICATE', 'Vị trí này đã có tem QR (' + x.qr_code_id + '). Hãy dùng chức năng "Thay mới / Nạp sạc" thay vì tạo mới.');
        }
        if (x.sub_zone === d.sub_zone && str_(x.device_code).toUpperCase() === d.device_code.toUpperCase()) {
          fail_('DUPLICATE', 'Mã hiệu ' + d.device_code + ' đã tồn tại trong khu vực ' + d.sub_zone + ' (mã QR ' + x.qr_code_id + ').');
        }
      }
      var qr = str_(src.qr_code_id).toUpperCase();
      var qrTaken = false;
      if (qr) {
        for (var b = 0; b < all.length; b++) if (str_(all[b].qr_code_id).toUpperCase() === qr) { qrTaken = true; break; }
      }
      if (!qr || qrTaken) qr = nextQrCode_(all, d.sub_zone, d.category);

      var device = {
        id: newId_(),
        tenant_id: cfg.tenant_id || '',
        qr_code_id: qr,
        stt_excel: src.stt_excel !== undefined ? toNum_(src.stt_excel) : '',
        duty_position: d.duty_position,
        sub_zone: d.sub_zone,
        category: d.category,
        elevation_section: d.elevation_section || '',
        room_corridor: d.room_corridor || '',
        location_detail: d.location_detail || '',
        device_code: d.device_code,
        device_name: d.device_name,
        specifications: d.specifications || '',
        origin_country: d.origin_country || '',
        commissioned_date: d.commissioned_date || '',
        inspection_stamp_no: d.inspection_stamp_no || '',
        cabinet_components: d.cabinet_components || '',
        total_bulbs: d.total_bulbs === undefined ? '' : d.total_bulbs,
        coordination_note: d.coordination_note || '',
        quantity: d.quantity || 1,
        last_recharge_date: d.last_recharge_date || '',
        expiry_date: d.expiry_date || '',
        decommissioned_reason: '',
        decommissioned_at: '',
        last_inspected_at: '',
        last_inspected_by: '',
        last_inspection_month: '',
        last_inspection_result: 'UNCHECKED',
        last_note: '',
        created_at: now,
        updated_at: now
      };
      appendRow_('Devices', device);
      audit_('DEVICE', device.id, 'CREATE_DEVICE', ctx.user, str_(payload.reason), { qr_code_id: { old: '', new: qr }, device_code: { old: '', new: device.device_code } }, cfg.tenant_id);
      return { device: deviceOut_(device, 'ACTIVE', false, '', false), created: true };
    }

    // ----- CẬP NHẬT -----
    var existing = all[idx];
    var upd = normalizeDevicePayload_(src, false);
    var changedFields = [];
    var masterChanged = [];
    var changes = {};
    for (var k = 0; k < DEVICE_EDITABLE_FIELDS.length; k++) {
      var f = DEVICE_EDITABLE_FIELDS[k];
      if (upd[f] === undefined) continue;
      var oldV = existing[f] === undefined || existing[f] === null ? '' : existing[f];
      var newV = upd[f];
      var oldCmp = (f === 'cabinet_components') ? JSON.stringify(parseJson_(oldV, null)) : String(oldV);
      var newCmp = (f === 'cabinet_components') ? JSON.stringify(parseJson_(newV, null)) : String(newV);
      if (oldCmp === newCmp) continue;
      changedFields.push(f);
      if (MASTER_FIELDS.indexOf(f) >= 0) masterChanged.push(f);
      changes[f] = { old: oldCmp, new: newCmp };
      existing[f] = newV;
    }
    if (!changedFields.length) {
      var latest0 = latestOfficialMap_(readTable_('Inspections'))[existing.id];
      return { device: deviceOut_(existing, computeStatus_(existing, latest0 ? latest0.rec : null, todayVn_(), getExpiryWarningDays_()), false, '', false), updated: false, unchanged: true };
    }
    if (masterChanged.length) {
      requireAdminPin_(payload.admin_pin);
    }
    existing.updated_at = now;
    writeRow_('Devices', existing._row, existing);
    var action = masterChanged.length ? 'EDIT_MASTER_INFO' : 'EDIT_INFO';
    audit_('DEVICE', existing.id, action, ctx.user, str_(payload.reason), changes, cfg.tenant_id);
    var latest1 = latestOfficialMap_(readTable_('Inspections'))[existing.id];
    return { device: deviceOut_(existing, computeStatus_(existing, latest1 ? latest1.rec : null, todayVn_(), getExpiryWarningDays_()), false, '', false), updated: true, master_changed: masterChanged.length > 0 };
  });
}

/* ---------------- ACTION: decommissionDevice / restoreDevice ---------------- */
function decommissionDevice_(payload, ctx) {
  return withLock_(function () {
    var cfg = getConfigMap_();
    var all = readTable_('Devices');
    var device = null;
    for (var i = 0; i < all.length; i++) if (String(all[i].id) === String(payload.device_id)) { device = all[i]; break; }
    if (!device) fail_('NOT_FOUND', 'Không tìm thấy thiết bị.');
    if (str_(device.decommissioned_at)) return { ok: true, already: true };
    var reason = str_(payload.reason);
    if (!reason) fail_('VALIDATION', 'Cần nhập lý do thu hồi.');
    device.decommissioned_at = nowIso_();
    device.decommissioned_reason = reason;
    device.updated_at = nowIso_();
    writeRow_('Devices', device._row, device);
    audit_('DEVICE', device.id, 'DECOMMISSION', ctx.user, reason, { decommissioned_at: { old: '', new: device.decommissioned_at } }, cfg.tenant_id);
    return { ok: true, device_id: device.id, qr_code_id: device.qr_code_id };
  });
}

function restoreDevice_(payload, ctx) {
  return withLock_(function () {
    var cfg = getConfigMap_();
    var all = readTable_('Devices');
    var device = null;
    for (var i = 0; i < all.length; i++) if (String(all[i].id) === String(payload.device_id)) { device = all[i]; break; }
    if (!device) fail_('NOT_FOUND', 'Không tìm thấy thiết bị.');
    if (!str_(device.decommissioned_at)) return { ok: true, already: true };
    device.decommissioned_at = '';
    device.decommissioned_reason = '';
    device.updated_at = nowIso_();
    writeRow_('Devices', device._row, device);
    audit_('DEVICE', device.id, 'RESTORE', ctx.user, str_(payload.reason) || 'Khôi phục thiết bị', { decommissioned_at: { old: 'đã thu hồi', new: '' } }, cfg.tenant_id);
    return { ok: true, device_id: device.id, qr_code_id: device.qr_code_id };
  });
}

/* ---------------- ACTION: replaceDevice ---------------- */
function replaceDevice_(payload, ctx) {
  return withLock_(function () {
    var cfg = getConfigMap_();
    var actionType = str_(payload.action_type).toUpperCase();
    if (actionType !== 'NEW_REPLACEMENT' && actionType !== 'RECHARGE_MAINTENANCE') fail_('VALIDATION', 'action_type phải là NEW_REPLACEMENT hoặc RECHARGE_MAINTENANCE.');
    var all = readTable_('Devices');
    var device = null;
    for (var i = 0; i < all.length; i++) if (String(all[i].id) === String(payload.device_id)) { device = all[i]; break; }
    if (!device) fail_('NOT_FOUND', 'Không tìm thấy thiết bị.');
    if (str_(device.decommissioned_at)) fail_('VALIDATION', 'Thiết bị đã thu hồi, không thể thay mới/nạp sạc.');

    var repId = str_(payload.id) || newId_();
    var reps = readTable_('Replacements');
    for (var r = 0; r < reps.length; r++) {
      if (String(reps[r].id) === repId) return { id: repId, device_id: device.id, qr_code_id: device.qr_code_id, duplicate: true };
    }

    var oldSnap = {};
    for (var s = 0; s < SPEC_FIELDS.length; s++) oldSnap[SPEC_FIELDS[s]] = device[SPEC_FIELDS[s]] === undefined ? '' : device[SPEC_FIELDS[s]];

    var newFields = normalizeDevicePayload_(payload.new_fields && typeof payload.new_fields === 'object' ? payload.new_fields : {}, false);
    var changes = {};
    var applyKeys = Object.keys(newFields);
    for (var k = 0; k < applyKeys.length; k++) {
      var f = applyKeys[k];
      if (MASTER_FIELDS.indexOf(f) >= 0) continue; // giữ nguyên định danh gốc khi thay mới/nạp sạc
      var oldV = device[f] === undefined || device[f] === null ? '' : device[f];
      var newV = newFields[f];
      var oldCmp = f === 'cabinet_components' ? JSON.stringify(parseJson_(oldV, null)) : String(oldV);
      var newCmp = f === 'cabinet_components' ? JSON.stringify(parseJson_(newV, null)) : String(newV);
      if (oldCmp === newCmp) continue;
      changes[f] = { old: oldCmp, new: newCmp };
      device[f] = newV;
    }
    var now = nowIso_();
    device.updated_at = now;
    writeRow_('Devices', device._row, device);

    var newSnap = {};
    for (var s2 = 0; s2 < SPEC_FIELDS.length; s2++) newSnap[SPEC_FIELDS[s2]] = device[SPEC_FIELDS[s2]] === undefined ? '' : device[SPEC_FIELDS[s2]];

    var evidence = payload.evidence_images ? (typeof payload.evidence_images === 'string' ? payload.evidence_images : JSON.stringify(payload.evidence_images)) : '';
    var record = {
      id: repId,
      tenant_id: cfg.tenant_id || '',
      device_id: device.id,
      qr_code_id: device.qr_code_id,
      replaced_at: now,
      confirmed_by_id: ctx.user.id,
      confirmed_by_name: str_(payload.confirmed_by_name) || ctx.user.full_name,
      action_type: actionType,
      old_specs_snapshot: JSON.stringify(oldSnap),
      new_specs_snapshot: JSON.stringify(newSnap),
      reason: str_(payload.reason),
      evidence_images: evidence,
      synced_at_server: now
    };
    appendRow_('Replacements', record);
    audit_('DEVICE', device.id, actionType, ctx.user, str_(payload.reason), changes, cfg.tenant_id);
    return { id: repId, device_id: device.id, qr_code_id: device.qr_code_id, duplicate: false, replaced_at: now };
  });
}

// ======================== Inspections.gs ========================
/**
 * Inspections.gs — Lưu bản ghi kiểm tra (idempotent theo id), upload ảnh minh chứng, đính chính (void).
 */
function validateChecklist_(category, details) {
  var required = getChecklist_(category);
  if (!required) fail_('VALIDATION', 'Nhóm thiết bị không có checklist: ' + category);
  if (!details || Object.prototype.toString.call(details) !== '[object Array]') {
    fail_('VALIDATION', 'Thiếu checklist_details.');
  }
  var map = {};
  for (var i = 0; i < details.length; i++) {
    var it = details[i];
    if (!it) continue;
    map[str_(it.item_code)] = str_(it.status).toUpperCase();
  }
  var out = [];
  for (var k = 0; k < required.length; k++) {
    var code = required[k].code;
    var st = map[code];
    if (st !== 'PASS' && st !== 'FAIL') fail_('VALIDATION', 'Chưa chọn Đạt/Không đạt cho hạng mục ' + code + '.');
    out.push({ item_code: code, item_label: required[k].label, status: st });
  }
  return out;
}

/** Cập nhật các cột last_* trên Devices từ bản ghi chính thức mới nhất (không voided). */
function refreshDeviceLastFromOfficial_(device, inspections, now) {
  var latest = null;
  var latestT = -1;
  for (var i = 0; i < inspections.length; i++) {
    var r = inspections[i];
    if (String(r.device_id) !== String(device.id)) continue;
    if (toBool_(r.voided)) continue;
    var t = timeOf_(r.captured_at_device);
    if (t > latestT) { latestT = t; latest = r; }
  }
  if (latest) {
    device.last_inspected_at = latest.captured_at_device;
    device.last_inspected_by = latest.inspector_name || '';
    device.last_inspection_month = latest.inspection_month || '';
    device.last_inspection_result = latest.result || 'UNCHECKED';
    var note = latest.note || '';
    if (toBool_(latest.yellow_gauge_note)) note = note ? ('Vàng - Đạt; ' + note) : 'Vàng - Đạt';
    device.last_note = note;
  } else {
    device.last_inspected_at = '';
    device.last_inspected_by = '';
    device.last_inspection_month = '';
    device.last_inspection_result = 'UNCHECKED';
    device.last_note = '';
  }
  device.updated_at = now || nowIso_();
}

/* ---------------- ACTION: submitInspection ---------------- */
function submitInspection_(payload, ctx) {
  return withLock_(function () {
    var cfg = getConfigMap_();
    var id = str_(payload.id);
    if (!id) fail_('VALIDATION', 'Thiếu id bản ghi (UUID do app sinh).');
    var deviceId = str_(payload.device_id);
    if (!deviceId) fail_('VALIDATION', 'Thiếu device_id.');

    var inspections = readTable_('Inspections');
    for (var i = 0; i < inspections.length; i++) {
      if (String(inspections[i].id) === id) return { id: id, duplicate: true };
    }

    var devices = readTable_('Devices');
    var device = null;
    for (var d = 0; d < devices.length; d++) if (String(devices[d].id) === deviceId) { device = devices[d]; break; }
    if (!device) fail_('NOT_FOUND', 'Không tìm thấy thiết bị.');
    if (str_(device.decommissioned_at)) fail_('VALIDATION', 'Thiết bị đã thu hồi — ngừng sử dụng, không thể kiểm tra.');

    var category = device.category;
    var checklist = validateChecklist_(category, payload.checklist_details);

    var captured = parseDate_(payload.captured_at_device);
    if (!captured) fail_('VALIDATION', 'captured_at_device không hợp lệ.');
    var capturedIso = toIso_(captured);
    var inspectionMonth = vnPeriodOf_(captured); // server tự đặt: kỳ 15/MM – 14/MM+1

    // CSSC: tổng/đạt/không đạt
    var csscTotal = null, csscPassed = null, csscFailed = null;
    if (category === 'CHIEU_SANG_SU_CO') {
      csscTotal = toNum_(payload.cssc_total_bulbs);
      csscPassed = toNum_(payload.cssc_passed_bulbs);
      if (csscTotal === null || csscPassed === null) fail_('VALIDATION', 'Tủ CSSC cần nhập tổng số bóng và số bóng đạt.');
      csscTotal = Math.round(csscTotal); csscPassed = Math.round(csscPassed);
      if (csscTotal < 0 || csscPassed < 0 || csscPassed > csscTotal) fail_('VALIDATION', 'Số bóng đạt phải nằm trong khoảng 0..tổng số bóng.');
      csscFailed = csscTotal - csscPassed;
    }

    var anyItemFail = false;
    for (var c = 0; c < checklist.length; c++) if (checklist[c].status === 'FAIL') anyItemFail = true;
    var expectedResult = (anyItemFail || (csscFailed !== null && csscFailed > 0)) ? 'FAIL' : 'PASS';
    var givenResult = str_(payload.result).toUpperCase();
    if (givenResult !== expectedResult) {
      fail_('VALIDATION', 'Kết quả gửi lên (' + givenResult + ') không khớp checklist (phải là ' + expectedResult + ').');
    }

    var evidence = payload.evidence_images;
    if (typeof evidence === 'string') evidence = parseJson_(evidence, []);
    if (!evidence || Object.prototype.toString.call(evidence) !== '[object Array]') evidence = [];
    if (expectedResult === 'FAIL') {
      var hasImg = false;
      for (var e = 0; e < evidence.length; e++) {
        if (evidence[e] && (str_(evidence[e].drive_file_id) || str_(evidence[e].url))) { hasImg = true; break; }
      }
      if (!hasImg) fail_('VALIDATION', 'Kết quả Không đạt bắt buộc có ít nhất 1 ảnh minh chứng đã tải lên.');
    }

    // Lệch đồng hồ ±60 phút
    var now = new Date();
    var skewMin = Math.abs(now.getTime() - captured.getTime()) / 60000;
    var clockWarning = skewMin > 60;

    var record = {
      id: id,
      tenant_id: cfg.tenant_id || '',
      device_id: device.id,
      qr_code_id: device.qr_code_id,
      duty_position: device.duty_position,
      sub_zone: device.sub_zone,
      category: category,
      inspection_month: inspectionMonth,
      captured_at_device: capturedIso,
      synced_at_server: toIso_(now),
      inspector_id: ctx.user.id,
      inspector_name: ctx.user.full_name,
      result: expectedResult,
      checklist_details: JSON.stringify(checklist),
      measured_weight_kg: toNum_(payload.measured_weight_kg) === null ? '' : toNum_(payload.measured_weight_kg),
      yellow_gauge_note: toBool_(payload.yellow_gauge_note),
      cssc_total_bulbs: csscTotal === null ? '' : csscTotal,
      cssc_passed_bulbs: csscPassed === null ? '' : csscPassed,
      cssc_failed_bulbs: csscFailed === null ? '' : csscFailed,
      note: str_(payload.note),
      evidence_images: JSON.stringify(evidence),
      paper_card_signed: toBool_(payload.paper_card_signed),
      need_refill: toBool_(payload.need_refill) && (category === 'BINH_CHUA_CHAY' || category === 'TRANG_THIET_BI_CA_NHAN'),
      voided: false,
      void_reason: '',
      voided_by: '',
      voided_at: ''
    };
    appendRow_('Inspections', record);
    inspections.push(record);

    // CSSC đổi tổng số bóng -> cập nhật Devices.total_bulbs
    if (category === 'CHIEU_SANG_SU_CO' && csscTotal !== null && String(device.total_bulbs) !== String(csscTotal)) {
      device.total_bulbs = csscTotal;
    }
    refreshDeviceLastFromOfficial_(device, inspections, toIso_(now));
    writeRow_('Devices', device._row, device);

    if (clockWarning) {
      audit_('INSPECTION', id, 'CLOCK_SKEW_WARNING', ctx.user, 'Lệch đồng hồ ' + Math.round(skewMin) + ' phút so với giờ máy chủ', null, cfg.tenant_id);
    }
    return { id: id, duplicate: false, inspection_month: inspectionMonth, result: expectedResult, clock_warning: clockWarning };
  });
}

/* ---------------- ACTION: uploadEvidenceImage ---------------- */
function uploadEvidenceImage_(payload, ctx) {
  var recordId = str_(payload.record_id);
  if (!recordId) fail_('VALIDATION', 'Thiếu record_id.');
  var b64 = String(payload.base64_jpeg || '');
  var comma = b64.indexOf(',');
  if (b64.indexOf('data:') === 0 && comma >= 0) b64 = b64.substring(comma + 1);
  b64 = b64.replace(/\s+/g, '');
  if (!b64) fail_('VALIDATION', 'Thiếu dữ liệu ảnh (base64_jpeg).');
  var bytes;
  try { bytes = Utilities.base64Decode(b64); } catch (e) { fail_('VALIDATION', 'Dữ liệu ảnh base64 không hợp lệ.'); }
  if (bytes.length > 400 * 1024) fail_('VALIDATION', 'Ảnh vượt quá dung lượng cho phép (tối đa ~300KB sau nén).');
  if (bytes.length < 100) fail_('VALIDATION', 'Dữ liệu ảnh quá nhỏ.');

  var month = currentMonthVn_();
  if (payload.month && /^\d{4}-\d{2}$/.test(String(payload.month))) month = String(payload.month);
  var folder = getMonthSubfolder_('Anh_Minh_Chung', month);
  var qr = str_(payload.qr_code_id) || 'NA';
  var idx = str_(payload.index) || '1';
  var safe = (qr + '_' + recordId + '_' + idx).replace(/[^A-Za-z0-9_\-]/g, '_');
  var fileName = safe + '.jpg';
  var blob = Utilities.newBlob(bytes, 'image/jpeg', fileName);
  var file = folder.createFile(blob);
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (eShare) { /* chia sẻ link chỉ để xem ảnh minh chứng trong báo cáo */ }
  return {
    drive_file_id: file.getId(),
    url: 'https://drive.google.com/uc?id=' + file.getId(),
    file_name: fileName,
    size_bytes: bytes.length,
    uploaded_at: nowIso_()
  };
}

/* ---------------- ACTION: voidInspection ---------------- */
function voidInspection_(payload, ctx) {
  return withLock_(function () {
    var cfg = getConfigMap_();
    var recordId = str_(payload.record_id);
    var reason = str_(payload.reason);
    if (!recordId) fail_('VALIDATION', 'Thiếu record_id.');
    if (!reason) fail_('VALIDATION', 'Cần nhập lý do đính chính.');

    var inspections = readTable_('Inspections');
    var rec = null;
    for (var i = 0; i < inspections.length; i++) if (String(inspections[i].id) === recordId) { rec = inspections[i]; break; }
    if (!rec) fail_('NOT_FOUND', 'Không tìm thấy bản ghi kiểm tra.');
    if (toBool_(rec.voided)) fail_('VALIDATION', 'Bản ghi này đã được vô hiệu trước đó.');

    rec.voided = true;
    rec.void_reason = reason;
    rec.voided_by = ctx.user.full_name + ' (' + ctx.user.username + ')';
    rec.voided_at = nowIso_();
    writeRow_('Inspections', rec._row, rec);

    // Cập nhật lại last_* của thiết bị theo bản ghi chính thức mới nhất còn lại
    var devices = readTable_('Devices');
    for (var d = 0; d < devices.length; d++) {
      if (String(devices[d].id) === String(rec.device_id)) {
        refreshDeviceLastFromOfficial_(devices[d], inspections);
        writeRow_('Devices', devices[d]._row, devices[d]);
        break;
      }
    }
    audit_('INSPECTION', recordId, 'VOID_INSPECTION', ctx.user, reason, { voided: { old: 'FALSE', new: 'TRUE' } }, cfg.tenant_id);
    return { id: recordId, voided: true };
  });
}

// ======================== Imports.gs ========================
/**
 * Imports.gs — Import thiết bị theo lô (khóa đối chiếu: device_code trong cùng sub_zone),
 * ghi ImportLogs. Chỉ cập nhật thông tin mô tả/hạn dùng — không sửa qr_code_id, không đụng lịch sử kiểm tra.
 */
function importDevices_(payload, ctx) {
  return withLock_(function () {
    var cfg = getConfigMap_();
    var rows = payload.rows;
    if (!rows || Object.prototype.toString.call(rows) !== '[object Array]') fail_('VALIDATION', 'Thiếu danh sách rows.');
    if (rows.length > 5000) fail_('VALIDATION', 'Mỗi lần import tối đa 5000 dòng.');
    var fileName = str_(payload.file_name) || 'import.json';
    var now = nowIso_();

    var devices = readTable_('Devices');
    var byKey = {};
    for (var i = 0; i < devices.length; i++) {
      var key = str_(devices[i].sub_zone).toUpperCase() + '|' + str_(devices[i].device_code).toUpperCase();
      byKey[key] = devices[i];
    }
    var qrUsed = {};
    for (var q = 0; q < devices.length; q++) qrUsed[str_(devices[q].qr_code_id).toUpperCase()] = true;

    var results = [];
    var created = 0, updated = 0, skipped = 0, errors = 0;
    var errorSummary = [];
    var touched = false;

    for (var r = 0; r < rows.length; r++) {
      var row = rows[r] || {};
      var idx = r + 1;
      try {
        var category = str_(row.category).toUpperCase();
        var subZone = str_(row.sub_zone);
        var code = str_(row.device_code);
        if (!CATEGORY_ABBR[category]) fail_('VALIDATION', 'Nhóm thiết bị không hợp lệ: ' + (category || '(trống)'));
        if (!subZone) fail_('VALIDATION', 'Thiếu sub_zone.');
        if (!code) fail_('VALIDATION', 'Thiếu device_code.');
        if (!str_(row.device_name)) fail_('VALIDATION', 'Thiếu device_name.');

        var k = subZone.toUpperCase() + '|' + code.toUpperCase();
        var existing = byKey[k];

        if (existing) {
          if (str_(existing.decommissioned_at)) {
            skipped++;
            results.push({ row: idx, status: 'UNCHANGED', device_code: code, qr_code_id: existing.qr_code_id, message: 'Thiết bị đã thu hồi — bỏ qua' });
            continue;
          }
          var fields = ['device_name', 'location_detail', 'room_corridor', 'elevation_section', 'origin_country', 'commissioned_date', 'expiry_date', 'last_recharge_date', 'inspection_stamp_no', 'specifications', 'cabinet_components', 'total_bulbs', 'coordination_note', 'quantity'];
          var changed = false;
          for (var f = 0; f < fields.length; f++) {
            var field = fields[f];
            if (row[field] === undefined) continue;
            var newV = row[field];
            if (newV === null) newV = '';
            if (field === 'cabinet_components') newV = newV === '' ? '' : (typeof newV === 'string' ? newV : JSON.stringify(newV));
            if (field === 'total_bulbs' || field === 'quantity') newV = newV === '' ? '' : toNum_(newV);
            if (field === 'commissioned_date' || field === 'expiry_date' || field === 'last_recharge_date') newV = isYmd_(newV) ? newV : '';
            var oldV = existing[field] === undefined || existing[field] === null ? '' : existing[field];
            var oldCmp = field === 'cabinet_components' ? JSON.stringify(parseJson_(oldV, null)) : String(oldV);
            var newCmp = field === 'cabinet_components' ? JSON.stringify(parseJson_(newV, null)) : String(newV);
            if (oldCmp !== newCmp) { existing[field] = newV; changed = true; }
          }
          if (changed) {
            existing.updated_at = now;
            updated++; touched = true;
            results.push({ row: idx, status: 'UPDATED', device_code: code, qr_code_id: existing.qr_code_id });
          } else {
            skipped++;
            results.push({ row: idx, status: 'UNCHANGED', device_code: code, qr_code_id: existing.qr_code_id });
          }
          continue;
        }

        // Tạo mới
        var qr = str_(row.qr_code_id).toUpperCase();
        if (!qr || qrUsed[qr]) {
          qr = nextQrCode_(devices, subZone, category);
        }
        var dev = {
          id: str_(row.id) || newId_(),
          tenant_id: cfg.tenant_id || '',
          qr_code_id: qr,
          stt_excel: row.stt_excel !== undefined ? toNum_(row.stt_excel) : '',
          duty_position: str_(row.duty_position) || subZone,
          sub_zone: subZone,
          category: category,
          elevation_section: str_(row.elevation_section),
          room_corridor: str_(row.room_corridor),
          location_detail: str_(row.location_detail),
          device_code: code,
          device_name: str_(row.device_name),
          specifications: str_(row.specifications),
          origin_country: str_(row.origin_country),
          commissioned_date: isYmd_(row.commissioned_date) ? row.commissioned_date : '',
          inspection_stamp_no: str_(row.inspection_stamp_no),
          cabinet_components: row.cabinet_components ? (typeof row.cabinet_components === 'string' ? row.cabinet_components : JSON.stringify(row.cabinet_components)) : '',
          total_bulbs: row.total_bulbs === undefined || row.total_bulbs === null || row.total_bulbs === '' ? '' : toNum_(row.total_bulbs),
          coordination_note: str_(row.coordination_note),
          quantity: toNum_(row.quantity) || 1,
          last_recharge_date: isYmd_(row.last_recharge_date) ? row.last_recharge_date : '',
          expiry_date: isYmd_(row.expiry_date) ? row.expiry_date : '',
          decommissioned_reason: '',
          decommissioned_at: '',
          last_inspected_at: '',
          last_inspected_by: '',
          last_inspection_month: '',
          last_inspection_result: 'UNCHECKED',
          last_note: '',
          created_at: now,
          updated_at: now
        };
        devices.push(dev);
        byKey[k] = dev;
        qrUsed[qr.toUpperCase()] = true;
        created++; touched = true;
        results.push({ row: idx, status: 'CREATED', device_code: code, qr_code_id: qr });
      } catch (rowErr) {
        errors++;
        var msg = rowErr && rowErr.message ? rowErr.message : String(rowErr);
        results.push({ row: idx, status: 'ERROR', device_code: str_(row.device_code), message: msg });
        if (errorSummary.length < 100) errorSummary.push({ row: idx, device_code: str_(row.device_code), message: msg });
      }
    }

    if (touched) rewriteTable_('Devices', devices);

    var status = errors === 0 ? 'SUCCESS' : ((created + updated) > 0 ? 'PARTIAL' : 'FAILED');
    var logId = newId_();
    appendRow_('ImportLogs', {
      id: logId,
      created_at: now,
      actor_id: ctx.user.id,
      actor_name: ctx.user.full_name,
      file_name: fileName,
      total_rows: rows.length,
      created_count: created,
      updated_count: updated,
      skipped_count: skipped,
      error_count: errors,
      error_summary: JSON.stringify(errorSummary),
      status: status
    });
    audit_('IMPORT_EXPORT', logId, 'IMPORT_DEVICES', ctx.user, 'Import ' + fileName + ' (' + rows.length + ' dòng)',
      { created: { old: '', new: created }, updated: { old: '', new: updated }, skipped: { old: '', new: skipped }, errors: { old: '', new: errors } }, cfg.tenant_id);

    return {
      import_id: logId,
      file_name: fileName,
      total_rows: rows.length,
      created_count: created,
      updated_count: updated,
      skipped_count: skipped,
      error_count: errors,
      status: status,
      results: results
    };
  });
}

// ======================== Reports.gs ========================
/**
 * Reports.gs — Xuất báo cáo .xlsx vào Drive BaoCao/YYYY-MM/ (1 file, phân tách theo vị trí trực),
 * gồm Sổ theo dõi PCCC, Báo cáo tổng hợp biến động và Bảng đề xuất vật tư.
 */
var REPORT_COLS = 21; // 9 cột thông tin + 12 tháng
var FOOTER_TEXT = 'Phát triển bởi huunn';

function monthLabel_(m) { return m < 10 ? '0' + m : String(m); }

function safeSheetName_(name, used) {
  var n = String(name || 'Sheet').replace(/[\[\]\*\/\\\?:]/g, ' ').trim();
  if (n.length > 31) n = n.substring(0, 31);
  if (!n) n = 'Sheet';
  var base = n; var i = 2;
  while (used[n]) { var suffix = ' (' + i + ')'; n = base.substring(0, 31 - suffix.length) + suffix; i++; }
  used[n] = true;
  return n;
}

function newTempSpreadsheet_(title) {
  var ss = SpreadsheetApp.create(title);
  return ss;
}

function writeSheetGrid_(sh, rows, opts) {
  if (!rows.length) return;
  var cols = 0;
  for (var i = 0; i < rows.length; i++) if (rows[i].length > cols) cols = rows[i].length;
  var grid = [];
  for (var r = 0; r < rows.length; r++) {
    var row = rows[r].slice();
    while (row.length < cols) row.push('');
    grid.push(row);
  }
  sh.getRange(1, 1, grid.length, cols).setValues(grid);
  sh.getRange(1, 1, grid.length, cols).setWrap(true).setVerticalAlignment('top');
  opts = opts || {};
  if (opts.titleRows) {
    for (var t = 0; t < opts.titleRows.length; t++) {
      var tr = opts.titleRows[t];
      sh.getRange(tr.row, 1, 1, cols).setFontWeight(tr.bold ? 'bold' : 'normal').setFontSize(tr.size || 11);
    }
  }
  if (opts.widths) {
    for (var c = 0; c < opts.widths.length; c++) sh.setColumnWidth(c + 1, opts.widths[c]);
  }
  if (opts.footerRow) {
    sh.getRange(opts.footerRow, 1).setFontStyle('italic').setFontColor('#64748B').setFontSize(9);
  }
  if (opts.freezeRow) sh.setFrozenRows(opts.freezeRow);
}

function exportSpreadsheetToXlsx_(ss, fileName) {
  var url = 'https://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?format=xlsx';
  var res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) fail_('SERVER_ERROR', 'Không xuất được file .xlsx (HTTP ' + res.getResponseCode() + ').');
  var blob = res.getBlob().setName(fileName);
  return blob;
}

function inspectionMonthCell_(rec, category) {
  if (!rec) return '';
  if (category === 'CHIEU_SANG_SU_CO') {
    var t = rec.cssc_total_bulbs, p = rec.cssc_passed_bulbs, f = rec.cssc_failed_bulbs;
    if (rec.result === 'FAIL') return 'Không đạt (' + p + '/' + t + ')';
    return 'Đạt (' + p + '/' + t + ')';
  }
  if (rec.result === 'FAIL') {
    var note = str_(rec.note);
    if (note.length > 160) note = note.substring(0, 157) + '...';
    return 'Không đạt' + (note ? ': ' + note : '');
  }
  return toBool_(rec.yellow_gauge_note) ? 'Vàng - Đạt' : 'Xanh - Đạt';
}

function componentsText_(device) {
  var arr = parseJson_(device.cabinet_components, null);
  if (!arr || !arr.length) return '';
  var parts = [];
  for (var i = 0; i < arr.length; i++) {
    var c = arr[i];
    var q = toNum_(c.quantity);
    parts.push((c.name || '') + (q && q > 1 ? ' x' + q : ''));
  }
  return parts.join(', ');
}

function categoryDevicesSorted_(list) {
  var out = list.slice();
  out.sort(function (a, b) { return String(a.qr_code_id).localeCompare(String(b.qr_code_id)); });
  return out;
}

/** Sinh grid cho 1 sheet sổ theo dõi của 1 vị trí trực (hoặc khu vực con). */
function buildTrackerGrid_(ctx, devices, titleLabel, periodYear) {
  var rows = [];
  var org = ctx.org;
  var cols = REPORT_COLS;
  function blank() { var r = []; for (var i = 0; i < cols; i++) r.push(''); return r; }
  var r1 = blank(); r1[0] = (org || '').toUpperCase(); rows.push(r1);
  var r2 = blank(); r2[0] = 'BẢNG THỐNG KÊ, THEO DÕI PHƯƠNG TIỆN PCCC'; rows.push(r2);
  var r3 = blank(); r3[0] = 'Vị trí trực: ' + titleLabel + '  —  Năm ' + periodYear; rows.push(r3);
  var r4 = blank(); r4[0] = 'Kỳ báo cáo: ' + ctx.period + '  —  Xuất ngày: ' + ctx.exportedAtText + '  —  Đơn vị: ' + (ctx.dept || ''); rows.push(r4);
  rows.push(blank());
  var header = ['TT', 'Loại phương tiện', 'Mã hiệu', 'Ngày đưa vào SD', 'Nước SX', 'VT đặt (phòng, hành lang)', 'Vị trí đặt', 'Thiết bị trong tủ', 'Mã QR'];
  for (var m = 1; m <= 12; m++) header.push('T' + m);
  rows.push(header);
  var headerRow = rows.length;

  var categories = scopeCategories_(ctx.scope);
  var tt = 0;
  for (var ci = 0; ci < categories.length; ci++) {
    var cat = categories[ci];
    var catDevs = [];
    for (var i = 0; i < devices.length; i++) if (devices[i].category === cat) catDevs.push(devices[i]);
    if (!catDevs.length) continue;
    catDevs = categoryDevicesSorted_(catDevs);

    var catRow = blank(); catRow[0] = CATEGORY_LABELS[cat].toUpperCase(); rows.push(catRow);

    // Gom theo elevation_section (giữ thứ tự xuất hiện)
    var sections = [];
    var secMap = {};
    for (var s = 0; s < catDevs.length; s++) {
      var sec = str_(catDevs[s].elevation_section);
      if (!secMap[sec]) { secMap[sec] = []; sections.push(sec); }
      secMap[sec].push(catDevs[s]);
    }

    for (var si = 0; si < sections.length; si++) {
      var secName = sections[si];
      if (secName) { var secRow = blank(); secRow[0] = secName; rows.push(secRow); }
      var list = secMap[secName];
      for (var d = 0; d < list.length; d++) {
        var dev = list[d];
        var monthCells = [];
        for (var mo = 1; mo <= 12; mo++) {
          var key = dev.id + '|' + periodYear + '-' + monthLabel_(mo);
          var rec = ctx.officialByDeviceMonth[key] || null;
          monthCells.push(rec ? inspectionMonthCell_(rec, dev.category) : '');
        }
        if (cat === 'CHIEU_SANG_SU_CO') {
          var blocks = ['Tổng số bóng', 'Số bóng đạt', 'Số bóng không đạt'];
          for (var b = 0; b < 3; b++) {
            var br = blank();
            if (b === 0) {
              tt++;
              br[0] = tt; br[1] = dev.device_name || 'Hệ thống chiếu sáng sự cố'; br[2] = dev.device_code || '';
              br[3] = dev.commissioned_date || ''; br[4] = dev.origin_country || ''; br[5] = dev.room_corridor || '';
              br[6] = dev.location_detail || ''; br[7] = blocks[b]; br[8] = dev.qr_code_id;
            } else {
              br[7] = blocks[b]; br[8] = dev.qr_code_id;
            }
            for (var mo2 = 1; mo2 <= 12; mo2++) {
              var key2 = dev.id + '|' + periodYear + '-' + monthLabel_(mo2);
              var rec2 = ctx.officialByDeviceMonth[key2] || null;
              if (rec2) {
                if (b === 0) br[8 + mo2] = rec2.cssc_total_bulbs === '' ? '' : toNum_(rec2.cssc_total_bulbs);
                if (b === 1) br[8 + mo2] = rec2.cssc_passed_bulbs === '' ? '' : toNum_(rec2.cssc_passed_bulbs);
                if (b === 2) br[8 + mo2] = rec2.cssc_failed_bulbs === '' ? '' : toNum_(rec2.cssc_failed_bulbs);
              }
            }
            rows.push(br);
          }
        } else {
          tt++;
          var row = blank();
          row[0] = tt;
          row[1] = dev.device_name || '';
          row[2] = dev.device_code || '';
          row[3] = dev.commissioned_date || '';
          row[4] = dev.origin_country || '';
          row[5] = dev.room_corridor || '';
          row[6] = dev.location_detail || '';
          row[7] = componentsText_(dev);
          row[8] = dev.qr_code_id;
          for (var mc = 0; mc < 12; mc++) row[9 + mc] = monthCells[mc];
          rows.push(row);
        }
      }
    }
  }

  rows.push(blank());
  var footer = blank(); footer[0] = FOOTER_TEXT; rows.push(footer);
  return {
    rows: rows,
    headerRow: headerRow,
    titleRows: [{ row: 1, bold: true }, { row: 2, bold: true, size: 13 }, { row: headerRow, bold: true }],
    footerRow: rows.length,
    widths: [45, 160, 110, 90, 70, 110, 220, 180, 110]
  };
}

function scopeCategories_(scope) {
  if (scope && scope.categories && scope.categories.length) {
    var out = [];
    for (var i = 0; i < CATEGORY_ORDER.length; i++) if (scope.categories.indexOf(CATEGORY_ORDER[i]) >= 0) out.push(CATEGORY_ORDER[i]);
    return out;
  }
  return CATEGORY_ORDER.slice();
}

function summaryHeader_(ctx, title, headers, widths) {
  var rows = [];
  function rowOf(vals) { var r = []; for (var i = 0; i < headers.length; i++) r.push(vals[i] === undefined ? '' : vals[i]); return r; }
  rows.push(rowOf([(ctx.org || '').toUpperCase()]));
  rows.push(rowOf([title]));
  rows.push(rowOf(['Kỳ: ' + ctx.period + '  —  Xuất ngày: ' + ctx.exportedAtText]));
  rows.push(rowOf([]));
  rows.push(rowOf(headers));
  return rows;
}

function finishSummaryGrid_(rows, headerRow, widths) {
  rows.push([]);
  rows.push([FOOTER_TEXT]);
  return {
    rows: rows,
    titleRows: [{ row: 1, bold: true }, { row: 2, bold: true, size: 13 }, { row: headerRow, bold: true }],
    footerRow: rows.length,
    widths: widths
  };
}

function buildFailGrid_(ctx) {
  var headers = ['STT', 'Vị trí trực', 'Khu vực', 'Mã QR', 'Mã hiệu', 'Tên thiết bị', 'Vị trí đặt', 'Kỳ', 'Ngày kiểm tra', 'Người kiểm tra', 'Lỗi / Ghi chú', 'Ảnh minh chứng'];
  var rows = summaryHeader_(ctx, 'DANH SÁCH THIẾT BỊ KHÔNG ĐẠT TRONG KỲ', headers, [45, 90, 70, 110, 110, 160, 220, 70, 140, 130, 260, 260]);
  var n = 0;
  for (var i = 0; i < ctx.devices.length; i++) {
    var dev = ctx.devices[i];
    var rec = ctx.officialPeriodByDevice[dev.id];
    if (!rec || rec.result !== 'FAIL') continue;
    n++;
    var imgs = parseJson_(rec.evidence_images, []);
    var links = [];
    for (var k = 0; k < imgs.length; k++) if (imgs[k].url) links.push(imgs[k].url);
    rows.push([n, dutyNameOf_(dev.duty_position), subZoneNameOf_(dev.sub_zone), dev.qr_code_id, dev.device_code, dev.device_name, (dev.room_corridor ? dev.room_corridor + ' — ' : '') + (dev.location_detail || ''), rec.inspection_month, formatDateTimeVn_(rec.captured_at_device), rec.inspector_name, rec.note || '', links.join('\n')]);
  }
  return finishSummaryGrid_(rows, 5, [45, 90, 70, 110, 110, 160, 220, 70, 140, 130, 260, 260]);
}

function buildUninspectedGrid_(ctx) {
  var headers = ['STT', 'Vị trí trực', 'Khu vực', 'Mã QR', 'Mã hiệu', 'Tên thiết bị', 'Vị trí đặt', 'Trạng thái hiện tại'];
  var rows = summaryHeader_(ctx, 'DANH SÁCH THIẾT BỊ CHƯA KIỂM TRA TRONG KỲ', headers, [45, 90, 70, 110, 110, 160, 240, 140]);
  var n = 0;
  for (var i = 0; i < ctx.devices.length; i++) {
    var dev = ctx.devices[i];
    if (str_(dev.decommissioned_at)) continue;
    if (ctx.officialPeriodByDevice[dev.id]) continue;
    n++;
    var status = ctx.statusByDevice[dev.id] || '';
    rows.push([n, dutyNameOf_(dev.duty_position), subZoneNameOf_(dev.sub_zone), dev.qr_code_id, dev.device_code, dev.device_name, (dev.room_corridor ? dev.room_corridor + ' — ' : '') + (dev.location_detail || ''), statusLabelVn_(status)]);
  }
  return finishSummaryGrid_(rows, 5, [45, 90, 70, 110, 110, 160, 240, 140]);
}

function statusLabelVn_(s) {
  return { ACTIVE: 'Đang hoạt động', EXPIRING_SOON: 'Sắp hết hạn', EXPIRED: 'Hết hạn', DEFECTIVE: 'Không đạt / Cần sửa chữa', DECOMMISSIONED: 'Đã thu hồi' }[s] || s || '';
}

function buildChangesGrid_(ctx) {
  var headers = ['STT', 'Ngày', 'Loại thao tác', 'Mã QR / Đối tượng', 'Thiết bị / Mô tả', 'Nội dung thay đổi', 'Người thực hiện', 'Lý do'];
  var rows = summaryHeader_(ctx, 'BIẾN ĐỘNG THIẾT BỊ TRONG KỲ (THAY MỚI / NẠP SẠC / SỬA THÔNG TIN)', headers, [45, 140, 170, 120, 200, 300, 140, 200]);
  var items = [];
  for (var i = 0; i < ctx.replacements.length; i++) {
    var rp = ctx.replacements[i];
    if (vnPeriodOf_(rp.replaced_at) !== ctx.period) continue;
    items.push({
      t: timeOf_(rp.replaced_at), date: rp.replaced_at, type: rp.action_type === 'NEW_REPLACEMENT' ? 'Thay mới thiết bị' : 'Nạp sạc / Bảo dưỡng',
      qr: rp.qr_code_id, desc: '', content: changesText_(parseJson_(rp.old_specs_snapshot, {}), parseJson_(rp.new_specs_snapshot, {})),
      by: rp.confirmed_by_name || '', reason: rp.reason || ''
    });
  }
  for (var a = 0; a < ctx.auditLogs.length; a++) {
    var lg = ctx.auditLogs[a];
    if (lg.entity_type !== 'DEVICE') continue;
    if (vnPeriodOf_(lg.created_at) !== ctx.period) continue;
    if (['NEW_REPLACEMENT', 'RECHARGE_MAINTENANCE'].indexOf(lg.action) >= 0) continue;
    if (['CREATE_DEVICE', 'EDIT_MASTER_INFO', 'EDIT_INFO', 'DECOMMISSION', 'RESTORE'].indexOf(lg.action) < 0) continue;
    items.push({
      t: timeOf_(lg.created_at), date: lg.created_at,
      type: { CREATE_DEVICE: 'Thêm vị trí mới', EDIT_MASTER_INFO: 'Sửa định danh gốc', EDIT_INFO: 'Sửa thông tin', DECOMMISSION: 'Thu hồi vị trí', RESTORE: 'Khôi phục vị trí' }[lg.action] || lg.action,
      qr: lg.entity_id, desc: '', content: lg.changes_summary || '', by: lg.actor_name || '', reason: lg.reason || ''
    });
  }
  items.sort(function (x, y) { return x.t - y.t; });
  for (var k = 0; k < items.length; k++) {
    var it = items[k];
    rows.push([k + 1, formatDateTimeVn_(it.date), it.type, it.qr, it.desc, it.content, it.by, it.reason]);
  }
  return finishSummaryGrid_(rows, 5, [45, 140, 170, 120, 200, 300, 140, 200]);
}

function changesText_(oldObj, newObj) {
  var parts = [];
  var keys = Object.keys(newObj || {});
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (oldObj && String(oldObj[k] === undefined ? '' : oldObj[k]) === String(newObj[k] === undefined ? '' : newObj[k])) continue;
    parts.push(k + ': ' + (newObj[k] === '' ? '(trống)' : String(newObj[k]).substring(0, 120)));
  }
  return parts.join('; ');
}

function buildProposalGrid_(ctx) {
  var headers = ['STT', 'Tên vật tư', 'Thông số / Quy cách', 'ĐVT', 'Số lượng', 'Ghi chú'];
  var rows = summaryHeader_(ctx, 'BẢNG ĐỀ XUẤT NẠP SẠC & THAY THẾ BỔ SUNG', headers, [45, 220, 200, 70, 80, 420]);
  var groups = {};
  var order = [];
  function add(type, dev) {
    var key = type + '|' + dev.device_name + '|' + (dev.specifications || '');
    if (!groups[key]) {
      groups[key] = { type: type, name: dev.device_name, spec: dev.specifications || dev.device_name, unit: unitFor_(dev), qty: 0, refs: [] };
      order.push(key);
    }
    var g = groups[key];
    var q = toNum_(dev.quantity) || 1;
    g.qty += q;
    g.refs.push(dev.qr_code_id + (dev.room_corridor ? ' (' + dev.room_corridor + ')' : ''));
  }
  for (var i = 0; i < ctx.devices.length; i++) {
    var dev = ctx.devices[i];
    var status = ctx.statusByDevice[dev.id] || '';
    if (status === 'DECOMMISSIONED') continue;
    if (dev.category === 'BINH_CHUA_CHAY' && (status === 'EXPIRED' || status === 'EXPIRING_SOON')) add('Nạp sạc', dev);
    if (status === 'DEFECTIVE' || (status === 'EXPIRED' && dev.category !== 'BINH_CHUA_CHAY')) add('Thay thế', dev);
  }
  order.sort();
  for (var k = 0; k < order.length; k++) {
    var g = groups[order[k]];
    var note = (g.type === 'Nạp sạc' ? 'Đề nghị nạp sạc bổ sung: ' : 'Đề nghị thay thế / sửa chữa: ') + g.refs.join(', ');
    if (note.length > 30000) note = note.substring(0, 29997) + '...';
    rows.push([k + 1, (g.type === 'Nạp sạc' ? '[Nạp sạc] ' : '[Thay thế] ') + g.name, g.spec, g.unit, g.qty, note]);
  }
  return finishSummaryGrid_(rows, 5, [45, 220, 200, 70, 80, 420]);
}

function unitFor_(dev) {
  if (dev.category === 'BINH_CHUA_CHAY') return 'Bình';
  if (dev.category === 'HOP_CUU_HOA') return 'Tủ';
  if (dev.category === 'DEN_EXIT') return 'Đèn';
  if (dev.category === 'CHIEU_SANG_SU_CO') return 'Tủ';
  return 'Bộ';
}

function formatDateTimeVn_(iso) {
  var d = parseDate_(iso);
  if (!d) return '';
  return Utilities.formatDate(d, TZ, 'dd/MM/yyyy HH:mm');
}

/* ---------------- ACTION: exportReport ---------------- */
function exportReport_(payload, ctx) {
  return withLock_(function () {
    var cfg = getConfigMap_();
    var reportType = str_(payload.report_type).toUpperCase() || 'SO_THEO_DOI';
    if (['SO_THEO_DOI', 'BAO_CAO_TONG_HOP', 'DE_XUAT_VAT_TU', 'ALL'].indexOf(reportType) < 0) {
      fail_('VALIDATION', 'report_type phải là SO_THEO_DOI, BAO_CAO_TONG_HOP, DE_XUAT_VAT_TU hoặc ALL.');
    }
    var period = str_(payload.period) || currentMonthVn_();
    if (!/^\d{4}-\d{2}$/.test(period)) fail_('VALIDATION', 'period phải có dạng YYYY-MM.');
    var periodYear = period.substring(0, 4);
    var scope = payload.scope && typeof payload.scope === 'object' ? payload.scope : {};
    if (typeof scope.duty_positions === 'string') scope.duty_positions = [scope.duty_positions];
    if (typeof scope.sub_zones === 'string') scope.sub_zones = [scope.sub_zones];
    if (typeof scope.categories === 'string') scope.categories = [scope.categories];

    var now = new Date();
    var nowIso = toIso_(now);
    var devices = readTable_('Devices');
    var inspections = readTable_('Inspections');
    var replacements = readTable_('Replacements');
    var auditLogs = readTable_('AuditLogs');

    // Bản ghi chính thức theo từng tháng (cho sổ theo dõi) và theo kỳ báo cáo
    var officialByDeviceMonth = {};
    for (var i = 0; i < inspections.length; i++) {
      var rec = inspections[i];
      if (toBool_(rec.voided)) continue;
      var key = rec.device_id + '|' + rec.inspection_month;
      var t = timeOf_(rec.captured_at_device);
      if (!officialByDeviceMonth[key] || t > officialByDeviceMonth[key]._t) {
        officialByDeviceMonth[key] = rec;
        officialByDeviceMonth[key]._t = t;
      }
    }
    var latestMap = latestOfficialMap_(inspections);
    var periodMap = officialForPeriodMap_(inspections, period);
    var today = todayVn_();
    var warnDays = getExpiryWarningDays_();
    var statusByDevice = {};
    for (var d = 0; d < devices.length; d++) {
      var latest = latestMap[devices[d].id] ? latestMap[devices[d].id].rec : null;
      statusByDevice[devices[d].id] = computeStatus_(devices[d], latest, today, warnDays);
    }
    var officialPeriodByDevice = {};
    var pk = Object.keys(periodMap);
    for (var p = 0; p < pk.length; p++) officialPeriodByDevice[pk[p]] = periodMap[pk[p]].rec;

    var reportCtx = {
      org: cfg.organization_name || '',
      dept: cfg.department_name || '',
      period: period,
      exportedAtText: Utilities.formatDate(now, TZ, 'dd/MM/yyyy HH:mm'),
      devices: devices,
      replacements: replacements,
      auditLogs: auditLogs,
      officialByDeviceMonth: officialByDeviceMonth,
      officialPeriodByDevice: officialPeriodByDevice,
      statusByDevice: statusByDevice,
      scope: scope
    };

    var stamp = Utilities.formatDate(now, TZ, 'yyyyMMdd_HHmmss');
    var tmp = newTempSpreadsheet_('PCCC_Report_' + stamp);
    var firstSheet = tmp.getSheets()[0];
    var used = {};
    var firstUsed = false;

    function addSheet(name, grid) {
      var sh;
      if (!firstUsed) { sh = firstSheet; sh.setName(safeSheetName_(name, used)); firstUsed = true; }
      else { sh = tmp.insertSheet(safeSheetName_(name, used)); }
      writeSheetGrid_(sh, grid.rows, grid);
      return sh;
    }

    var wantTracker = reportType === 'SO_THEO_DOI' || reportType === 'ALL';
    var wantSummary = reportType === 'BAO_CAO_TONG_HOP' || reportType === 'ALL';
    var wantProposal = reportType === 'DE_XUAT_VAT_TU' || reportType === 'BAO_CAO_TONG_HOP' || reportType === 'ALL';

    if (wantTracker) {
      var dutyList = getDutyPositions_();
      var allowedDuty = (scope.duty_positions && scope.duty_positions.length) ? scope.duty_positions : null;
      var allowedSub = (scope.sub_zones && scope.sub_zones.length) ? scope.sub_zones : null;
      for (var di = 0; di < dutyList.length; di++) {
        var duty = dutyList[di];
        if (allowedDuty && allowedDuty.indexOf(duty.code) < 0) continue;
        var subs = duty.sub_zones || [];
        var split = !!scope.split_sub_zones || (!!allowedSub && subs.length > 1);
        if (split) {
          for (var si = 0; si < subs.length; si++) {
            var sub = subs[si];
            if (allowedSub && allowedSub.indexOf(sub.code) < 0) continue;
            var subDevs = [];
            for (var a = 0; a < devices.length; a++) if (devices[a].duty_position === duty.code && devices[a].sub_zone === sub.code) subDevs.push(devices[a]);
            if (!subDevs.length && allowedSub) continue;
            addSheet(sub.code, buildTrackerGrid_(reportCtx, subDevs, duty.name + ' — ' + sub.name, periodYear));
          }
        } else {
          var dutyDevs = [];
          for (var b = 0; b < devices.length; b++) if (devices[b].duty_position === duty.code) dutyDevs.push(devices[b]);
          if (allowedDuty && allowedDuty.length && dutyDevs.length === 0) continue;
          addSheet(duty.code, buildTrackerGrid_(reportCtx, dutyDevs, duty.name, periodYear));
        }
      }
      if (!firstUsed) addSheet('So_theo_doi', buildTrackerGrid_(reportCtx, [], 'Tất cả', periodYear));
    }
    if (wantSummary) {
      addSheet('Không đạt', buildFailGrid_(reportCtx));
      addSheet('Chưa kiểm tra', buildUninspectedGrid_(reportCtx));
      addSheet('Biến động', buildChangesGrid_(reportCtx));
    }
    if (wantProposal) {
      addSheet('Đề xuất vật tư', buildProposalGrid_(reportCtx));
    }

    var prefix = reportType === 'SO_THEO_DOI' ? 'So_theo_doi_PCCC' :
      reportType === 'BAO_CAO_TONG_HOP' ? 'Bao_cao_tong_hop' :
      reportType === 'DE_XUAT_VAT_TU' ? 'De_xuat_vat_tu' : 'Bao_cao_PCCC';
    var fileName = prefix + '_' + period + '_' + stamp + '.xlsx';
    var blob = exportSpreadsheetToXlsx_(tmp, fileName);
    var folder = getMonthSubfolder_('BaoCao', currentMonthVn_());
    var file = folder.createFile(blob);
    try { DriveApp.getFileById(tmp.getId()).setTrashed(true); } catch (eTrash) { /* bỏ qua */ }

    audit_('IMPORT_EXPORT', file.getId(), 'EXPORT_REPORT', ctx.user, 'Xuất báo cáo ' + reportType + ' kỳ ' + period,
      { report_type: { old: '', new: reportType }, period: { old: '', new: period }, file_name: { old: '', new: fileName } }, cfg.tenant_id);

    return {
      file_id: file.getId(),
      url: 'https://drive.google.com/file/d/' + file.getId() + '/view',
      download_url: 'https://drive.google.com/uc?export=download&id=' + file.getId(),
      name: fileName,
      report_type: reportType,
      period: period,
      folder: 'BaoCao/' + currentMonthVn()
    };
  });
}

// ======================== Migration.gs ========================
/**
 * Migration.gs — Di trú công trình sang nhà lưu trữ (tài khoản Google Drive) khác.
 * Máy chủ cũ (nguồn): exportMigration, setForward (chuyển tiếp mọi yêu cầu sang máy chủ mới).
 * Máy chủ mới (đích): importMigration (theo lô, tải lại ảnh minh chứng), finalizeMigration (thay tài khoản + cấu hình).
 */
var MIGRATION_CONFIG_KEYS = ['tenant_id', 'organization_name', 'department_name', 'logo_base64', 'duty_positions', 'expiry_warning_days', 'recharge_cycle_months', 'require_paper_card_sign', 'admin_pin_hash', 'admin_pin_salt', 'owner_activated_at', 'session_days'];

function isExecUrl_(url) {
  return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(String(url || ''));
}

/** Gọi POST JSON tới một Web App Apps Script khác (xử lý redirect 302 thủ công để giữ body POST). */
function remoteCall_(url, action, token, payload) {
  var body = JSON.stringify({ action: action, token: token || '', payload: payload || {} });
  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'text/plain;charset=utf-8',
    payload: body,
    muteHttpExceptions: true,
    followRedirects: false
  });
  var code = res.getResponseCode();
  var text = '';
  if (code === 301 || code === 302 || code === 303 || code === 307) {
    var headers = res.getHeaders() || {};
    var loc = headers['Location'] || headers['location'] || '';
    if (!loc) fail_('SERVER_ERROR', 'Máy chủ đích chuyển hướng nhưng thiếu Location.');
    var res2 = UrlFetchApp.fetch(loc, { method: 'get', muteHttpExceptions: true, followRedirects: true });
    text = res2.getContentText();
  } else {
    text = res.getContentText();
  }
  var parsed = null;
  try { parsed = JSON.parse(text); } catch (e) { parsed = null; }
  if (!parsed || typeof parsed !== 'object') {
    fail_('SERVER_ERROR', 'Máy chủ đích không trả về JSON hợp lệ (HTTP ' + code + ').');
  }
  return parsed;
}

/** Chuyển tiếp một action sang máy chủ mới; ném lại đúng mã lỗi nếu máy chủ mới báo lỗi. */
function forwardTo_(url, action, token, payload) {
  var parsed = remoteCall_(url, action, token, payload);
  if (parsed.ok) return parsed.data === undefined ? null : parsed.data;
  var err = parsed.error || {};
  fail_(err.code || 'SERVER_ERROR', err.message || 'Lỗi từ máy chủ mới.');
}

/** URL máy chủ mới đang chuyển tiếp ('' nếu không chuyển tiếp). */
function getForwardUrl_() {
  try {
    var cfg = getConfigMap_();
    var u = str_(cfg.forward_api_url);
    return isExecUrl_(u) ? u : '';
  } catch (e) {
    return '';
  }
}

/** Đọc bảng thành object thuần (bỏ _row) để xuất đi. */
function cleanRows_(name) {
  var headers = SHEET_HEADERS[name];
  var rows = readTable_(name);
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var o = {};
    for (var h = 0; h < headers.length; h++) {
      var v = rows[i][headers[h]];
      o[headers[h]] = (v === null || v === undefined) ? '' : v;
    }
    out.push(o);
  }
  return out;
}

/* ---------------- ACTION: exportMigration (máy chủ CŨ) ---------------- */
function exportMigration_(payload, ctx) {
  var cfg = getConfigMap_();
  var config = {};
  for (var i = 0; i < MIGRATION_CONFIG_KEYS.length; i++) {
    var k = MIGRATION_CONFIG_KEYS[i];
    config[k] = cfg[k] === undefined ? '' : cfg[k];
  }
  audit_('CONFIG', 'MIGRATION', 'EXPORT_MIGRATION', ctx.user, 'Xuất dữ liệu để chuyển nhà lưu trữ', null, cfg.tenant_id);
  return {
    exported_at: nowIso_(),
    app_version: APP_VERSION,
    schema_version: SCHEMA_VERSION,
    config: config,
    users: cleanRows_('Users'),
    devices: cleanRows_('Devices'),
    inspections: cleanRows_('Inspections'),
    replacements: cleanRows_('Replacements')
  };
}

/* ---------------- ACTION: importMigration (máy chủ MỚI) ---------------- */
function importMigration_(payload, ctx) {
  return withLock_(function () {
    var section = str_(payload.section);
    var rows = payload.rows;
    if (!rows || Object.prototype.toString.call(rows) !== '[object Array]') fail_('VALIDATION', 'Thiếu rows.');
    if (section === 'devices') return importRows_('Devices', rows, false);
    if (section === 'inspections') return importRows_('Inspections', rows, true);
    if (section === 'replacements') return importRows_('Replacements', rows, true);
    fail_('VALIDATION', 'section không hợp lệ: ' + section);
  });
}

function importRows_(name, rows, withImages) {
  var headers = SHEET_HEADERS[name];
  var existing = readTable_(name);
  var ids = {};
  for (var i = 0; i < existing.length; i++) ids[String(existing[i].id)] = true;
  var toAdd = [];
  var skipped = 0;
  var imagesOk = 0, imagesFail = 0;
  for (var r = 0; r < rows.length; r++) {
    var row = rows[r] || {};
    var id = str_(row.id);
    if (!id || ids[id]) { skipped++; continue; }
    var obj = {};
    for (var h = 0; h < headers.length; h++) {
      var v = row[headers[h]];
      obj[headers[h]] = (v === undefined || v === null) ? '' : v;
    }
    if (withImages && obj.evidence_images) {
      var res = rehostEvidence_(obj.evidence_images, str_(obj.inspection_month), str_(obj.qr_code_id));
      obj.evidence_images = res.json;
      imagesOk += res.ok; imagesFail += res.fail;
    }
    ids[id] = true;
    toAdd.push(obj);
  }
  if (toAdd.length) appendRows_(name, toAdd);
  return { section: name, added: toAdd.length, skipped: skipped, images_migrated: imagesOk, images_failed: imagesFail };
}

/** Tải lại ảnh minh chứng từ Drive cũ (link xem công khai) sang Drive mới. */
function rehostEvidence_(evidenceValue, month, qr) {
  var list = parseJson_(evidenceValue, []);
  if (Object.prototype.toString.call(list) !== '[object Array]') {
    return { json: typeof evidenceValue === 'string' ? evidenceValue : JSON.stringify(evidenceValue || []), ok: 0, fail: 0 };
  }
  var ok = 0, fail = 0;
  for (var i = 0; i < list.length; i++) {
    var img = list[i];
    if (!img || typeof img !== 'object') continue;
    var oldId = str_(img.drive_file_id);
    var url = str_(img.url);
    if (!url && oldId) url = 'https://drive.google.com/uc?id=' + oldId;
    if (!url) continue;
    try {
      var dl = url.indexOf('drive.google.com/uc?id=') >= 0 ? url.replace('drive.google.com/uc?id=', 'drive.google.com/uc?export=download&id=') : url;
      var res = UrlFetchApp.fetch(dl, { method: 'get', muteHttpExceptions: true, followRedirects: true });
      if (res.getResponseCode() !== 200) { fail++; continue; }
      var blob = res.getBlob();
      var type = String(blob.getContentType() || '');
      if (type.indexOf('image/') !== 0) { fail++; continue; }
      var bytes = blob.getBytes();
      if (bytes.length < 100 || bytes.length > 1500 * 1024) { fail++; continue; }
      var m = /^\d{4}-\d{2}$/.test(month) ? month : currentMonthVn_();
      var folder = getMonthSubfolder_('Anh_Minh_Chung', m);
      var base = str_(img.file_name) || ((oldId || newId_()) + '.jpg');
      var fileName = ((qr || 'NA') + '_' + base).replace(/[^A-Za-z0-9_.\-]/g, '_');
      if (!/\.(jpe?g|png)$/i.test(fileName)) fileName += '.jpg';
      var file = folder.createFile(Utilities.newBlob(bytes, type, fileName));
      try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (eShare) { /* chỉ để xem ảnh trong báo cáo */ }
      img.drive_file_id = file.getId();
      img.url = 'https://drive.google.com/uc?id=' + file.getId();
      ok++;
    } catch (eImg) {
      fail++;
    }
  }
  return { json: JSON.stringify(list), ok: ok, fail: fail };
}

/* ---------------- ACTION: finalizeMigration (máy chủ MỚI) ---------------- */
function finalizeMigration_(payload, ctx) {
  return withLock_(function () {
    var cfg = getConfigMap_();
    var src = (payload.config && typeof payload.config === 'object') ? payload.config : {};
    var users = payload.users;
    var tenantId = str_(src.tenant_id);
    if (!tenantId) fail_('VALIDATION', 'Thiếu tenant_id nguồn.');
    if (!users || Object.prototype.toString.call(users) !== '[object Array]') fail_('VALIDATION', 'Thiếu danh sách users.');
    var ownerCount = 0;
    for (var i = 0; i < users.length; i++) {
      if (str_(users[i].role) === 'OWNER_ADMIN' && toBool_(users[i].is_active)) ownerCount++;
    }
    if (!ownerCount) fail_('VALIDATION', 'Danh sách tài khoản nguồn không có OWNER_ADMIN đang hoạt động.');

    var headers = SHEET_HEADERS.Users;
    var cleanUsers = [];
    for (var u = 0; u < users.length; u++) {
      var row = users[u] || {};
      var o = {};
      for (var h = 0; h < headers.length; h++) {
        var v = row[headers[h]];
        o[headers[h]] = (v === undefined || v === null) ? '' : v;
      }
      o.tenant_id = tenantId;
      cleanUsers.push(o);
    }
    rewriteTable_('Users', cleanUsers);
    clearTable_('Sessions');

    var now = nowIso_();
    setConfigValues_({
      tenant_id: tenantId,
      organization_name: str_(src.organization_name),
      department_name: str_(src.department_name),
      logo_base64: String(src.logo_base64 || ''),
      duty_positions: String(src.duty_positions || ''),
      expiry_warning_days: str_(src.expiry_warning_days),
      recharge_cycle_months: String(src.recharge_cycle_months || ''),
      require_paper_card_sign: str_(src.require_paper_card_sign),
      admin_pin_hash: str_(src.admin_pin_hash),
      admin_pin_salt: str_(src.admin_pin_salt),
      owner_activated_at: str_(src.owner_activated_at) || now,
      session_days: str_(src.session_days) || String(DEFAULT_SESSION_DAYS),
      forward_api_url: '',
      migrated_at: now,
      updated_at: now
    });

    // Đổi tên thư mục gốc theo tenant_id cũ để đồng nhất với tên trên Drive cũ
    try {
      var folderId = cfg.drive_folder_id || PropertiesService.getScriptProperties().getProperty('PCCC_FOLDER_ID');
      if (folderId) DriveApp.getFolderById(folderId).setName('PCCC_System_' + tenantId);
    } catch (eRename) { /* không bắt buộc */ }

    audit_('CONFIG', tenantId, 'MIGRATION_IMPORTED', ctx.user, 'Nhận dữ liệu di trú từ nhà lưu trữ cũ', { users: cleanUsers.length }, tenantId);
    return { tenant_id: tenantId, users: cleanUsers.length, migrated_at: now };
  });
}

/* ---------------- ACTION: setForward (máy chủ CŨ) ---------------- */
function setForward_(payload, ctx) {
  return withLock_(function () {
    var cfg = getConfigMap_();
    var url = str_(payload.forward_api_url);
    if (url) {
      if (!isExecUrl_(url)) fail_('VALIDATION', 'URL máy chủ mới phải có dạng https://script.google.com/macros/s/.../exec');
      var ping = remoteCall_(url, 'ping', '', {});
      if (!ping || !ping.ok) fail_('VALIDATION', 'Máy chủ mới không phản hồi ping' + (ping && ping.error ? ': ' + ping.error.message : '.'));
      var data = ping.data || {};
      if (str_(data.tenant_id) !== str_(cfg.tenant_id)) {
        fail_('VALIDATION', 'Máy chủ mới chưa có cùng mã công trình (tenant_id) — hãy hoàn tất bước Di trú dữ liệu trước.');
      }
      if (data.forwarding) fail_('VALIDATION', 'Máy chủ mới đang chuyển tiếp đi nơi khác — không thể đặt làm đích.');
    }
    setConfigValues_({ forward_api_url: url, updated_at: nowIso_() });
    audit_('CONFIG', 'FORWARD', url ? 'SET_FORWARD' : 'CLEAR_FORWARD', ctx.user, url ? ('Chuyển tiếp mọi yêu cầu tới ' + url) : 'Ngừng chuyển tiếp', null, cfg.tenant_id);
    return { forward_api_url: url };
  });
}

// ======================== Tương thích nút Run mặc định ========================
// Ô chọn hàm mặc định của Apps Script là "myFunction" (hàm mẫu rỗng). Gán nó về setup()
// để bấm Run là chạy setup() dù chưa kịp đổi ô chọn hàm. Đặt ở cuối file để thắng hàm mẫu cũ nếu còn sót.
function myFunction() {
  return setup();
}
