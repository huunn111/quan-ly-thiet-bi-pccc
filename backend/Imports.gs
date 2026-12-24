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
