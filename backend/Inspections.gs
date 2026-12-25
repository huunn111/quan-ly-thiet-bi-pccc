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
