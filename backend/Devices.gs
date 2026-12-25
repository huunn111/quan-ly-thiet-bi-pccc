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
