import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useApp, canManage, isOwner } from '../state/AppContext';
import { callWorkspace, errorMessage, isNetworkError } from '../lib/api';
import { getCachedDevice } from '../lib/db';
import { categoryLabel, cn, daysUntil, formatDate, formatDateTime, formatPeriod, formatPeriodLabel, currentAppBase } from '../lib/utils';
import type { DeviceDetail, Inspection } from '../types';
import { AppShell } from '../components/Layout';
import { Alert, ConfirmDialog, InfoRow, LoadingBlock, Modal, ResultBadge, StatusBadge } from '../components/ui';
import { downloadTagPng, printTagsPdf } from '../lib/printTags';
import { QrImage } from '../components/QrImage';
import { buildCardUrl } from '../lib/qr';

export default function DeviceDetailPage() {
  const nav = useNavigate();
  const { qr = '' } = useParams();
  const { current, auth, config, onlineEpoch } = useApp();
  const token = auth?.token || '';
  const role = auth?.user.role;
  const [detail, setDetail] = useState<DeviceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [history, setHistory] = useState<Inspection[] | null>(null);
  const [voidTarget, setVoidTarget] = useState<Inspection | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [decommOpen, setDecommOpen] = useState(false);
  const [decommReason, setDecommReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!current || !token) return;
    setError('');
    try {
      const res = await callWorkspace<DeviceDetail>(current, 'getDevice', { qr_code_id: qr, device_id: qr }, token);
      setDetail(res);
    } catch (e) {
      // Ngoại tuyến: dùng bản sao thiết bị đã lưu trên máy
      const cached = isNetworkError(e) || (typeof navigator !== 'undefined' && !navigator.onLine)
        ? await getCachedDevice(current.workspace_id, qr).catch(() => null)
        : null;
      if (cached) setDetail({ device: cached, inspections: [], total_inspections: 0, replacements: [], period: '', duty_positions: config?.duty_positions || [] });
      else setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [current, token, qr, onlineEpoch, config]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <AppShell title="Chi tiết thiết bị"><LoadingBlock /></AppShell>;
  if (!detail) {
    return (
      <AppShell title="Chi tiết thiết bị" back={() => nav(-1)}>
        <Alert>{error || 'Không tìm thấy thiết bị.'}</Alert>
      </AppShell>
    );
  }

  const d = detail.device;
  const appBase = config?.app_base_url || current?.app_base_url || currentAppBase();
  const days = daysUntil(d.expiry_date);
  const decommissioned = !!d.decommissioned_at;

  const loadHistory = async () => {
    if (!current) return;
    try {
      const res = await callWorkspace<{ total: number; inspections: Inspection[] }>(current, 'getInspectionHistory', { device_id: d.id, limit: 200 }, token);
      setHistory(res.inspections);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const doVoid = async () => {
    if (!current || !voidTarget) return;
    if (!voidReason.trim()) { setError('Cần nhập lý do đính chính.'); return; }
    setBusy(true);
    try {
      await callWorkspace(current, 'voidInspection', { record_id: voidTarget.id, reason: voidReason.trim() }, token);
      setVoidTarget(null);
      setVoidReason('');
      setNotice('Đã đính chính (vô hiệu) bản ghi kiểm tra.');
      setHistory(null);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const doDecommission = async () => {
    if (!current) return;
    if (!decommReason.trim()) { setError('Cần nhập lý do thu hồi.'); return; }
    setBusy(true);
    try {
      await callWorkspace(current, 'decommissionDevice', { device_id: d.id, reason: decommReason.trim() }, token);
      setDecommOpen(false);
      setDecommReason('');
      setNotice('Đã thu hồi vị trí. Mã QR cũ không dùng lại cho vị trí khác.');
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const doRestore = async () => {
    if (!current) return;
    setBusy(true);
    try {
      await callWorkspace(current, 'restoreDevice', { device_id: d.id, reason: 'Khôi phục vị trí' }, token);
      setNotice('Đã khôi phục vị trí.');
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const printSingle = async () => {
    if (!config || !current) return;
    try {
      await downloadTagPng({ device: d, config, apiUrl: current.api_url, appBase });
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const printPdf = async () => {
    if (!config || !current) return;
    try {
      await printTagsPdf([d], { config, apiUrl: current.api_url, appBase }, `Tem_QR_${d.qr_code_id}.pdf`);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const cardUrl = current && config ? buildCardUrl(appBase, current.api_url, config.tenant_id, d.qr_code_id) : '';

  return (
    <AppShell title={d.device_name || 'Thiết bị'} subtitle={`${d.qr_code_id} • ${d.device_code}`} back={() => nav(-1)}>
      {error ? <Alert className="mb-3">{error}</Alert> : null}
      {notice ? <Alert tone="success" className="mb-3">{notice}</Alert> : null}

      <div className="tag-card mb-3 p-4 pl-5" style={{ ['--tag-color' as string]: d.computed_status === 'DEFECTIVE' ? '#DC2626' : (d.computed_status === 'EXPIRED' || d.computed_status === 'EXPIRING_SOON') ? '#F59E0B' : d.computed_status === 'DECOMMISSIONED' ? '#64748B' : '#16A34A' }}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold leading-tight text-pccc-ink">{d.device_name}</h2>
            <div className="mono text-lg font-bold leading-tight text-pccc-redDark">{d.device_code || '—'}</div>
            <div className="mono text-sm font-semibold text-pccc-ink">{d.qr_code_id}</div>
            <div className="mt-1 text-xs text-slate-600">{categoryLabel(d.category)} • {d.sub_zone}</div>
          </div>
          <div className="shrink-0"><StatusBadge status={d.computed_status} /></div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          {d.expiry_date ? (
            <span className={cn('rounded-md border px-2 py-1 font-bold', days !== null && days < 0 ? 'border-pccc-red bg-pccc-redSoft text-pccc-redDark' : days !== null && days <= (config?.expiry_warning_days || 90) ? 'border-pccc-amber bg-pccc-amberSoft text-pccc-amberDark' : 'border-pccc-green bg-pccc-greenSoft text-pccc-greenDark')}>
              Hạn: {formatDate(d.expiry_date)} {days !== null ? (days < 0 ? `(quá hạn ${-days} ngày)` : `(còn ${days} ngày)`) : ''}
            </span>
          ) : <span className="rounded-md border border-slate-300 bg-slate-100 px-2 py-1 font-semibold text-slate-600">Chưa nhập hạn sử dụng</span>}
          {d.last_inspected_at ? <span className="rounded-md border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-700">Kiểm tra gần nhất: {formatDateTime(d.last_inspected_at)}</span> : null}
        </div>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2">
        {!decommissioned ? (
          <button type="button" className="btn-primary col-span-2" onClick={() => nav(`/inspect/${encodeURIComponent(d.id)}`)}>Kiểm tra thiết bị này</button>
        ) : (
          <div className="col-span-2 rounded-lg border border-slate-400 bg-slate-200 px-3 py-2 text-sm font-semibold text-slate-700">Đã thu hồi — ngừng sử dụng ({formatDate(d.decommissioned_at)})</div>
        )}
        {canManage(role) && !decommissioned ? (
          <button type="button" className="btn-dark" onClick={() => nav(`/replace/${encodeURIComponent(d.id)}`)}>Thay mới / Nạp sạc</button>
        ) : null}
        {canManage(role) ? (
          <button type="button" className={cn('btn-ghost', decommissioned && 'col-span-2')} onClick={() => nav(`/device/${encodeURIComponent(d.qr_code_id)}/edit`)}>Sửa thông tin thiết bị</button>
        ) : null}
        <button type="button" className="btn-ghost" onClick={printSingle}>Tải tem PNG</button>
        <button type="button" className="btn-ghost" onClick={printPdf}>In tem PDF</button>
        {canManage(role) && !decommissioned ? (
          <button type="button" className="btn-danger-outline col-span-2" onClick={() => { setDecommOpen(true); setDecommReason(''); }}>Thu hồi vị trí (ngừng sử dụng)</button>
        ) : null}
        {canManage(role) && decommissioned ? (
          <button type="button" className="btn-green col-span-2" disabled={busy} onClick={doRestore}>Khôi phục vị trí</button>
        ) : null}
      </div>

      <div className="panel mb-3 p-4">
        <h3 className="mb-1 text-sm font-extrabold text-pccc-ink">Thông tin thiết bị</h3>
        <InfoRow label="Vị trí trực" value={detail.duty_positions.find((p) => p.code === d.duty_position)?.name || d.duty_position} />
        <InfoRow label="Khu vực" value={d.sub_zone} />
        <InfoRow label="Cao trình / nhóm" value={d.elevation_section} />
        <InfoRow label="Phòng, hành lang" value={d.room_corridor} />
        <InfoRow label="Vị trí đặt" value={d.location_detail} />
        <InfoRow label="Nước sản xuất" value={d.origin_country} />
        <InfoRow label="Ngày đưa vào sử dụng" value={d.commissioned_date ? formatDate(d.commissioned_date) : ''} />
        <InfoRow label="Số tem kiểm định" value={d.inspection_stamp_no} mono />
        <InfoRow label="Ngày nạp sạc gần nhất" value={d.last_recharge_date ? formatDate(d.last_recharge_date) : ''} />
        <InfoRow label="Hạn sử dụng / bảo dưỡng chuyên sâu" value={d.expiry_date ? formatDate(d.expiry_date) : ''} />
        <InfoRow label="Quy cách kỹ thuật" value={d.specifications} />
        <InfoRow label="Số lượng" value={String(d.quantity || 1)} />
        {d.total_bulbs !== null ? <InfoRow label="Tổng số bóng (CSSC)" value={String(d.total_bulbs)} /> : null}
        {d.cabinet_components && d.cabinet_components.length ? (
          <InfoRow label="Thiết bị trong tủ" value={<ul className="list-disc pl-4">{d.cabinet_components.map((c, i) => <li key={i}>{c.name}{c.quantity > 1 ? ` × ${c.quantity}` : ''}</li>)}</ul>} />
        ) : null}
        <InfoRow label="Ghi chú phối hợp" value={d.coordination_note} />
        <InfoRow label="Ghi chú kiểm tra gần nhất" value={d.last_note} />
        {decommissioned ? <InfoRow label="Lý do thu hồi" value={d.decommissioned_reason} /> : null}
      </div>

      {cardUrl ? (
        <div className="panel mb-3 flex items-center gap-3 p-3">
          <QrImage text={cardUrl} size={124} />
          <div className="min-w-0 text-xs text-slate-600">
            <div className="font-bold text-pccc-ink">QR tem thiết bị (thẻ công khai)</div>
            <div className="mt-1 break-all font-mono text-[10px]">{cardUrl}</div>
            <button type="button" className="mt-1 font-semibold text-pccc-redDark underline" onClick={() => nav(`/card?d=${new URL(cardUrl.replace('#/', '')).searchParams.get('d') || ''}`)}>Mở thẻ điện tử</button>
          </div>
        </div>
      ) : null}

      <div className="panel mb-3 p-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-pccc-ink">12 kỳ kiểm tra gần nhất</h3>
          <span className="text-xs text-slate-500">Tổng {detail.total_inspections} lượt</span>
        </div>
        {detail.inspections.length === 0 ? <p className="text-sm text-slate-600">Chưa có bản ghi kiểm tra.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-pccc-line text-slate-500">
                  <th className="py-1.5 pr-2">Kỳ</th>
                  <th className="py-1.5 pr-2">Ngày giờ</th>
                  <th className="py-1.5 pr-2">Kết quả</th>
                  <th className="py-1.5 pr-2">Người kiểm tra</th>
                  <th className="py-1.5">Ghi chú</th>
                </tr>
              </thead>
              <tbody>
                {detail.inspections.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 align-top">
                    <td className="py-2 pr-2 font-semibold">{formatPeriodLabel(r.inspection_month)}</td>
                    <td className="py-2 pr-2">{formatDateTime(r.captured_at_device)}</td>
                    <td className="py-2 pr-2"><ResultBadge result={r.result} /></td>
                    <td className="py-2 pr-2">{r.inspector_name}</td>
                    <td className="py-2">
                      {r.yellow_gauge_note ? <span className="font-semibold text-pccc-amberDark">Vàng - Đạt. </span> : null}
                      {r.note || ''}
                      {r.cssc_total_bulbs !== null && r.cssc_total_bulbs !== undefined ? <span className="block">Bóng: {r.cssc_passed_bulbs}/{r.cssc_total_bulbs} đạt</span> : null}
                      {r.evidence_images?.length ? <span className="block text-slate-500">{r.evidence_images.length} ảnh</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <button type="button" className="btn-ghost mt-3 w-full min-h-[44px] text-sm" onClick={loadHistory}>Xem toàn bộ lịch sử (kể cả bản ghi đã vô hiệu)</button>
      </div>

      {history ? (
        <div className="panel mb-3 p-4">
          <h3 className="mb-2 text-sm font-extrabold text-pccc-ink">Toàn bộ lịch sử kiểm tra ({history.length})</h3>
          <div className="space-y-2">
            {history.map((r) => (
              <div key={r.id} className={cn('rounded-lg border p-2.5 text-xs', r.voided ? 'border-slate-300 bg-slate-100' : 'border-pccc-line bg-white')}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold">{formatPeriodLabel(r.inspection_month)} • {formatDateTime(r.captured_at_device)}</span>
                  <span className="flex items-center gap-2">
                    <ResultBadge result={r.result} />
                    {r.voided ? <span className="rounded bg-slate-300 px-1.5 py-0.5 font-bold text-slate-700">Đã vô hiệu</span> : null}
                    {isOwner(role) && !r.voided ? (
                      <button type="button" className="font-bold text-pccc-redDark underline" onClick={() => { setVoidTarget(r); setVoidReason(''); }}>Đính chính</button>
                    ) : null}
                  </span>
                </div>
                <div className="mt-1 text-slate-600">{r.inspector_name} • {r.note || 'Không ghi chú'}</div>
                {r.voided ? <div className="mt-1 text-slate-600">Lý do: {r.void_reason} ({r.voided_by}, {formatDateTime(r.voided_at)})</div> : null}
                {r.evidence_images?.length ? (
                  <div className="mt-1 flex flex-wrap gap-2">
                    {r.evidence_images.map((img, i) => img.url ? <a key={i} className="font-semibold text-pccc-redDark underline" href={img.url} target="_blank" rel="noreferrer">Ảnh {i + 1}</a> : null)}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {detail.replacements.length > 0 ? (
        <div className="panel mb-3 p-4">
          <h3 className="mb-2 text-sm font-extrabold text-pccc-ink">Lịch sử thay mới / nạp sạc</h3>
          <div className="space-y-2">
            {detail.replacements.map((rp) => (
              <div key={rp.id} className="rounded-lg border border-pccc-line p-2.5 text-xs">
                <div className="font-bold text-pccc-ink">{rp.action_type === 'NEW_REPLACEMENT' ? 'Thay mới thiết bị' : 'Nạp sạc / Bảo dưỡng'} • {formatDateTime(rp.replaced_at)}</div>
                <div className="mt-0.5 text-slate-600">Xác nhận: {rp.confirmed_by_name}{rp.reason ? ` • Lý do: ${rp.reason}` : ''}</div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <Modal open={!!voidTarget} title="Đính chính bản ghi kiểm tra" onClose={() => setVoidTarget(null)} tone="danger">
        <p className="mb-2 text-sm text-pccc-ink2">Bản ghi <b>{formatPeriodLabel(voidTarget?.inspection_month)}</b> ({formatDateTime(voidTarget?.captured_at_device)}) sẽ được đánh dấu "Đã vô hiệu" và không tính vào KPI. Bản ghi không bị xoá.</p>
        <label className="label" htmlFor="void-reason">Lý do đính chính</label>
        <textarea id="void-reason" className="field min-h-[84px]" value={voidReason} onChange={(e) => setVoidReason(e.target.value)} placeholder="VD: Quét nhầm thiết bị" />
        <div className="mt-3 flex gap-2">
          <button type="button" className="btn-ghost flex-1" onClick={() => setVoidTarget(null)}>Huỷ</button>
          <button type="button" className="tap flex-1 bg-pccc-red text-white" disabled={busy || !voidReason.trim()} onClick={doVoid}>Xác nhận vô hiệu</button>
        </div>
      </Modal>

      <ConfirmDialog
        open={decommOpen}
        title="Thu hồi vị trí"
        danger
        busy={busy}
        confirmLabel="Thu hồi"
        onCancel={() => setDecommOpen(false)}
        onConfirm={doDecommission}
        message={<>
          <p>Vị trí <b className="mono">{d.qr_code_id}</b> sẽ bị đánh dấu "Đã thu hồi — ngừng sử dụng". Mã QR cũ không được cấp lại cho vị trí khác.</p>
          <label className="label mt-3" htmlFor="decomm-reason">Lý do thu hồi</label>
          <textarea id="decomm-reason" className="field min-h-[72px]" value={decommReason} onChange={(e) => setDecommReason(e.target.value)} placeholder="VD: Tháo bình đưa đi nạp sạc tập trung" />
        </>}
      />
    </AppShell>
  );
}
