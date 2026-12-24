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
  var periodStart = ctx.period + '-01';
  for (var i = 0; i < ctx.replacements.length; i++) {
    var rp = ctx.replacements[i];
    if (vnMonthOf_(rp.replaced_at) !== ctx.period) continue;
    items.push({
      t: timeOf_(rp.replaced_at), date: rp.replaced_at, type: rp.action_type === 'NEW_REPLACEMENT' ? 'Thay mới thiết bị' : 'Nạp sạc / Bảo dưỡng',
      qr: rp.qr_code_id, desc: '', content: changesText_(parseJson_(rp.old_specs_snapshot, {}), parseJson_(rp.new_specs_snapshot, {})),
      by: rp.confirmed_by_name || '', reason: rp.reason || ''
    });
  }
  for (var a = 0; a < ctx.auditLogs.length; a++) {
    var lg = ctx.auditLogs[a];
    if (lg.entity_type !== 'DEVICE') continue;
    if (vnMonthOf_(lg.created_at) !== ctx.period) continue;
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
