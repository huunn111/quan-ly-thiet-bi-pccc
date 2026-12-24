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
