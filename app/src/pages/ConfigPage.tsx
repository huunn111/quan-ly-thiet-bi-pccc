import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp, isOwner } from '../state/AppContext';
import { callWorkspace, errorMessage } from '../lib/api';
import { CATEGORY_LABELS } from '../data/checklists';
import { cn, currentAppBase, dataUrlToBase64, formatDateTime, isLocalhostBase, loadImageFile } from '../lib/utils';
import type { AuditLog, DutyPosition } from '../types';
import { AppShell } from '../components/Layout';
import { Alert, LoadingBlock, Modal, Spinner } from '../components/ui';
import { PasswordField } from '../components/PasswordField';

const RESET_PHRASE = 'XOA TOAN BO THIET BI';

export default function ConfigPage() {
  const nav = useNavigate();
  const { current, auth, config, updateConfigCache, refreshMe, updateWorkspaceTenant } = useApp();
  const token = auth?.token || '';
  const owner = isOwner(auth?.user.role);

  const [tenantId, setTenantId] = useState('');
  const [tenantPin, setTenantPin] = useState('');
  const [appBase, setAppBase] = useState('');
  const [org, setOrg] = useState('');
  const [dept, setDept] = useState('');
  const [logo, setLogo] = useState('');
  const [warnDays, setWarnDays] = useState('30');
  const [paperSign, setPaperSign] = useState(false);
  const [cycleBot, setCycleBot] = useState('12');
  const [cycleCo2, setCycleCo2] = useState('60');
  const [cycleHch, setCycleHch] = useState('12');
  const [cycleExit, setCycleExit] = useState('12');
  const [cycleCssc, setCycleCssc] = useState('12');
  const [cycleTtb, setCycleTtb] = useState('12');
  const [duties, setDuties] = useState<DutyPosition[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [pinOpen, setPinOpen] = useState(false);
  const [pinOld, setPinOld] = useState('');
  const [pinNew, setPinNew] = useState('');
  const [pinNew2, setPinNew2] = useState('');

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logQ, setLogQ] = useState('');

  const [resetOpen, setResetOpen] = useState(false);
  const [resetStep, setResetStep] = useState<1 | 2>(1);
  const [resetPhrase, setResetPhrase] = useState('');
  const [resetPin, setResetPin] = useState('');
  const [resetResult, setResetResult] = useState<string>('');

  useEffect(() => {
    if (!config) return;
    setTenantId(config.tenant_id || '');
    setAppBase(config.app_base_url || '');
    setOrg(config.organization_name || '');
    setDept(config.department_name || '');
    setLogo(config.logo_base64 || '');
    setWarnDays(String(config.expiry_warning_days ?? 30));
    setPaperSign(!!config.require_paper_card_sign);
    setCycleBot(String(config.recharge_cycle_months?.['bột'] ?? 60));
    setCycleCo2(String(config.recharge_cycle_months?.['CO2'] ?? 60));
    setCycleHch(String(config.recharge_cycle_months?.['hộp cứu hỏa'] ?? 12));
    setCycleExit(String(config.recharge_cycle_months?.['đèn EXIT'] ?? 12));
    setCycleCssc(String(config.recharge_cycle_months?.['chiếu sáng sự cố'] ?? 12));
    setCycleTtb(String(config.recharge_cycle_months?.['trang thiết bị cá nhân'] ?? 12));
    setDuties(JSON.parse(JSON.stringify(config.duty_positions || [])));
  }, [config]);

  const loadLogs = useCallback(async () => {
    if (!current || !token) return;
    setLogsLoading(true);
    try {
      const res = await callWorkspace<{ logs: AuditLog[] }>(current, 'listAuditLogs', { limit: 150 }, token);
      setLogs(res.logs || []);
    } catch (e) { setError(errorMessage(e)); } finally { setLogsLoading(false); }
  }, [current, token]);

  useEffect(() => { if (owner) loadLogs(); }, [owner, loadLogs]);

  const patch = async (p: Record<string, unknown>, okMsg: string, extra?: Record<string, unknown>): Promise<boolean> => {
    if (!current) return false;
    setError(''); setNotice(''); setBusy('save');
    try {
      const res = await callWorkspace<{ config: typeof config }>(current, 'updateConfig', { patch: p, ...(extra || {}) }, token);
      if (res.config) updateConfigCache(res.config);
      setNotice(okMsg);
      await loadLogs();
      return true;
    } catch (e) { setError(errorMessage(e)); return false; } finally { setBusy(''); }
  };

  const pickLogo = async (f: File) => {
    setError('');
    try {
      const img = await loadImageFile(f);
      const max = 360;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      setLogo(c.toDataURL('image/png'));
    } catch (e) { setError(errorMessage(e)); }
  };

  const filteredLogs = useMemo(() => {
    const q = logQ.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((l) => `${l.action} ${l.entity_type} ${l.actor_name} ${l.reason} ${l.changes_summary}`.toLowerCase().includes(q));
  }, [logs, logQ]);

  const changePin = async () => {
    setError(''); setNotice('');
    if (!/^\d{6}$/.test(pinNew)) { setError('Admin PIN mới phải gồm đúng 6 chữ số.'); return; }
    if (pinNew !== pinNew2) { setError('Nhập lại Admin PIN mới không khớp.'); return; }
    setBusy('pin');
    try {
      const res = await callWorkspace<{ config: typeof config }>(current!, 'updateConfig', { patch: {}, admin_pin: pinOld, new_admin_pin: pinNew, reason: 'Đổi Admin PIN' }, token);
      if (res.config) updateConfigCache(res.config);
      setPinOld(''); setPinNew(''); setPinNew2('');
      setNotice('Đã đổi Admin PIN.');
      await loadLogs();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(''); }
  };

  const doBackup = async () => {
    if (!current) return;
    setError(''); setNotice(''); setBusy('backup');
    try {
      const res = await callWorkspace<{ name: string; url: string }>(current, 'backupNow', {}, token, 120000);
      setNotice(`Đã sao lưu: ${res.name}`);
      refreshMe().catch(() => undefined);
      await loadLogs();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(''); }
  };

  const doReset = async () => {
    if (!current) return;
    setError(''); setBusy('reset');
    try {
      const res = await callWorkspace<{ deleted: { devices: number; inspections: number; replacements: number }; trashed_images: number }>(current, 'factoryResetDevices', { admin_pin: resetPin, confirm_phrase: resetPhrase }, token, 180000);
      setResetResult(`Đã xóa ${res.deleted.devices} thiết bị, ${res.deleted.inspections} lượt kiểm tra, ${res.deleted.replacements} lượt thay mới/nạp sạc; đưa ${res.trashed_images} ảnh vào thùng rác.`);
      setResetOpen(false); setResetStep(1); setResetPhrase(''); setResetPin('');
      await loadLogs();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(''); }
  };

  const updateDuty = (i: number, key: 'name' | 'code', val: string) => setDuties((ds) => ds.map((d, j) => (j === i ? { ...d, [key]: val } : d)));
  const updateSub = (i: number, j: number, key: 'name' | 'code', val: string) => setDuties((ds) => ds.map((d, di) => (di === i ? { ...d, sub_zones: d.sub_zones.map((s, sj) => (sj === j ? { ...s, [key]: val } : s)) } : d)));
  const addSub = (i: number) => setDuties((ds) => ds.map((d, j) => (j === i ? { ...d, sub_zones: [...d.sub_zones, { code: '', name: '' }] } : d)));
  const removeSub = (i: number, j: number) => setDuties((ds) => ds.map((d, di) => (di === i ? { ...d, sub_zones: d.sub_zones.filter((_, sj) => sj !== j) } : d)));
  const addDuty = () => setDuties((ds) => [...ds, { code: '', name: '', sub_zones: [{ code: '', name: '' }] }]);
  const removeDuty = (i: number) => { if (window.confirm('Xóa vị trí trực này khỏi danh mục? Thiết bị cũ (nếu có) sẽ không khớp tên hiển thị.')) setDuties((ds) => ds.filter((_, j) => j !== i)); };

  const tenantChanged = tenantId.trim().toUpperCase() !== (config?.tenant_id || '').toUpperCase();

  const saveInfo = async () => {
    if (!current) return;
    setError(''); setNotice('');
    const tid = tenantId.trim().toUpperCase();
    const nextBase = appBase.trim();
    if (tenantChanged) {
      if (!/^[A-Z0-9][A-Z0-9-]{2,23}$/.test(tid)) { setError('Mã công trình phải dài 3–24 ký tự, gồm chữ cái A–Z, số 0–9 và dấu gạch ngang (-).'); return; }
      if (tenantPin.length !== 6) { setError('Nhập Admin PIN (6 chữ số) để xác nhận đổi mã công trình.'); return; }
    }
    if (nextBase && !/^https?:\/\/\S+$/i.test(nextBase)) { setError('Địa chỉ ứng dụng phải là URL hợp lệ, VD https://ten.github.io/repo/'); return; }
    const p: Record<string, unknown> = { organization_name: org.trim(), department_name: dept.trim(), logo_base64: logo, app_base_url: nextBase };
    if (tenantChanged) p.tenant_id = tid;
    const extra = tenantChanged
      ? { admin_pin: tenantPin, reason: 'Đổi mã công trình (tenant_id)' }
      : (nextBase !== (config?.app_base_url || '') ? { reason: 'Cập nhật địa chỉ ứng dụng' } : undefined);
    const ok = await patch(p, tenantChanged ? `Đã lưu thông tin công trình. Mã công trình mới: ${tid}` : 'Đã lưu thông tin công trình.', extra);
    if (ok && tenantChanged) { updateWorkspaceTenant(current.workspace_id, tid); setTenantPin(''); }
  };

  const ruleRows = [
    { id: 'bot', group: 'Bình chữa cháy bột (xách tay, xe đẩy)', inspect: 'Tự kiểm tra khoảng 30 ngày/lần; bảo dưỡng bắt buộc ít nhất 6 tháng/lần; gắn thẻ ghi ngày bảo dưỡng.', service: 'Nạp ngay sau khi dùng, tụt áp, hao hụt khối lượng hoặc bột vón cục. Bảo dưỡng chuyên sâu (mở bình, xả, nạp lại) không quá 5 năm; thử thủy lực vỏ bình không quá 10 năm.', basis: 'QCVN 10:2025/BCA (1.5.13); TCVN 7435-2:2004', value: cycleBot, set: setCycleBot },
    { id: 'co2', group: 'Bình chữa cháy CO2 (xách tay, xe đẩy)', inspect: 'Tự kiểm tra khoảng 30 ngày/lần; bảo dưỡng bắt buộc ít nhất 6 tháng/lần; gắn thẻ ghi ngày bảo dưỡng.', service: 'Nạp ngay khi tụt áp/hao hụt khối lượng. Bảo dưỡng chuyên sâu (mở bình, xả, nạp lại) không quá 5 năm; thử thủy lực vỏ bình không quá 10 năm.', basis: 'QCVN 10:2025/BCA (1.5.13); TCVN 7435-2:2004', value: cycleCo2, set: setCycleCo2 },
    { id: 'hch', group: 'Hộp / tủ chữa cháy, họng nước, vòi – lăng – đầu nối', inspect: 'Kiểm tra, bảo quản thường xuyên và sau mỗi lần sử dụng; bảo dưỡng ít nhất 1 năm/lần.', service: 'Không áp dụng nạp sạc; thay thế linh kiện/thiết bị khi xuống cấp, rò rỉ hoặc hết tuổi thọ kỹ thuật.', basis: 'QCVN 10:2025/BCA; Thông tư 36/2025/TT-BCA', value: cycleHch, set: setCycleHch },
    { id: 'exit', group: 'Đèn thoát hiểm EXIT', inspect: 'Bảo dưỡng ít nhất 1 năm/lần; ngắt điện lưới thử thời gian sáng dự phòng và kiểm tra ắc quy tích hợp.', service: 'Không áp dụng nạp sạc (chỉ sạc/thay ắc quy khi chai); hạn sử dụng theo nhà sản xuất.', basis: 'QCVN 10:2025/BCA; Thông tư 36/2025/TT-BCA', value: cycleExit, set: setCycleExit },
    { id: 'cssc', group: 'Đèn chiếu sáng sự cố, loa hướng dẫn thoát nạn', inspect: 'Bảo dưỡng ít nhất 1 năm/lần; ngắt điện lưới thử thời gian sáng dự phòng và kiểm tra ắc quy tích hợp.', service: 'Không áp dụng nạp sạc (chỉ sạc/thay ắc quy khi chai); hạn sử dụng theo nhà sản xuất.', basis: 'QCVN 10:2025/BCA; Thông tư 36/2025/TT-BCA', value: cycleCssc, set: setCycleCssc },
    { id: 'ttb', group: 'Trang thiết bị cá nhân (mặt nạ lọc độc, bình dưỡng khí SCBA)', inspect: 'Mặt nạ lọc độc: kiểm tra hằng tháng, 3–6 tháng và đánh giá toàn diện hằng năm. SCBA: bảo quản, bảo dưỡng thường xuyên hằng ngày và sau mỗi lần sử dụng (áp suất, còi cảnh báo, độ kín van/mặt nạ).', service: 'Mặt nạ: không nạp sạc lại; thay phin theo hạn bao bì (chưa mở 3–5 năm, đã mở 6–12 tháng). SCBA: nạp khí thở sạch ngay sau mỗi lần dùng hoặc khi tụt áp; kiểm định an toàn chai không quá 5 năm/lần; niên hạn vỏ chai theo NSX (thường 10–15 năm).', basis: 'Thông tư 36/2025/TT-BCA; QTKĐ 06-2016', value: cycleTtb, set: setCycleTtb },
  ];

  if (!owner) {
    return <AppShell title="Cấu hình hệ thống" back={() => nav(-1)}><Alert tone="warn">Chỉ chủ công trình (OWNER_ADMIN) được cấu hình hệ thống.</Alert></AppShell>;
  }

  return (
    <AppShell title="Cấu hình hệ thống" subtitle="Thông tin công trình, quy tắc, Admin PIN, sao lưu, nhật ký" back={() => nav(-1)}>
      {error ? <Alert className="mb-2">{error}</Alert> : null}
      {notice ? <Alert tone="success" className="mb-2">{notice}</Alert> : null}
      {resetResult ? <Alert tone="warn" className="mb-2">{resetResult}</Alert> : null}

      {/* 1. Thông tin công trình */}
      <section className="panel mb-3 space-y-3 p-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-pccc-ink">Thông tin công trình</h2>
        <div>
          <label className="label" htmlFor="cf-tenant">Mã công trình (tenant_id)</label>
          <input id="cf-tenant" className="field font-mono uppercase" value={tenantId} onChange={(e) => setTenantId(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))} maxLength={24} autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="VD: NMTD-SONLA" />
          <p className="mt-1 text-xs text-slate-600">Mã dùng để nhập khi kết nối công trình ở thiết bị khác (3–24 ký tự A–Z, 0–9, dấu gạch ngang). Đổi mã không làm mất dữ liệu; tem QR đã in và QR Kết nối cũ vẫn dùng được; thiết bị khác tự cập nhật mã mới khi có mạng.</p>
        </div>
        {tenantChanged ? (
          <div>
            <label className="label" htmlFor="cf-tenant-pin">Admin PIN (xác nhận đổi mã công trình)</label>
            <PasswordField id="cf-tenant-pin" inputMode="numeric" maxLength={6} className="font-mono" value={tenantPin} onChange={(e) => setTenantPin(e.target.value.replace(/\D/g, ''))} autoComplete="off" />
          </div>
        ) : null}
        <div>
          <label className="label" htmlFor="cf-org">Tên công trình / đơn vị</label>
          <input id="cf-org" className="field" value={org} onChange={(e) => setOrg(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="cf-dept">Phòng / ban chuyên môn</label>
          <input id="cf-dept" className="field" value={dept} onChange={(e) => setDept(e.target.value)} />
        </div>
        <div>
          <span className="label">Logo (hiển thị trên thẻ và báo cáo)</span>
          <div className="flex items-center gap-3">
            {logo ? <img src={logo} alt="Logo" className="h-16 w-16 rounded-lg border border-pccc-line bg-white object-contain p-1" /> : <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-pccc-line text-xs text-slate-500">Chưa có</div>}
            <label className="btn-ghost min-h-[44px] cursor-pointer px-3 text-sm">
              Chọn ảnh…
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) pickLogo(f); e.target.value = ''; }} />
            </label>
            {logo ? <button type="button" className="tap min-h-[44px] px-3 text-sm text-slate-600" onClick={() => setLogo('')}>Xóa logo</button> : null}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="cf-appbase">Địa chỉ ứng dụng (dùng để tạo QR tem &amp; QR kết nối)</label>
          <input id="cf-appbase" className="field font-mono text-xs" value={appBase} onChange={(e) => setAppBase(e.target.value)} placeholder="https://<ten>.github.io/<repo>/" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          <p className="mt-1 text-xs text-slate-600">Khi nâng cấp hoặc chuyển nơi lưu trữ web, cập nhật địa chỉ này để QR kết nối và tem QR trỏ đúng địa chỉ mới.{!appBase && !isLocalhostBase(currentAppBase()) ? ` Để trống sẽ dùng địa chỉ hiện tại: ${currentAppBase()}` : ''}</p>
        </div>
        <button type="button" className="btn-primary w-full" disabled={busy === 'save'} onClick={saveInfo}>{busy === 'save' ? <Spinner /> : null} Lưu thông tin</button>
      </section>

      {/* 2. Quy tắc nghiệp vụ */}
      <section className="panel mb-3 space-y-3 p-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-pccc-ink">Quy tắc nghiệp vụ</h2>
        <Alert tone="info">
          Kỳ kiểm tra định kỳ tính từ ngày <b>{config?.period_start_day || 15} tháng MM</b> đến hết ngày <b>{(() => { const s = config?.period_start_day || 15; return s === 1 ? 'cuối tháng MM' : `${s - 1} tháng MM+1`; })()}</b> (đổi ngày bắt đầu kỳ trong Cài đặt). NVVH quét QR kiểm tra hằng tháng; chu kỳ dưới đây căn cứ Bảng tổng hợp quy định kiểm tra, bảo dưỡng, nạp sạc và hạn sử dụng thiết bị PCCC.
        </Alert>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="cf-warn">Cảnh báo hạn trước (ngày)</label>
            <input id="cf-warn" type="number" min="1" max="365" className="field" value={warnDays} onChange={(e) => setWarnDays(e.target.value)} />
          </div>
          <p className="text-xs text-slate-600 sm:col-span-2 sm:pt-6">Thiết bị có hạn sử dụng / bảo dưỡng chuyên sâu trong khoảng này được xếp “sắp đến hạn” và nằm trong mục “Cần thay thế / Bảo dưỡng / Bảo dưỡng chuyên sâu” trên Tổng quan.</p>
        </div>

        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-pccc-ink">Quy định theo nhóm thiết bị</h3>
            <button type="button" className="tap min-h-[40px] px-2 text-xs font-semibold text-pccc-redDark underline" onClick={() => { setCycleBot('60'); setCycleCo2('60'); setCycleHch('12'); setCycleExit('12'); setCycleCssc('12'); setCycleTtb('12'); }}>Lấy chu kỳ theo quy định</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-pccc-line text-slate-500">
                  <th className="py-1.5 pr-2">Nhóm thiết bị</th>
                  <th className="py-1.5 pr-2">Kiểm tra / bảo dưỡng định kỳ</th>
                  <th className="py-1.5 pr-2">Nạp sạc / bảo dưỡng chuyên sâu</th>
                  <th className="py-1.5 pr-2">Chu kỳ (tháng)</th>
                  <th className="py-1.5">Căn cứ</th>
                </tr>
              </thead>
              <tbody>
                {ruleRows.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 align-top">
                    <td className="py-2 pr-2 font-bold text-pccc-ink">{r.group}</td>
                    <td className="py-2 pr-2 text-pccc-ink2">{r.inspect}</td>
                    <td className="py-2 pr-2 text-pccc-ink2">{r.service}</td>
                    <td className="py-2 pr-2">
                      <input aria-label={`Chu kỳ ${r.group} (tháng)`} type="number" min="1" className="field min-h-[40px] w-20 px-2 py-1" value={r.value} onChange={(e) => r.set(e.target.value)} />
                    </td>
                    <td className="py-2 text-slate-600">{r.basis}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">Kéo ngang bảng để xem đủ cột trên điện thoại. Chu kỳ dùng để gợi ý hạn sử dụng / bảo dưỡng chuyên sâu và có thể điều chỉnh theo quy định của đơn vị.</p>
        </div>

        <div className="space-y-1 rounded-lg border border-pccc-line bg-slate-50 p-2.5 text-xs text-slate-600">
          <p><b className="text-pccc-ink2">Hạn sử dụng / bảo dưỡng chuyên sâu:</b> bình chữa cháy theo công bố nhà sản xuất (thường 5 năm với bình bột/CO2/gốc nước; 3 năm với một số bình ném); bình không nạp lại được phải tháo bỏ không quá 5 năm kể từ ngày sản xuất.</p>
          <p><b className="text-pccc-ink2">Lưu ý pháp lý:</b> kiểm định phương tiện PCCC theo từng lô (dán tem cũ) đã kết thúc giai đoạn chuyển tiếp ngày 30/6/2026 và được thay bằng Giấy phép lưu thông phương tiện PCCC. Sau mỗi lần bảo quản, bảo dưỡng phải ghi kết quả vào Sổ theo dõi phương tiện PCCC &amp; CNCH (Mẫu số 01, Phụ lục VI Thông tư 36/2025/TT-BCA).</p>
          <p><b className="text-pccc-ink2">Căn cứ:</b> Luật PCCC &amp; CNCH 2024 (55/2024/QH15); Nghị định 105/2025/NĐ-CP (sửa đổi bởi Nghị định 347/2026/NĐ-CP); Thông tư 36/2025/TT-BCA; QCVN 10:2025/BCA; TCVN 7435-2:2004; TCVN 7568-14:2025; TCVN 7026:2025; QTKĐ 06-2016; QTKĐ 07-2016/BLĐTBXH.</p>
        </div>

        <label className="flex items-start gap-2 text-sm font-medium text-pccc-ink2">
          <input type="checkbox" className="mt-0.5 h-5 w-5" checked={paperSign} onChange={(e) => setPaperSign(e.target.checked)} />
          <span>Yêu cầu xác nhận đã ký thẻ giấy khi kiểm tra <span className="font-normal text-slate-600">(nếu bật, mỗi lượt kiểm tra phải tích "đã ký thẻ giấy")</span></span>
        </label>
        <button type="button" className="btn-primary w-full" disabled={busy === 'save'} onClick={() => patch({
          expiry_warning_days: Number(warnDays), require_paper_card_sign: paperSign,
          recharge_cycle_months: { 'bột': Number(cycleBot) || 60, 'CO2': Number(cycleCo2) || 60, 'hộp cứu hỏa': Number(cycleHch) || 12, 'đèn EXIT': Number(cycleExit) || 12, 'chiếu sáng sự cố': Number(cycleCssc) || 12, 'trang thiết bị cá nhân': Number(cycleTtb) || 12 },
        }, 'Đã lưu quy tắc nghiệp vụ.')}>{busy === 'save' ? <Spinner /> : null} Lưu quy tắc</button>
      </section>

      {/* 3. Vị trí trực / khu vực */}
      <section className="panel mb-3 space-y-3 p-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-pccc-ink">Vị trí trực &amp; khu vực</h2>
        <Alert tone="info">Chỉ đổi <b>tên hiển thị</b>. Không đổi mã (code) của vị trí trực / khu vực đã có thiết bị — thiết bị gắn theo mã, đổi mã sẽ làm thiết bị không khớp bộ lọc.</Alert>
        {duties.map((d, i) => (
          <div key={i} className="rounded-xl border border-pccc-line bg-slate-50 p-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor={`duty-code-${i}`}>Mã vị trí trực</label>
                <input id={`duty-code-${i}`} className="field font-mono" value={d.code} onChange={(e) => updateDuty(i, 'code', e.target.value.toUpperCase())} placeholder="VD: DKTT" />
              </div>
              <div>
                <label className="label" htmlFor={`duty-name-${i}`}>Tên vị trí trực</label>
                <input id={`duty-name-${i}`} className="field" value={d.name} onChange={(e) => updateDuty(i, 'name', e.target.value)} />
              </div>
            </div>
            <div className="mt-2 space-y-1.5">
              {d.sub_zones.map((s, j) => (
                <div key={j} className="flex items-end gap-1.5">
                  <div className="w-24 shrink-0">
                    <label className="label" htmlFor={`sub-code-${i}-${j}`}>Mã khu vực</label>
                    <input id={`sub-code-${i}-${j}`} className="field font-mono" value={s.code} onChange={(e) => updateSub(i, j, 'code', e.target.value.toUpperCase())} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <label className="label" htmlFor={`sub-name-${i}-${j}`}>Tên khu vực</label>
                    <input id={`sub-name-${i}-${j}`} className="field" value={s.name} onChange={(e) => updateSub(i, j, 'name', e.target.value)} />
                  </div>
                  <button type="button" className="tap min-h-[48px] min-w-[48px] border border-pccc-line bg-white px-2 text-pccc-redDark" aria-label="Xóa khu vực" onClick={() => removeSub(i, j)} disabled={d.sub_zones.length <= 1}>✕</button>
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <button type="button" className="tap min-h-[44px] px-3 text-sm font-semibold text-pccc-ink2 underline" onClick={() => addSub(i)}>+ Thêm khu vực</button>
              <button type="button" className="tap min-h-[44px] px-3 text-sm text-pccc-redDark" onClick={() => removeDuty(i)}>Xóa vị trí trực</button>
            </div>
          </div>
        ))}
        <button type="button" className="btn-ghost w-full" onClick={addDuty}>+ Thêm vị trí trực</button>
        <button type="button" className="btn-primary w-full" disabled={busy === 'save'} onClick={() => {
          const clean = duties.map((d) => ({ code: d.code.trim().toUpperCase(), name: d.name.trim(), sub_zones: d.sub_zones.map((s) => ({ code: s.code.trim().toUpperCase(), name: s.name.trim() })).filter((s) => s.code && s.name) })).filter((d) => d.code && d.name && d.sub_zones.length);
          if (clean.length !== duties.length || clean.some((d) => d.sub_zones.length !== duties.find((x) => x.code === d.code)?.sub_zones.length)) { setError('Mỗi vị trí trực cần mã, tên và ít nhất 1 khu vực có đủ mã + tên.'); return; }
          patch({ duty_positions: clean }, 'Đã lưu danh mục vị trí trực & khu vực.');
        }}>{busy === 'save' ? <Spinner /> : null} Lưu danh mục vị trí</button>
      </section>

      {/* 4. Admin PIN */}
      <section className="panel mb-3 p-3">
        <button type="button" className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left" aria-expanded={pinOpen} onClick={() => setPinOpen((v) => !v)}>
          <span className="text-sm font-extrabold uppercase tracking-wide text-pccc-ink">Mã PIN quản trị (Admin PIN, 6 chữ số)</span>
          <span aria-hidden className="text-sm text-slate-500">{pinOpen ? '▾' : '▸'}</span>
        </button>
        {pinOpen ? (
          <div className="mt-3 space-y-3">
            <p className="text-xs text-slate-600">Dùng để sửa định danh gốc thiết bị và thực hiện Xóa toàn bộ danh sách thiết bị. Không chia sẻ PIN cho NVVH.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><label className="label" htmlFor="pin-old">PIN hiện tại</label><PasswordField id="pin-old" inputMode="numeric" maxLength={6} className="font-mono" value={pinOld} onChange={(e) => setPinOld(e.target.value.replace(/\D/g, ''))} autoComplete="off" /></div>
              <div><label className="label" htmlFor="pin-new">PIN mới</label><PasswordField id="pin-new" inputMode="numeric" maxLength={6} className="font-mono" value={pinNew} onChange={(e) => setPinNew(e.target.value.replace(/\D/g, ''))} autoComplete="off" /></div>
              <div><label className="label" htmlFor="pin-new2">Nhập lại PIN mới</label><PasswordField id="pin-new2" inputMode="numeric" maxLength={6} className="font-mono" value={pinNew2} onChange={(e) => setPinNew2(e.target.value.replace(/\D/g, ''))} autoComplete="off" /></div>
            </div>
            <button type="button" className="btn-dark w-full" disabled={busy === 'pin' || pinOld.length !== 6 || pinNew.length !== 6} onClick={changePin}>{busy === 'pin' ? <Spinner /> : null} Đổi Admin PIN</button>
          </div>
        ) : null}
      </section>

      {/* 5. Sao lưu */}
      <section className="panel mb-3 space-y-2 p-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-pccc-ink">Sao lưu dữ liệu</h2>
        <p className="text-xs text-slate-600">Tự động sao lưu hằng tuần (thứ Hai 02:00), giữ 8 bản gần nhất trong thư mục <span className="mono">SaoLuu/</span> trên Google Drive.{config?.last_backup_at ? ` Lần gần nhất: ${formatDateTime(config.last_backup_at)}.` : ''}</p>
        <button type="button" className="btn-primary w-full" disabled={busy === 'backup'} onClick={doBackup}>{busy === 'backup' ? <Spinner /> : null} Sao lưu ngay (tạo file .xlsx)</button>
      </section>

      {/* 6. Nhật ký */}
      <section className="panel mb-3 space-y-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-pccc-ink">Nhật ký hoạt động (Audit Log)</h2>
          <button type="button" className="tap min-h-[44px] px-2 text-xs font-semibold text-slate-600 underline" onClick={loadLogs}>Tải lại</button>
        </div>
        <input className="field" placeholder="Lọc theo hành động / người / nội dung…" value={logQ} onChange={(e) => setLogQ(e.target.value)} />
        {logsLoading ? <LoadingBlock /> : (
          <div className="max-h-[360px] space-y-1.5 overflow-y-auto pr-1">
            {filteredLogs.map((l) => (
              <div key={l.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="mono font-bold text-pccc-ink">{l.action}</span>
                  <span className="text-slate-500">{formatDateTime(l.created_at)}</span>
                </div>
                <div className="text-pccc-ink2">{l.actor_name} • {l.entity_type} {l.reason ? `• ${l.reason}` : ''}</div>
                {l.changes_summary ? <div className="mt-0.5 break-words text-slate-500">{l.changes_summary}</div> : null}
              </div>
            ))}
            {filteredLogs.length === 0 ? <p className="py-4 text-center text-sm text-slate-600">Chưa có nhật ký.</p> : null}
          </div>
        )}
      </section>

      {/* 7. Xóa toàn bộ thiết bị */}
      <section className="mb-6 rounded-xl border-2 border-pccc-red bg-pccc-redSoft p-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-pccc-redDark">Vùng nguy hiểm</h2>
        <p className="mt-1 text-xs text-pccc-ink2">Xóa toàn bộ danh sách thiết bị, lượt kiểm tra, lượt thay mới và ảnh minh chứng. Tài khoản, cấu hình và nhật ký được giữ nguyên. Không thể hoàn tác.</p>
        <button type="button" className="mt-2 tap w-full bg-pccc-red px-3 text-sm font-bold text-white hover:bg-pccc-redDark" onClick={() => { setError(''); setResetStep(1); setResetPhrase(''); setResetPin(''); setResetOpen(true); }}>Xóa toàn bộ danh sách thiết bị (Reset)</button>
      </section>

      <Modal open={resetOpen} onClose={() => setResetOpen(false)} title="Xóa toàn bộ danh sách thiết bị (Reset)" tone="danger">
        {resetStep === 1 ? (
          <div className="space-y-3">
            {error ? <Alert>{error}</Alert> : null}
            <p className="text-sm text-pccc-ink2"><b>Lớp 1/2.</b> Gõ chính xác cụm từ xác nhận bên dưới (chữ in hoa, không dấu):</p>
            <div className="rounded-lg bg-slate-100 px-3 py-2 text-center font-mono text-sm font-bold tracking-wide text-pccc-redDark">{RESET_PHRASE}</div>
            <input className="field font-mono" value={resetPhrase} onChange={(e) => setResetPhrase(e.target.value)} placeholder="Nhập cụm từ xác nhận" autoCapitalize="characters" autoCorrect="off" autoComplete="off" />
            <button type="button" className="tap w-full bg-pccc-red text-white hover:bg-pccc-redDark" disabled={resetPhrase !== RESET_PHRASE} onClick={() => { setError(''); setResetStep(2); }}>Tiếp tục — Lớp 2/2</button>
          </div>
        ) : (
          <div className="space-y-3">
            {error ? <Alert>{error}</Alert> : null}
            <p className="text-sm text-pccc-ink2"><b>Lớp 2/2.</b> Nhập Admin PIN để xác nhận xóa vĩnh viễn toàn bộ dữ liệu thiết bị.</p>
            <PasswordField id="reset-pin" inputMode="numeric" maxLength={6} className="font-mono" value={resetPin} onChange={(e) => setResetPin(e.target.value.replace(/\D/g, ''))} placeholder="Mã PIN quản trị (Admin PIN)" autoComplete="off" aria-label="Mã PIN quản trị" />
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" className="btn-ghost w-full" onClick={() => setResetStep(1)}>Quay lại</button>
              <button type="button" className={cn('tap w-full bg-pccc-red text-white hover:bg-pccc-redDark')} disabled={resetPin.length !== 6 || busy === 'reset'} onClick={doReset}>{busy === 'reset' ? <Spinner /> : null} XÓA VĨNH VIỄN</button>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
