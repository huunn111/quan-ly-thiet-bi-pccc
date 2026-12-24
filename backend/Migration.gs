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
