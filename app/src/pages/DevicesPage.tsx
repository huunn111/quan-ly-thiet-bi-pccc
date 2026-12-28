import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { callWorkspace, errorMessage } from '../lib/api';
import { vnMonth, formatPeriod, cn } from '../lib/utils';
import { CATEGORY_LABELS, CATEGORY_ORDER, STATUS_META } from '../data/checklists';
import type { Category, Device } from '../types';
import { AppShell } from '../components/Layout';
import { Alert, LoadingBlock, ResultBadge, StatusBadge } from '../components/ui';

export default function DevicesPage() {
  const nav = useNavigate();
  const { current, auth, config, onlineEpoch } = useApp();
  const token = auth?.token || '';
  const period = vnMonth(new Date(), config?.period_start_day);
  const [duty, setDuty] = useState('');
  const [subZone, setSubZone] = useState('');
  const [category, setCategory] = useState<'' | Category>('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [limit, setLimit] = useState(60);

  const subZones = useMemo(() => {
    const dp = config?.duty_positions || [];
    const out: Array<{ code: string; name: string }> = [];
    dp.forEach((p) => { if (!duty || p.code === duty) p.sub_zones.forEach((s) => out.push(s)); });
    return out;
  }, [config, duty]);

  const load = useCallback(async () => {
    if (!current || !token) return;
    setError('');
    setLoading(true);
    try {
      const res = await callWorkspace<{ devices: Device[] }>(current, 'listDevices', {
        filters: { period, duty_position: duty || undefined, sub_zone: subZone || undefined, category: category || undefined, status: status || undefined, search: search.trim() || undefined },
      }, token);
      setDevices(res.devices || []);
      setLimit(60);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [current, token, period, duty, subZone, category, status, search, onlineEpoch]);

  useEffect(() => {
    const t = window.setTimeout(load, 250);
    return () => window.clearTimeout(t);
  }, [load]);

  return (
    <AppShell title="Thiết bị PCCC" subtitle={`Kỳ ${formatPeriod(period)} • ${devices.length} thiết bị`}>
      {error ? <Alert className="mb-3">{error}</Alert> : null}
      <div className="panel mb-3 space-y-2 p-3">
        <input className="field" placeholder="Tìm theo mã QR, mã hiệu, tên, vị trí…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="grid grid-cols-2 gap-2">
          <select className="field" value={duty} onChange={(e) => { setDuty(e.target.value); setSubZone(''); }} aria-label="Lọc vị trí trực">
            <option value="">Tất cả vị trí trực</option>
            {(config?.duty_positions || []).map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
          </select>
          <select className="field" value={subZone} onChange={(e) => setSubZone(e.target.value)} aria-label="Lọc khu vực">
            <option value="">Tất cả khu vực</option>
            {subZones.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
          </select>
          <select className="field" value={category} onChange={(e) => setCategory(e.target.value as '' | Category)} aria-label="Lọc nhóm thiết bị">
            <option value="">Tất cả nhóm</option>
            {CATEGORY_ORDER.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
          </select>
          <select className="field" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Lọc trạng thái">
            <option value="">Tất cả trạng thái</option>
            <option value="INSPECTED">Đã kiểm tra kỳ này</option>
            <option value="UNINSPECTED">Chưa kiểm tra kỳ này</option>
            {Object.entries(STATUS_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </div>
        {(duty || subZone || category || status || search) ? (
          <button type="button" className="tap min-h-[44px] w-full text-sm text-pccc-redDark underline" onClick={() => { setDuty(''); setSubZone(''); setCategory(''); setStatus(''); setSearch(''); }}>
            Xoá bộ lọc
          </button>
        ) : null}
      </div>

      {loading && devices.length === 0 ? <LoadingBlock /> : (
        <div className="space-y-2">
          {devices.slice(0, limit).map((d) => (
            <button key={d.id} type="button" onClick={() => nav(`/device/${encodeURIComponent(d.qr_code_id)}`)} className="tag-card block w-full p-3 pl-4 text-left" style={{ ['--tag-color' as string]: d.computed_status === 'DEFECTIVE' ? '#DC2626' : (d.computed_status === 'EXPIRED' || d.computed_status === 'EXPIRING_SOON') ? '#F59E0B' : d.computed_status === 'DECOMMISSIONED' ? '#64748B' : '#16A34A' }}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="mono text-xs font-semibold text-slate-600">{d.qr_code_id} • {d.device_code}</div>
                  <div className="truncate text-sm font-bold text-pccc-ink">{d.device_name}</div>
                  <div className="truncate text-xs text-slate-600">{CATEGORY_LABELS[d.category]} • {d.sub_zone} • {d.room_corridor || d.location_detail}</div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <StatusBadge status={d.computed_status} short />
                  {d.inspected_in_period ? <ResultBadge result={d.period_result || ''} /> : null}
                </div>
              </div>
            </button>
          ))}
          {devices.length === 0 && !loading ? <div className="panel p-6 text-center text-sm text-slate-600">Không có thiết bị phù hợp.</div> : null}
          {devices.length > limit ? (
            <button type="button" className="btn-ghost w-full" onClick={() => setLimit((n) => n + 60)}>Tải thêm ({devices.length - limit} còn lại)</button>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}
