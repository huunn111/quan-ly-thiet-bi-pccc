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
