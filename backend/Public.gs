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
