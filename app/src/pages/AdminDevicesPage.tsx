import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApp, canManage } from '../state/AppContext';
import { callWorkspace, errorMessage } from '../lib/api';
import { CATEGORY_LABELS, CATEGORY_ORDER } from '../data/checklists';
import { cn, currentAppBase, cycleMonthsFor, downloadDataUrl, formatDateTime, uuid } from '../lib/utils';
import { ALL_SUB_ZONES, parseWorkbookToRows, type ImportRow } from '../lib/excelImport';
import { downloadTagPng, printTagsPdf } from '../lib/printTags';
import { buildCardUrl } from '../lib/qr';
import type { Category, Device, DeviceDetail, ImportResult } from '../types';
import { AppShell } from '../components/Layout';
import { Alert, LoadingBlock, Spinner, StatusBadge } from '../components/ui';
import { QrImage } from '../components/QrImage';
import { PasswordField } from '../components/PasswordField';

const TABS = [
  { id: 'devices', label: 'Danh sách' },
  { id: 'add', label: 'Thêm vị trí' },
  { id: 'print', label: 'In tem QR' },
  { id: 'bulk', label: 'Nhập hạn hàng loạt' },
  { id: 'import', label: 'Nhập Excel (Import)' },
  { id: 'export', label: 'Xuất báo cáo (Export)' },
  { id: 'decommissioned', label: 'Đã thu hồi' },
];

/** 7 mục chia 3 hàng (3 – 2 – 2), dàn đều theo bề ngang */
const TAB_ROWS = [TABS.slice(0, 3), TABS.slice(3, 5), TABS.slice(5, 7)];

function addMonthsYmd(ymd: string, months: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const lastDay = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

function useSubZones(duty: string) {
  const { config } = useApp();
  return useMemo(() => {
    const out: Array<{ code: string; name: string; duty: string }> = [];
    (config?.duty_positions || []).forEach((p) => {
      if (!duty || p.code === duty) p.sub_zones.forEach((s) => out.push({ code: s.code, name: s.name, duty: p.code }));
    });
    return out;
  }, [config, duty]);
}

/* ------------------------------ Tab: Danh sách ------------------------------ */
function DevicesTab({ onGo }: { onGo: (tab: string) => void }) {
  const nav = useNavigate();
  const { current, auth, onlineEpoch } = useApp();
  const token = auth?.token || '';
  const [q, setQ] = useState('');
  const [list, setList] = useState<Device[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!current || !token) return;
    setLoading(true);
    setError('');
    try {
      const res = await callWorkspace<{ devices: Device[] }>(current, 'listDevices', { filters: { search: q.trim() || undefined } }, token);
      setList(res.devices || []);
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  }, [current, token, q, onlineEpoch]);

  useEffect(() => { const t = window.setTimeout(load, 250); return () => window.clearTimeout(t); }, [load]);

  return (
    <div>
      {error ? <Alert className="mb-2">{error}</Alert> : null}
      <div className="mb-2 flex gap-2">
        <input className="field" placeholder="Tìm mã QR / mã hiệu / vị trí…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className="btn-primary shrink-0 px-3" onClick={() => onGo('add')}>+ Thêm</button>
      </div>
      {loading && list.length === 0 ? <LoadingBlock /> : (
        <div className="space-y-2">
          {list.slice(0, 80).map((d) => (
            <button key={d.id} type="button" onClick={() => nav(`/device/${encodeURIComponent(d.qr_code_id)}`)} className="tag-card block w-full p-3 pl-4 text-left">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="mono text-xs font-semibold text-slate-600">{d.qr_code_id} • {d.device_code}</div>
                  <div className="truncate text-sm font-bold text-pccc-ink">{d.device_name}</div>
                  <div className="truncate text-xs text-slate-600">{d.sub_zone} • {d.room_corridor} {d.location_detail}</div>
                </div>
                <StatusBadge status={d.computed_status} short />
              </div>
            </button>
          ))}
          {!loading && list.length === 0 ? <div className="panel p-6 text-center text-sm text-slate-600">Không có thiết bị.</div> : null}
          {list.length > 80 ? <p className="text-center text-xs text-slate-500">Hiển thị 80/{list.length} — dùng ô tìm kiếm để lọc thêm.</p> : null}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Tab: Thêm / Sửa ------------------------------ */
interface DeviceFormState {
  duty_position: string; sub_zone: string; category: Category; device_name: string; device_code: string;
  room_corridor: string; location_detail: string; elevation_section: string; origin_country: string;
  commissioned_date: string; quantity: string; expiry_date: string; last_recharge_date: string;
  specifications: string; inspection_stamp_no: string; total_bulbs: string; components: string;
}

const EMPTY_FORM: DeviceFormState = {
  duty_position: '', sub_zone: '', category: 'BINH_CHUA_CHAY', device_name: '', device_code: '',
  room_corridor: '', location_detail: '', elevation_section: '', origin_country: '', commissioned_date: '',
  quantity: '1', expiry_date: '', last_recharge_date: '', specifications: '', inspection_stamp_no: '',
  total_bulbs: '', components: '',
};

function deviceToForm(d: Device): DeviceFormState {
  return {
    duty_position: d.duty_position, sub_zone: d.sub_zone, category: d.category,
    device_name: d.device_name || '', device_code: d.device_code || '',
    room_corridor: d.room_corridor || '', location_detail: d.location_detail || '',
    elevation_section: d.elevation_section || '', origin_country: d.origin_country || '',
    commissioned_date: d.commissioned_date || '', quantity: String(d.quantity || 1),
    expiry_date: d.expiry_date || '', last_recharge_date: d.last_recharge_date || '',
    specifications: d.specifications || '', inspection_stamp_no: d.inspection_stamp_no || '',
    total_bulbs: d.total_bulbs !== null && d.total_bulbs !== undefined ? String(d.total_bulbs) : '',
    components: (d.cabinet_components || []).map((c) => `${c.name} | ${c.quantity || 1}`).join('\n'),
  };
}

function textToComponents(text: string) {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const p = l.split('|');
    const q = p[1] ? Number(p[1].trim()) : 1;
    return { name: (p[0] || '').trim(), quantity: Number.isFinite(q) && q > 0 ? Math.round(q) : 1, note: '' };
  }).filter((c) => c.name);
}

export function AddEditTab({ mode, qrParam, onSaved }: { mode: 'add' | 'edit'; qrParam: string; onSaved?: () => void }) {
  const { current, auth, config } = useApp();
  const token = auth?.token || '';
  const [form, setForm] = useState<DeviceFormState>({ ...EMPTY_FORM, duty_position: config?.duty_positions?.[0]?.code || '', sub_zone: config?.duty_positions?.[0]?.sub_zones?.[0]?.code || '' });
  const [original, setOriginal] = useState<Device | null>(null);
  const [adminPin, setAdminPin] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(mode === 'edit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<Device | null>(null);
  const subZones = useSubZones(form.duty_position);

  useEffect(() => {
    if (mode !== 'edit' || !current || !token || !qrParam) return;
    (async () => {
      try {
        const res = await callWorkspace<DeviceDetail>(current, 'getDevice', { qr_code_id: qrParam }, token);
        setOriginal(res.device);
        setForm(deviceToForm(res.device));
      } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
    })();
  }, [mode, current, token, qrParam]);

  const masterChanged = useMemo(() => {
    if (!original) return false;
    return form.device_code !== (original.device_code || '') || form.device_name !== (original.device_name || '') ||
      form.duty_position !== original.duty_position || form.sub_zone !== original.sub_zone ||
      form.category !== original.category || form.room_corridor !== (original.room_corridor || '') ||
      form.location_detail !== (original.location_detail || '') || form.elevation_section !== (original.elevation_section || '');
  }, [form, original]);

  const set = (k: keyof DeviceFormState, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    if (!current) return;
    setError('');
    if (!form.device_code.trim() || !form.device_name.trim()) { setError('Cần nhập mã hiệu và tên/loại thiết bị.'); return; }
    if (mode === 'edit' && masterChanged && !adminPin.trim()) { setError('Sửa thông tin định danh gốc (mã hiệu, vị trí, loại) bắt buộc nhập Admin PIN.'); return; }
    setBusy(true);
    try {
      const device: Record<string, unknown> = {
        device_code: form.device_code.trim(), device_name: form.device_name.trim(),
        duty_position: form.duty_position, sub_zone: form.sub_zone, category: form.category,
        room_corridor: form.room_corridor.trim(), location_detail: form.location_detail.trim(),
        elevation_section: form.elevation_section.trim(), origin_country: form.origin_country.trim(),
        commissioned_date: form.commissioned_date || null, quantity: Number(form.quantity) || 1,
        expiry_date: form.expiry_date || null, last_recharge_date: form.last_recharge_date || null,
        specifications: form.specifications.trim(), inspection_stamp_no: form.inspection_stamp_no.trim(),
        total_bulbs: form.category === 'CHIEU_SANG_SU_CO' && form.total_bulbs !== '' ? Number(form.total_bulbs) : null,
        cabinet_components: form.category === 'HOP_CUU_HOA' ? textToComponents(form.components) : null,
      };
      if (mode === 'edit' && original) device.id = original.id;
      const res = await callWorkspace<{ device: Device; created?: boolean; updated?: boolean; unchanged?: boolean }>(current, 'upsertDevice', {
        device, admin_pin: adminPin || undefined, reason: reason.trim() || (mode === 'add' ? 'Thêm vị trí mới' : 'Sửa thông tin thiết bị'),
      }, token);
      if (mode === 'add') {
        setCreated(res.device);
        setForm({ ...EMPTY_FORM, duty_position: form.duty_position, sub_zone: form.sub_zone });
      } else {
        setOriginal(res.device);
        setAdminPin('');
        if (res.unchanged) setError('Không có thay đổi nào.');
        else if (onSaved) onSaved();
        else alert('Đã lưu thay đổi thiết bị.');
      }
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  const appBase = config?.app_base_url || current?.app_base_url || currentAppBase();

  if (loading) return <LoadingBlock />;

  return (
    <div className="space-y-3">
      {error ? <Alert>{error}</Alert> : null}
      {created && current && config ? (
        <div className="panel p-4 text-center">
          <div className="text-sm font-bold text-pccc-greenDark">✔ Đã tạo vị trí mới — in tem QR 1 lần</div>
          <div className="mono mt-1 text-lg font-extrabold text-pccc-redDark">{created.qr_code_id}</div>
          <div className="mt-1 text-sm font-semibold text-pccc-ink">{created.device_name} • {created.device_code}</div>
          <div className="mt-3 flex justify-center"><QrImage text={buildCardUrl(appBase, current.api_url, config.tenant_id, created.qr_code_id)} size={170} /></div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" className="btn-dark" onClick={() => downloadTagPng({ device: created, config, apiUrl: current.api_url, appBase }).catch((e) => setError(errorMessage(e)))}>Tải tem PNG</button>
            <button type="button" className="btn-ghost" onClick={() => printTagsPdf([created], { config, apiUrl: current.api_url, appBase }).catch((e) => setError(errorMessage(e)))}>In tem PDF</button>
          </div>
          <button type="button" className="mt-2 text-xs font-semibold text-slate-600 underline" onClick={() => setCreated(null)}>Đóng &amp; thêm vị trí khác</button>
        </div>
      ) : null}

      {mode === 'edit' && !qrParam ? <Alert tone="info">Chọn thiết bị từ danh sách (tab Danh sách) rồi bấm "Sửa thông tin", hoặc mở từ màn hình chi tiết thiết bị.</Alert> : null}


      {(mode === 'add' || qrParam) ? (
        <div className="panel space-y-3 p-3">
          {mode === 'edit' && original ? (
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
              <span className="mono font-bold">{original.qr_code_id}</span> — mã QR giữ nguyên khi sửa (không in lại tem).
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="dv-duty">Vị trí trực</label>
              <select id="dv-duty" className="field" value={form.duty_position} onChange={(e) => { const v = e.target.value; const first = (config?.duty_positions || []).find((p) => p.code === v)?.sub_zones?.[0]?.code || ''; setForm((f) => ({ ...f, duty_position: v, sub_zone: first })); }}>
                {(config?.duty_positions || []).map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="dv-sub">Khu vực (sub_zone)</label>
              <select id="dv-sub" className="field" value={form.sub_zone} onChange={(e) => set('sub_zone', e.target.value)}>
                {subZones.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="dv-cat">Nhóm thiết bị</label>
              <select id="dv-cat" className="field" value={form.category} onChange={(e) => set('category', e.target.value)}>
                {CATEGORY_ORDER.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="dv-code">Mã hiệu</label>
              <input id="dv-code" className="field font-mono" value={form.device_code} onChange={(e) => set('device_code', e.target.value)} placeholder="VD: VH.BB.124.126" />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="dv-name">Tên / loại thiết bị</label>
              <input id="dv-name" className="field" value={form.device_name} onChange={(e) => set('device_name', e.target.value)} placeholder="VD: Bình bột MFZ8" />
            </div>
            <div>
              <label className="label" htmlFor="dv-room">Phòng, hành lang</label>
              <input id="dv-room" className="field" value={form.room_corridor} onChange={(e) => set('room_corridor', e.target.value)} placeholder="VD: HL 8-17" />
            </div>
            <div>
              <label className="label" htmlFor="dv-loc">Vị trí đặt</label>
              <input id="dv-loc" className="field" value={form.location_detail} onChange={(e) => set('location_detail', e.target.value)} placeholder="VD: Cạnh cửa phòng 8-18" />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="dv-elev">Cao trình / nhóm (elevation_section)</label>
              <input id="dv-elev" className="field" value={form.elevation_section} onChange={(e) => set('elevation_section', e.target.value)} placeholder="VD: I. Cao trình từ 122,90 đến 126,05m - Khu vực Nhà máy" />
            </div>
            <div>
              <label className="label" htmlFor="dv-origin">Nước sản xuất</label>
              <input id="dv-origin" className="field" value={form.origin_country} onChange={(e) => set('origin_country', e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="dv-comm">Ngày đưa vào sử dụng</label>
              <input id="dv-comm" type="date" className="field" value={form.commissioned_date} onChange={(e) => set('commissioned_date', e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="dv-qty">Số lượng</label>
              <input id="dv-qty" type="number" min="1" className="field" value={form.quantity} onChange={(e) => set('quantity', e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="dv-stamp">Số tem kiểm định</label>
              <input id="dv-stamp" className="field font-mono" value={form.inspection_stamp_no} onChange={(e) => set('inspection_stamp_no', e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="dv-last">Ngày nạp sạc gần nhất</label>
              <input id="dv-last" type="date" className="field" value={form.last_recharge_date} onChange={(e) => set('last_recharge_date', e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="dv-exp">Hạn sử dụng / bảo dưỡng chuyên sâu</label>
              <input id="dv-exp" type="date" className="field" value={form.expiry_date} onChange={(e) => set('expiry_date', e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="dv-spec">Quy cách / ký hiệu kỹ thuật</label>
              <input id="dv-spec" className="field" value={form.specifications} onChange={(e) => set('specifications', e.target.value)} />
            </div>
            {form.category === 'CHIEU_SANG_SU_CO' ? (
              <div>
                <label className="label" htmlFor="dv-bulbs">Tổng số bóng (CSSC)</label>
                <input id="dv-bulbs" type="number" min="0" className="field" value={form.total_bulbs} onChange={(e) => set('total_bulbs', e.target.value)} />
              </div>
            ) : null}
            {form.category === 'HOP_CUU_HOA' ? (
              <div className="sm:col-span-2">
                <label className="label" htmlFor="dv-comp">Thiết bị trong tủ (mỗi dòng: Tên | Số lượng)</label>
                <textarea id="dv-comp" className="field min-h-[84px] font-mono text-xs" value={form.components} onChange={(e) => set('components', e.target.value)} placeholder={'Van tay trên | 1\nLăng, vòi trên | 1'} />
              </div>
            ) : null}
          </div>

          {mode === 'edit' ? (
            <>
              <div>
                <label className="label" htmlFor="dv-pin">Admin PIN {masterChanged ? <span className="text-pccc-redDark">(bắt buộc — đang sửa định danh gốc)</span> : <span className="font-normal text-slate-500">(không cần nếu chỉ sửa thông tin mô tả/hạn dùng)</span>}</label>
                <PasswordField id="dv-pin" inputMode="numeric" className="font-mono" value={adminPin} onChange={(e) => setAdminPin(e.target.value)} autoComplete="off" />
              </div>
              <div>
                <label className="label" htmlFor="dv-reason">Lý do sửa</label>
                <input id="dv-reason" className="field" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="VD: Cập nhật số tem kiểm định" />
              </div>
            </>
          ) : null}

          <button type="button" className="btn-primary w-full" disabled={busy} onClick={submit}>
            {busy ? <Spinner /> : null} {mode === 'add' ? 'Tạo vị trí mới & sinh mã QR' : 'Lưu thay đổi'}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------ Tab: In tem QR ------------------------------ */
function PrintTab() {
  const { current, auth, config, onlineEpoch } = useApp();
  const token = auth?.token || '';
  const [duty, setDuty] = useState('');
  const [subZone, setSubZone] = useState('');
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const [list, setList] = useState<Device[]>([]);
  const [selected, setSelected] = useState<Record<string, Device>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const subZones = useSubZones(duty);

  useEffect(() => {
    if (!current || !token) return;
    const t = window.setTimeout(async () => {
      try {
        const res = await callWorkspace<{ devices: Device[] }>(current, 'listDevices', { filters: { duty_position: duty || undefined, sub_zone: subZone || undefined, category: category || undefined, search: q.trim() || undefined } }, token);
        setList((res.devices || []).filter((d) => d.computed_status !== 'DECOMMISSIONED'));
      } catch (e) { setError(errorMessage(e)); }
    }, 250);
    return () => window.clearTimeout(t);
  }, [current, token, duty, subZone, category, q, onlineEpoch]);

  const toggle = (d: Device) => setSelected((s) => { const n = { ...s }; if (n[d.id]) delete n[d.id]; else n[d.id] = d; return n; });
  const chosen = Object.values(selected);
  const appBase = config?.app_base_url || current?.app_base_url || currentAppBase();

  const doPdf = async () => {
    if (!config || !current) return;
    setBusy(true); setError('');
    try { await printTagsPdf(chosen, { config, apiUrl: current.api_url, appBase }, `Tem_QR_PCCC_${chosen.length}.pdf`); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  const doPng = async () => {
    if (!config || !current) return;
    setBusy(true); setError('');
    try { for (const d of chosen.slice(0, 20)) await downloadTagPng({ device: d, config, apiUrl: current.api_url, appBase }); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <div>
      {error ? <Alert className="mb-2">{error}</Alert> : null}
      <Alert tone="info" className="mb-2">Chỉ in tem cho <b>vị trí mới</b> hoặc tem bị hỏng/mất. Vị trí đã có tem thì dùng "Thay mới / Nạp sạc" — mã QR cũ không đổi.</Alert>
      <div className="panel mb-2 grid gap-2 p-3 sm:grid-cols-2">
        <select className="field" value={duty} onChange={(e) => { setDuty(e.target.value); setSubZone(''); }} aria-label="Vị trí trực"><option value="">Tất cả vị trí trực</option>{(config?.duty_positions || []).map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select>
        <select className="field" value={subZone} onChange={(e) => setSubZone(e.target.value)} aria-label="Khu vực"><option value="">Tất cả khu vực</option>{subZones.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}</select>
        <select className="field" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Nhóm"><option value="">Tất cả nhóm</option>{CATEGORY_ORDER.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</select>
        <input className="field" placeholder="Tìm nhanh…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost min-h-[44px] text-sm" onClick={() => { const n: Record<string, Device> = {}; list.forEach((d) => { n[d.id] = d; }); setSelected(n); }}>Chọn tất cả ({list.length})</button>
        <button type="button" className="tap min-h-[44px] px-3 text-sm text-slate-600" onClick={() => setSelected({})}>Bỏ chọn</button>
        <span className="text-sm font-bold text-pccc-ink">Đã chọn: {chosen.length}</span>
      </div>
      <div className="mb-2 grid grid-cols-2 gap-2">
        <button type="button" className="btn-primary" disabled={!chosen.length || busy} onClick={doPdf}>{busy ? <Spinner /> : null} In PDF ({chosen.length})</button>
        <button type="button" className="btn-dark" disabled={!chosen.length || busy || chosen.length > 20} onClick={doPng}>Tải PNG ({Math.min(chosen.length, 20)})</button>
      </div>
      <div className="space-y-1.5">
        {list.slice(0, 100).map((d) => (
          <label key={d.id} className={cn('flex cursor-pointer items-center gap-3 rounded-lg border p-2.5', selected[d.id] ? 'border-pccc-ink bg-slate-50' : 'border-pccc-line bg-white')}>
            <input type="checkbox" className="h-5 w-5" checked={!!selected[d.id]} onChange={() => toggle(d)} />
            <span className="min-w-0 flex-1">
              <span className="mono block text-xs font-semibold text-slate-600">{d.qr_code_id} • {d.device_code}</span>
              <span className="block truncate text-sm font-bold text-pccc-ink">{d.device_name}</span>
              <span className="block truncate text-xs text-slate-600">{d.sub_zone} • {d.room_corridor} {d.location_detail}</span>
            </span>
          </label>
        ))}
        {list.length > 100 ? <p className="text-center text-xs text-slate-500">Hiển thị 100/{list.length} — lọc thêm bằng bộ lọc phía trên.</p> : null}
      </div>
    </div>
  );
}

/* ------------------------------ Tab: Nhập hạn hàng loạt ------------------------------ */
function BulkTab() {
  const { current, auth, config, onlineEpoch } = useApp();
  const token = auth?.token || '';
  const [duty, setDuty] = useState('');
  const [subZone, setSubZone] = useState('');
  const [category, setCategory] = useState('');
  const [list, setList] = useState<Device[]>([]);
  const [selected, setSelected] = useState<Record<string, Device>>({});
  const [lastRecharge, setLastRecharge] = useState('');
  const [expiry, setExpiry] = useState('');
  const [stamp, setStamp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const subZones = useSubZones(duty);

  useEffect(() => {
    if (!current || !token) return;
    const t = window.setTimeout(async () => {
      try {
        const res = await callWorkspace<{ devices: Device[] }>(current, 'listDevices', { filters: { duty_position: duty || undefined, sub_zone: subZone || undefined, category: category || undefined } }, token);
        setList((res.devices || []).filter((d) => d.computed_status !== 'DECOMMISSIONED'));
      } catch (e) { setError(errorMessage(e)); }
    }, 250);
    return () => window.clearTimeout(t);
  }, [current, token, duty, subZone, category, onlineEpoch]);

  const chosen = Object.values(selected);
  const toggle = (d: Device) => setSelected((s) => { const n = { ...s }; if (n[d.id]) delete n[d.id]; else n[d.id] = d; return n; });

  const apply = async () => {
    if (!current || !chosen.length) return;
    if (!lastRecharge && !expiry && !stamp) { setError('Nhập ít nhất một thông tin: ngày nạp sạc, hạn sử dụng hoặc số tem kiểm định.'); return; }
    setBusy(true); setError(''); setResult(null);
    try {
      const rows = chosen.map((d) => {
        const r: Record<string, unknown> = { category: d.category, sub_zone: d.sub_zone, duty_position: d.duty_position, device_code: d.device_code, device_name: d.device_name };
        if (lastRecharge) r.last_recharge_date = lastRecharge;
        if (expiry) r.expiry_date = expiry;
        if (stamp.trim()) r.inspection_stamp_no = stamp.trim();
        return r;
      });
      const res = await callWorkspace<ImportResult>(current, 'importDevices', { rows, mode: 'UPSERT_BY_CODE', file_name: 'cap_nhat_han_dung_hang_loat' }, token, 120000);
      setResult(res);
      setSelected({});
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  const applySuggest = async () => {
    if (!current || !chosen.length) return;
    const cycles = config?.recharge_cycle_months;
    const rows: Record<string, unknown>[] = [];
    let skipped = 0;
    for (const d of chosen) {
      if (d.expiry_date) { skipped++; continue; }
      const base = d.last_recharge_date || d.commissioned_date;
      if (!base) { skipped++; continue; }
      const months = cycleMonthsFor(d.device_name || '', d.category, cycles);
      if (!months) { skipped++; continue; }
      rows.push({ category: d.category, sub_zone: d.sub_zone, duty_position: d.duty_position, device_code: d.device_code, device_name: d.device_name, expiry_date: addMonthsYmd(base, months) });
    }
    if (!rows.length) { setError('Không có thiết bị nào đủ điều kiện gợi ý (cần có ngày nạp sạc/ngày đưa vào sử dụng và chưa có hạn).'); return; }
    if (!window.confirm(`Gợi ý hạn sử dụng cho ${rows.length} thiết bị (bỏ qua ${skipped} thiết bị đã có hạn/không có ngày gốc). Không ghi đè hạn đã nhập. Tiếp tục?`)) return;
    setBusy(true); setError(''); setResult(null);
    try {
      const res = await callWorkspace<ImportResult>(current, 'importDevices', { rows, mode: 'UPSERT_BY_CODE', file_name: 'goi_y_han_theo_chu_ky' }, token, 120000);
      setResult(res);
      setSelected({});
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <div>
      {error ? <Alert className="mb-2">{error}</Alert> : null}
      {result ? <Alert tone={result.error_count ? 'warn' : 'success'} className="mb-2">Đã cập nhật: {result.updated_count} thiết bị, không đổi: {result.skipped_count}, lỗi: {result.error_count}.</Alert> : null}
      <div className="panel mb-2 grid gap-2 p-3 sm:grid-cols-2">
        <select className="field" value={duty} onChange={(e) => { setDuty(e.target.value); setSubZone(''); }} aria-label="Vị trí trực"><option value="">Tất cả vị trí trực</option>{(config?.duty_positions || []).map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select>
        <select className="field" value={subZone} onChange={(e) => setSubZone(e.target.value)} aria-label="Khu vực"><option value="">Tất cả khu vực</option>{subZones.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}</select>
        <select className="field sm:col-span-2" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Nhóm"><option value="">Tất cả nhóm</option>{CATEGORY_ORDER.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</select>
      </div>
      <div className="panel mb-2 space-y-2 p-3">
        <div className="grid gap-2 sm:grid-cols-3">
          <div><label className="label" htmlFor="bk-last">Ngày nạp sạc gần nhất</label><input id="bk-last" type="date" className="field" value={lastRecharge} onChange={(e) => setLastRecharge(e.target.value)} /></div>
          <div><label className="label" htmlFor="bk-exp">Hạn sử dụng / bảo dưỡng chuyên sâu</label><input id="bk-exp" type="date" className="field" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></div>
          <div><label className="label" htmlFor="bk-stamp">Số tem kiểm định</label><input id="bk-stamp" className="field font-mono" value={stamp} onChange={(e) => setStamp(e.target.value)} /></div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-ghost min-h-[44px] text-sm" onClick={() => { const n: Record<string, Device> = {}; list.forEach((d) => { n[d.id] = d; }); setSelected(n); }}>Chọn tất cả ({list.length})</button>
          <button type="button" className="tap min-h-[44px] px-3 text-sm text-slate-600" onClick={() => setSelected({})}>Bỏ chọn</button>
          <span className="text-sm font-bold">Đã chọn: {chosen.length}</span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" className="btn-primary" disabled={!chosen.length || busy} onClick={apply}>{busy ? <Spinner /> : null} Áp dụng cho {chosen.length} thiết bị</button>
          <button type="button" className="btn-dark" disabled={!chosen.length || busy} onClick={applySuggest}>Gợi ý hạn theo chu kỳ</button>
        </div>
      </div>
      <div className="max-h-[50vh] space-y-1.5 overflow-y-auto pr-1">
        {list.map((d) => (
          <label key={d.id} className={cn('flex cursor-pointer items-center gap-3 rounded-lg border p-2.5', selected[d.id] ? 'border-pccc-ink bg-slate-50' : 'border-pccc-line bg-white')}>
            <input type="checkbox" className="h-5 w-5" checked={!!selected[d.id]} onChange={() => toggle(d)} />
            <span className="min-w-0 flex-1">
              <span className="mono block text-xs font-semibold text-slate-600">{d.qr_code_id} • {d.device_code}</span>
              <span className="block truncate text-sm font-bold text-pccc-ink">{d.device_name}</span>
              <span className="block truncate text-xs text-slate-600">{d.sub_zone} • Hạn: {d.expiry_date || '—'} • Tem: {d.inspection_stamp_no || '—'}</span>
            </span>
          </label>
        ))}
        {list.length === 0 ? <p className="py-4 text-center text-sm text-slate-600">Không có thiết bị phù hợp bộ lọc.</p> : null}
      </div>
    </div>
  );
}

/* ------------------------------ Tab: Import Excel ------------------------------ */
function ImportTab() {
  const { current, auth, config } = useApp();
  const token = auth?.token || '';
  const [subZone, setSubZone] = useState(ALL_SUB_ZONES);
  const [file, setFile] = useState<File | null>(null);
  const [detectedZone, setDetectedZone] = useState('');
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [progress, setProgress] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const allSubs = useSubZones('');

  const parseFile = async (f: File, zone: string) => {
    setError(''); setResult(null); setRows([]); setWarnings([]); setDetectedZone(''); setFileName(f.name);
    try {
      const buf = await f.arrayBuffer();
      const sub = allSubs.find((s) => s.code === zone);
      const parsed = parseWorkbookToRows(buf, zone, sub?.duty || zone, allSubs);
      setRows(parsed.rows);
      setWarnings(parsed.warnings);
      if (parsed.sub_zone) setDetectedZone(parsed.sub_zone);
      if (!parsed.rows.length) setError('Không đọc được dòng thiết bị nào. Kiểm tra tên sheet: BCH (OK), HCH, EXIT, CSSC, Trang thiet bi Ca nhan.');
    } catch (e) { setError(`Không đọc được file Excel: ${errorMessage(e)}`); }
  };

  const onFile = (f: File) => { setFile(f); parseFile(f, subZone); };

  // Đổi khu vực sau khi đã chọn file → đọc lại file theo khu vực mới
  useEffect(() => { if (file) parseFile(file, subZone); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [subZone]);

  const doImport = async () => {
    if (!current || !rows.length) return;
    setBusy(true); setError(''); setProgress('');
    try {
      let created = 0, updated = 0, skipped = 0, errors = 0;
      const allResults: ImportResult['results'] = [];
      let last: ImportResult | null = null;
      const chunk = 100;
      for (let i = 0; i < rows.length; i += chunk) {
        setProgress(`Đang import ${Math.min(i + chunk, rows.length)}/${rows.length}…`);
        const res = await callWorkspace<ImportResult>(current, 'importDevices', { rows: rows.slice(i, i + chunk), mode: 'UPSERT_BY_CODE', file_name: fileName }, token, 120000);
        created += res.created_count; updated += res.updated_count; skipped += res.skipped_count; errors += res.error_count;
        allResults.push(...res.results.map((r) => ({ ...r, row: r.row + i })));
        last = res;
      }
      setResult({ ...(last as ImportResult), total_rows: rows.length, created_count: created, updated_count: updated, skipped_count: skipped, error_count: errors, results: allResults });
      setProgress('');
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  const downloadErrors = () => {
    if (!result) return;
    const errs = result.results.filter((r) => r.status === 'ERROR');
    const csv = ['Dong,Ma hieu,Thong bao', ...errs.map((r) => `${r.row},"${(r.device_code || '').replace(/"/g, '""')}","${(r.message || '').replace(/"/g, '""')}"`)].join('\n');
    downloadDataUrl(`loi_import_${Date.now()}.csv`, 'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + csv));
  };

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    rows.forEach((r) => { c[r.category] = (c[r.category] || 0) + 1; });
    return c;
  }, [rows]);

  return (
    <div className="space-y-3">
      {error ? <Alert>{error}</Alert> : null}
      <div className="panel space-y-3 p-3">
        <div>
          <label className="label" htmlFor="im-sub">Khu vực (sub_zone) của file Excel</label>
          <select id="im-sub" className="field" value={subZone} onChange={(e) => setSubZone(e.target.value)}>
            <option value={ALL_SUB_ZONES}>Tất cả khu vực (tự nhận diện theo file)</option>
            {allSubs.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.duty})</option>)}
          </select>
          {subZone === ALL_SUB_ZONES ? (
            <p className="mt-1 text-xs text-slate-600">Khu vực được tự nhận diện từ tiêu đề trong file (VD “PHẠM VI TGM 1”, “PHẠM VI ĐKTT”). Nếu file không ghi rõ, hãy chọn khu vực cụ thể.</p>
          ) : null}
          <p className="mt-1 text-xs text-slate-600">Khóa đối chiếu: <b>mã hiệu (device_code)</b> trong cùng khu vực. Chưa có → tạo mới (sinh QR). Đã có → chỉ cập nhật mô tả/hạn dùng. Thiết bị vắng trong file được giữ nguyên.</p>
        </div>
        <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
        <button type="button" className="btn-ghost w-full" onClick={() => fileRef.current?.click()}>📄 Chọn file Excel (.xlsx)</button>
        {fileName ? (
          <div className="rounded-lg bg-slate-50 p-3 text-sm">
            <div className="font-bold text-pccc-ink">{fileName}</div>
            {detectedZone ? (
              <div className="mt-1 text-pccc-ink2">Khu vực nhận diện: <b>{allSubs.find((s) => s.code === detectedZone)?.name || detectedZone}</b></div>
            ) : null}
            <div className="mt-1 text-pccc-ink2">Đọc được <b>{rows.length}</b> thiết bị{rows.length ? `: ${Object.entries(counts).map(([k, v]) => `${CATEGORY_LABELS[k as Category]} ${v}`).join(', ')}` : ''}</div>
            {warnings.length ? <ul className="mt-1 list-disc pl-4 text-xs text-pccc-amberDark">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul> : null}
          </div>
        ) : null}
        <button type="button" className="btn-primary w-full" disabled={busy || !rows.length} onClick={doImport}>{busy ? <Spinner /> : null} Import {rows.length || ''} thiết bị</button>
        {progress ? <div className="text-center text-xs font-semibold text-slate-600">{progress}</div> : null}
      </div>

      {result ? (
        <div className="panel p-3">
          <div className={cn('font-bold', result.error_count ? 'text-pccc-amberDark' : 'text-pccc-greenDark')}>
            Kết quả import ({result.status}): tạo mới {result.created_count}, cập nhật {result.updated_count}, không đổi {result.skipped_count}, lỗi {result.error_count}.
          </div>
          {result.error_count > 0 ? (
            <>
              <button type="button" className="btn-ghost mt-2 min-h-[44px] text-sm" onClick={downloadErrors}>Tải danh sách lỗi (CSV)</button>
              <div className="mt-2 max-h-60 overflow-y-auto rounded-lg border border-pccc-line">
                <table className="w-full text-left text-xs">
                  <thead><tr className="bg-slate-100"><th className="p-2">Dòng</th><th className="p-2">Mã hiệu</th><th className="p-2">Lỗi</th></tr></thead>
                  <tbody>
                    {result.results.filter((r) => r.status === 'ERROR').map((r) => (
                      <tr key={r.row} className="border-t border-slate-100"><td className="p-2">{r.row}</td><td className="mono p-2">{r.device_code}</td><td className="p-2">{r.message}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------ Tab: Xuất báo cáo ------------------------------ */
function ExportTab() {
  const { current, auth, config } = useApp();
  const token = auth?.token || '';
  const [reportType, setReportType] = useState('SO_THEO_DOI');
  const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [duty, setDuty] = useState('');
  const [subZone, setSubZone] = useState('');
  const [category, setCategory] = useState('');
  const [split, setSplit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ name: string; url: string; download_url: string; folder: string } | null>(null);
  const subZones = useSubZones(duty);

  const run = async (type = reportType) => {
    if (!current) return;
    setBusy(true); setError(''); setResult(null);
    try {
      const scope: Record<string, unknown> = {};
      if (duty) scope.duty_positions = [duty];
      if (subZone) scope.sub_zones = [subZone];
      if (category) scope.categories = [category];
      if (split) scope.split_sub_zones = true;
      const res = await callWorkspace<{ name: string; url: string; download_url: string; folder: string }>(current, 'exportReport', { report_type: type, period, scope }, token, 180000);
      setResult(res);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      {error ? <Alert>{error}</Alert> : null}
      <Alert tone="info">File xuất ra là <b>1 file .xlsx duy nhất</b>, phân tách theo từng vị trí trực (mỗi vị trí trực 1 sheet; GM có thể tách GM1/GM2/GM3), lưu trên Drive tại <span className="mono">BaoCao/YYYY-MM/</span>.</Alert>
      <div className="panel space-y-3 p-3">
        <div>
          <label className="label" htmlFor="ex-type">Loại báo cáo</label>
          <select id="ex-type" className="field" value={reportType} onChange={(e) => setReportType(e.target.value)}>
            <option value="SO_THEO_DOI">Sổ theo dõi PCCC (T1–T12)</option>
            <option value="BAO_CAO_TONG_HOP">Báo cáo tổng hợp + Đề xuất vật tư</option>
            <option value="DE_XUAT_VAT_TU">Bảng đề xuất vật tư</option>
            <option value="ALL">Tất cả (sổ + tổng hợp + đề xuất)</option>
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="ex-period">Kỳ kiểm tra</label><input id="ex-period" type="month" className="field" value={period} onChange={(e) => setPeriod(e.target.value)} /></div>
          <div>
            <label className="label" htmlFor="ex-duty">Vị trí trực</label>
            <select id="ex-duty" className="field" value={duty} onChange={(e) => { setDuty(e.target.value); setSubZone(''); }}>
              <option value="">Tất cả vị trí trực</option>
              {(config?.duty_positions || []).map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ex-sub">Khu vực</label>
            <select id="ex-sub" className="field" value={subZone} onChange={(e) => setSubZone(e.target.value)}>
              <option value="">Tất cả khu vực</option>
              {subZones.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ex-cat">Nhóm thiết bị</label>
            <select id="ex-cat" className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Tất cả nhóm</option>
              {CATEGORY_ORDER.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
            </select>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium text-pccc-ink2">
          <input type="checkbox" className="h-5 w-5" checked={split} onChange={(e) => setSplit(e.target.checked)} />
          Tách riêng từng khu vực con (GM1 / GM2 / GM3)
        </label>
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" className="btn-primary" disabled={busy} onClick={() => run()}>{busy ? <Spinner /> : null} Xuất báo cáo</button>
          <button type="button" className="btn-dark" disabled={busy} onClick={() => run('SO_THEO_DOI')}>Xuất nhanh sổ theo dõi</button>
        </div>
      </div>
      {result ? (
        <div className="panel p-4 text-sm">
          <div className="font-bold text-pccc-greenDark">✔ Đã tạo file báo cáo</div>
          <div className="mt-1 break-all font-semibold text-pccc-ink">{result.name}</div>
          <div className="text-xs text-slate-600">Lưu tại Drive: {result.folder}</div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <a className="btn-dark" href={result.url} target="_blank" rel="noreferrer">Mở trên Google Drive</a>
            <a className="btn-ghost" href={result.download_url} target="_blank" rel="noreferrer">Tải file .xlsx</a>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------ Tab: Đã thu hồi ------------------------------ */
function DecommissionedTab() {
  const nav = useNavigate();
  const { current, auth, onlineEpoch } = useApp();
  const token = auth?.token || '';
  const [list, setList] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!current || !token) return;
    setLoading(true);
    try {
      const res = await callWorkspace<{ devices: Device[] }>(current, 'listDevices', { filters: { status: 'DECOMMISSIONED' } }, token);
      setList(res.devices || []);
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  }, [current, token, onlineEpoch]);

  useEffect(() => { load(); }, [load]);

  const restore = async (d: Device) => {
    if (!current) return;
    if (!window.confirm(`Khôi phục vị trí ${d.qr_code_id} (${d.device_name})?`)) return;
    try {
      await callWorkspace(current, 'restoreDevice', { device_id: d.id, reason: 'Khôi phục vị trí' }, token);
      setNotice(`Đã khôi phục ${d.qr_code_id}.`);
      await load();
    } catch (e) { setError(errorMessage(e)); }
  };

  return (
    <div>
      {error ? <Alert className="mb-2">{error}</Alert> : null}
      {notice ? <Alert tone="success" className="mb-2">{notice}</Alert> : null}
      {loading ? <LoadingBlock /> : list.length === 0 ? <div className="panel p-6 text-center text-sm text-slate-600">Không có vị trí nào đã thu hồi.</div> : (
        <div className="space-y-2">
          {list.map((d) => (
            <div key={d.id} className="panel p-3">
              <div className="flex items-start justify-between gap-2">
                <button type="button" className="min-w-0 text-left" onClick={() => nav(`/device/${encodeURIComponent(d.qr_code_id)}`)}>
                  <div className="mono text-xs font-semibold text-slate-600">{d.qr_code_id} • {d.device_code}</div>
                  <div className="truncate text-sm font-bold text-pccc-ink">{d.device_name}</div>
                  <div className="truncate text-xs text-slate-600">Lý do: {d.decommissioned_reason} • {formatDateTime(d.decommissioned_at)}</div>
                </button>
                <button type="button" className="btn-green min-h-[44px] shrink-0 px-3 text-sm" onClick={() => restore(d)}>Khôi phục</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminDevicesPage() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const { auth } = useApp();
  const rawTab = params.get('tab') || 'devices';
  const tab = TABS.some((t) => t.id === rawTab) ? rawTab : 'devices';
  const go = (t: string) => setParams({ tab: t });

  if (!canManage(auth?.user.role)) {
    return <AppShell title="Quản trị thiết bị" back={() => nav(-1)}><Alert tone="warn">Bạn không có quyền quản trị thiết bị.</Alert></AppShell>;
  }

  return (
    <AppShell title="Quản trị thiết bị" subtitle="Thêm vị trí, in tem QR, nhập hạn, import/export, thu hồi" back={() => nav(-1)}>
      <div className="mb-3 space-y-2" role="tablist" aria-label="Mục quản trị thiết bị">
        {TAB_ROWS.map((row, i) => (
          <div key={i} className={cn('grid gap-2', row.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
            {row.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={cn('chip min-h-[48px] w-full justify-center whitespace-normal px-2 py-1.5 text-center leading-tight', tab === t.id && 'chip-active')}
                onClick={() => go(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        ))}
      </div>
      {tab === 'devices' ? <DevicesTab onGo={go} /> : null}
      {tab === 'add' ? <AddEditTab key="add" mode="add" qrParam="" /> : null}
      {tab === 'print' ? <PrintTab /> : null}
      {tab === 'bulk' ? <BulkTab /> : null}
      {tab === 'import' ? <ImportTab /> : null}
      {tab === 'export' ? <ExportTab /> : null}
      {tab === 'decommissioned' ? <DecommissionedTab /> : null}
    </AppShell>
  );
}

/** Trang Sửa thông tin thiết bị (mở từ màn hình chi tiết thiết bị), dành cho Admin / Co-Admin */
export function EditDevicePage() {
  const nav = useNavigate();
  const { qr = '' } = useParams();
  const { auth } = useApp();
  if (!canManage(auth?.user.role)) {
    return <AppShell title="Sửa thông tin thiết bị" back={() => nav(-1)}><Alert tone="warn">Bạn không có quyền sửa thông tin thiết bị.</Alert></AppShell>;
  }
  return (
    <AppShell title="Sửa thông tin thiết bị" subtitle={qr} back={() => nav(-1)}>
      <AddEditTab key={qr} mode="edit" qrParam={qr} onSaved={() => nav(`/device/${encodeURIComponent(qr)}`, { replace: true })} />
    </AppShell>
  );
}
