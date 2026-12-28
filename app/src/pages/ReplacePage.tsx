import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { callWorkspace, isNetworkError, errorMessage } from '../lib/api';
import { cn, cycleMonthsFor, formatDate, uuid, todayVnYmd } from '../lib/utils';
import { getCachedDevice, getDb } from '../lib/db';
import type { CabinetComponent, DeviceDetail } from '../types';
import { AppShell } from '../components/Layout';
import { Alert, LoadingBlock } from '../components/ui';

function addMonthsYmd(ymd: string, months: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const lastDay = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

function componentsToText(list: CabinetComponent[] | null): string {
  if (!list || !list.length) return '';
  return list.map((c) => `${c.name} | ${c.quantity || 1}`).join('\n');
}
function textToComponents(text: string): CabinetComponent[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const parts = l.split('|');
    const name = (parts[0] || '').trim();
    const q = parts[1] ? Number(parts[1].trim()) : 1;
    return { name, quantity: Number.isFinite(q) && q > 0 ? Math.round(q) : 1, note: '' };
  }).filter((c) => c.name);
}

export default function ReplacePage() {
  const nav = useNavigate();
  const { deviceId = '' } = useParams();
  const { current, auth, config, runSync, refreshSync, onlineEpoch } = useApp();
  const token = auth?.token || '';
  const [detail, setDetail] = useState<DeviceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [actionType, setActionType] = useState<'NEW_REPLACEMENT' | 'RECHARGE_MAINTENANCE'>('RECHARGE_MAINTENANCE');
  const [form, setForm] = useState({
    device_code: '', device_name: '', specifications: '', origin_country: '', commissioned_date: '',
    quantity: '1', inspection_stamp_no: '', last_recharge_date: '', expiry_date: '', total_bulbs: '',
    components: '', confirmed_by_name: '', reason: '',
  });

  useEffect(() => {
    (async () => {
      if (!current || !token) return;
      let res: DeviceDetail | null = null;
      try {
        res = await callWorkspace<DeviceDetail>(current, 'getDevice', { device_id: deviceId }, token);
      } catch (e) {
        // Ngoại tuyến: dùng bản sao thiết bị đã lưu trên máy; thao tác sẽ vào hàng đợi đồng bộ
        if (isNetworkError(e) || (typeof navigator !== 'undefined' && !navigator.onLine)) {
          const cached = await getCachedDevice(current.workspace_id, deviceId).catch(() => null);
          if (cached) res = { device: cached, inspections: [], total_inspections: 0, replacements: [], period: '', duty_positions: [] };
          else setError(errorMessage(e));
        } else {
          setError(errorMessage(e));
        }
      }
      try {
        if (res) {
          setDetail(res);
          const d = res.device;
          setForm({
            device_code: d.device_code || '', device_name: d.device_name || '', specifications: d.specifications || '',
            origin_country: d.origin_country || '', commissioned_date: d.commissioned_date || '',
            quantity: String(d.quantity || 1), inspection_stamp_no: d.inspection_stamp_no || '',
            last_recharge_date: d.last_recharge_date || '', expiry_date: d.expiry_date || '',
            total_bulbs: d.total_bulbs !== null && d.total_bulbs !== undefined ? String(d.total_bulbs) : '',
            components: componentsToText(d.cabinet_components),
            confirmed_by_name: auth?.user.full_name || '', reason: '',
          });
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [current, token, deviceId, auth?.user.full_name, onlineEpoch]);

  const device = detail?.device;
  const isCssc = device?.category === 'CHIEU_SANG_SU_CO';
  const isHch = device?.category === 'HOP_CUU_HOA';

  const cycleMonths = useMemo(
    () => cycleMonthsFor(form.device_name || device?.device_name || '', device?.category || '', config?.recharge_cycle_months),
    [config, form.device_name, device?.device_name, device?.category],
  );

  const suggestExpiry = () => {
    const base = form.last_recharge_date || form.commissioned_date;
    if (!base || !cycleMonths) { setError('Cần có ngày nạp sạc gần nhất (hoặc ngày đưa vào sử dụng) và chu kỳ phù hợp để gợi ý hạn.'); return; }
    setForm((f) => ({ ...f, expiry_date: addMonthsYmd(base, cycleMonths) }));
    setError('');
  };

  const submit = async () => {
    if (!current || !auth || !device) return;
    setError('');
    if (!form.confirmed_by_name.trim()) { setError('Cần nhập họ tên người xác nhận.'); return; }
    setBusy(true);
    try {
      const newFields: Record<string, unknown> = {
        last_recharge_date: form.last_recharge_date || null,
        expiry_date: form.expiry_date || null,
        inspection_stamp_no: form.inspection_stamp_no,
        specifications: form.specifications,
      };
      if (actionType === 'NEW_REPLACEMENT') {
        newFields.device_code = form.device_code.trim();
        newFields.device_name = form.device_name.trim();
        newFields.origin_country = form.origin_country;
        newFields.commissioned_date = form.commissioned_date || null;
        newFields.quantity = Number(form.quantity) || 1;
        if (isCssc) newFields.total_bulbs = form.total_bulbs === '' ? null : Number(form.total_bulbs);
        if (isHch) newFields.cabinet_components = textToComponents(form.components);
      }
      const payload = {
        id: uuid(),
        device_id: device.id,
        action_type: actionType,
        new_fields: newFields,
        reason: form.reason.trim(),
        confirmed_by_name: form.confirmed_by_name.trim(),
      };
      try {
        await callWorkspace(current, 'replaceDevice', payload, token);
        setNotice('Đã ghi nhận thay mới / nạp sạc. Giữ nguyên mã QR và lịch sử kiểm tra.');
        setTimeout(() => nav(`/device/${encodeURIComponent(device.qr_code_id)}`, { replace: true }), 900);
      } catch (e) {
        if (isNetworkError(e)) {
          const db = getDb(current.workspace_id);
          await db.pending_replacements.put({ id: payload.id, created_at: new Date().toISOString(), payload, status: 'pending' });
          await refreshSync();
          runSync().catch(() => undefined);
          setNotice('Đang ngoại tuyến — đã lưu vào hàng đợi, sẽ tự đồng bộ khi có mạng.');
          setTimeout(() => nav(`/device/${encodeURIComponent(device.qr_code_id)}`, { replace: true }), 1200);
        } else {
          throw e;
        }
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <AppShell title="Thay mới / Nạp sạc"><LoadingBlock /></AppShell>;
  if (!device) return <AppShell title="Thay mới / Nạp sạc" back={() => nav(-1)}><Alert>{error || 'Không tìm thấy thiết bị.'}</Alert></AppShell>;

  return (
    <AppShell title="Thay mới / Nạp sạc" subtitle={`${device.qr_code_id} • ${device.device_name}`} back={() => nav(-1)}>
      {error ? <Alert className="mb-3">{error}</Alert> : null}
      {notice ? <Alert tone="success" className="mb-3">{notice}</Alert> : null}

      <div className="panel mb-3 p-3 text-sm text-pccc-ink2">
        <b>Giữ nguyên tem QR:</b> thao tác này dùng lại đúng vị trí <span className="mono font-bold">{device.qr_code_id}</span> và <span className="mono">{device.id}</span> — <b>không in lại tem</b>, lịch sử kiểm tra liền mạch.
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2">
        <button type="button" className={cn('tap border text-sm', actionType === 'RECHARGE_MAINTENANCE' ? 'border-pccc-ink bg-pccc-ink text-white' : 'border-pccc-line bg-white text-pccc-ink')} onClick={() => setActionType('RECHARGE_MAINTENANCE')}>Nạp sạc / Bảo dưỡng</button>
        <button type="button" className={cn('tap border text-sm', actionType === 'NEW_REPLACEMENT' ? 'border-pccc-ink bg-pccc-ink text-white' : 'border-pccc-line bg-white text-pccc-ink')} onClick={() => setActionType('NEW_REPLACEMENT')}>Thay mới thiết bị</button>
      </div>

      <div className="panel space-y-3 p-3">
        {actionType === 'NEW_REPLACEMENT' ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label" htmlFor="rp-code">Mã hiệu mới</label><input id="rp-code" className="field font-mono" value={form.device_code} onChange={(e) => setForm({ ...form, device_code: e.target.value })} /></div>
              <div><label className="label" htmlFor="rp-name">Tên / loại thiết bị mới</label><input id="rp-name" className="field" value={form.device_name} onChange={(e) => setForm({ ...form, device_name: e.target.value })} /></div>
              <div><label className="label" htmlFor="rp-origin">Nước sản xuất</label><input id="rp-origin" className="field" value={form.origin_country} onChange={(e) => setForm({ ...form, origin_country: e.target.value })} /></div>
              <div><label className="label" htmlFor="rp-comm">Ngày đưa vào sử dụng</label><input id="rp-comm" type="date" className="field" value={form.commissioned_date} onChange={(e) => setForm({ ...form, commissioned_date: e.target.value })} /></div>
              <div><label className="label" htmlFor="rp-qty">Số lượng</label><input id="rp-qty" type="number" min="1" className="field" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></div>
              {isCssc ? <div><label className="label" htmlFor="rp-bulbs">Tổng số bóng (CSSC)</label><input id="rp-bulbs" type="number" min="0" className="field" value={form.total_bulbs} onChange={(e) => setForm({ ...form, total_bulbs: e.target.value })} /></div> : null}
            </div>
            {isHch ? (
              <div>
                <label className="label" htmlFor="rp-comp">Thiết bị trong tủ (mỗi dòng: Tên | Số lượng)</label>
                <textarea id="rp-comp" className="field min-h-[84px] font-mono text-xs" value={form.components} onChange={(e) => setForm({ ...form, components: e.target.value })} />
              </div>
            ) : null}
          </>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="rp-spec">Quy cách / ký hiệu kỹ thuật</label><input id="rp-spec" className="field" value={form.specifications} onChange={(e) => setForm({ ...form, specifications: e.target.value })} /></div>
          <div><label className="label" htmlFor="rp-stamp">Số tem kiểm định PCCC</label><input id="rp-stamp" className="field font-mono" value={form.inspection_stamp_no} onChange={(e) => setForm({ ...form, inspection_stamp_no: e.target.value })} /></div>
          <div><label className="label" htmlFor="rp-last">Ngày nạp sạc gần nhất</label><input id="rp-last" type="date" max={todayVnYmd()} className="field" value={form.last_recharge_date} onChange={(e) => setForm({ ...form, last_recharge_date: e.target.value })} /></div>
          <div>
            <label className="label" htmlFor="rp-exp">Hạn sử dụng / bảo dưỡng chuyên sâu</label>
            <input id="rp-exp" type="date" className="field" value={form.expiry_date} onChange={(e) => setForm({ ...form, expiry_date: e.target.value })} />
            {cycleMonths > 0 ? (
              <button type="button" className="mt-1 text-xs font-semibold text-pccc-redDark underline" onClick={suggestExpiry}>
                Gợi ý hạn: nạp sạc + {cycleMonths} tháng → {form.last_recharge_date || form.commissioned_date ? formatDate(addMonthsYmd(form.last_recharge_date || form.commissioned_date, cycleMonths)) : '—'}
              </button>
            ) : null}
          </div>
        </div>

        <div>
          <label className="label" htmlFor="rp-by">Họ tên người xác nhận</label>
          <input id="rp-by" className="field" value={form.confirmed_by_name} onChange={(e) => setForm({ ...form, confirmed_by_name: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="rp-reason">Lý do / ghi chú</label>
          <textarea id="rp-reason" className="field min-h-[72px]" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="VD: Nạp sạc định kỳ; thay bình mới do móp vỏ…" />
        </div>
        <button type="button" className="btn-primary w-full" disabled={busy} onClick={submit}>
          {busy ? 'Đang lưu…' : actionType === 'NEW_REPLACEMENT' ? 'Xác nhận thay mới (giữ nguyên QR)' : 'Xác nhận nạp sạc / bảo dưỡng'}
        </button>
      </div>
    </AppShell>
  );
}
