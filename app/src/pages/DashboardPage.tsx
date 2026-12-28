import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp, canManage } from '../state/AppContext';
import { callWorkspace, errorMessage } from '../lib/api';
import { vnMonth, formatPeriod, formatPeriodLabel, gaugeStyle, cn, type GaugeStyle } from '../lib/utils';
import type { DashboardData, Device } from '../types';
import { AppShell } from '../components/Layout';
import { Alert, LoadingBlock, ResultBadge, StatusBadge } from '../components/ui';

type KpiKey = 'TOTAL' | 'INSPECTED' | 'UNINSPECTED' | 'RECHARGE' | 'REPLACEMENT';

function addMonths(period: string, delta: number): string {
  const [y, m] = period.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Đồng hồ áp suất: kim chỉ % hoàn thành kỳ (đỏ 0–50%, vàng 50–80%, xanh 80–100%) */
function PressureGauge({ percent, inspected, total }: { percent: number; inspected: number; total: number }) {
  const p = Math.max(0, Math.min(100, percent));
  const R = 90;
  const totalLen = Math.PI * R;
  const angle = -90 + 180 * (p / 100);
  const seg = (from: number, to: number) => ({
    strokeDasharray: `${(to - from) * totalLen} ${totalLen}`,
    strokeDashoffset: -(from * totalLen),
  });
  return (
    <div className="mx-auto w-[260px] max-w-full">
      <svg viewBox="0 0 220 128" className="w-full" role="img" aria-label={`Hoàn thành ${p}%`}>
        <path d="M 20 110 A 90 90 0 0 1 200 110" fill="none" stroke="#E2E8F0" strokeWidth="16" strokeLinecap="butt" />
        <path d="M 20 110 A 90 90 0 0 1 200 110" fill="none" stroke="#DC2626" strokeWidth="16" {...seg(0, 0.5)} />
        <path d="M 20 110 A 90 90 0 0 1 200 110" fill="none" stroke="#F59E0B" strokeWidth="16" {...seg(0.5, 0.8)} />
        <path d="M 20 110 A 90 90 0 0 1 200 110" fill="none" stroke="#16A34A" strokeWidth="16" {...seg(0.8, 1)} />
        <g transform={`rotate(${angle} 110 110)`}>
          <line x1="110" y1="104" x2="110" y2="46" stroke="#0F172A" strokeWidth="4" strokeLinecap="round" />
        </g>
        <circle cx="110" cy="110" r="9" fill="#0F172A" />
        <circle cx="110" cy="110" r="3.5" fill="#F8FAFC" />
        <text x="20" y="126" textAnchor="middle" fontSize="10" fontWeight="700" fill="#94A3B8">0%</text>
        <text x="200" y="126" textAnchor="middle" fontSize="10" fontWeight="700" fill="#94A3B8">100%</text>
      </svg>
      <div className="mt-1 text-center">
        <div className="text-3xl font-extrabold leading-none text-pccc-ink">{p.toFixed(1)}%</div>
        <div className="mt-1 text-xs font-semibold text-slate-600">{inspected} / {total} thiết bị đã kiểm tra</div>
      </div>
    </div>
  );
}

/** Vòng tròn tiến độ: đỏ 0–50%, vàng 50–80%, xanh 80–100% */
function RingGauge({ percent, inspected, total }: { percent: number; inspected: number; total: number }) {
  const p = Math.max(0, Math.min(100, percent));
  const R = 54;
  const C = 2 * Math.PI * R;
  const seg = (from: number, to: number) => ({
    strokeDasharray: `${(to - from) * C} ${C}`,
    strokeDashoffset: -(from * C),
  });
  return (
    <div className="mx-auto w-[200px] max-w-full">
      <svg viewBox="0 0 140 140" className="w-full" role="img" aria-label={`Hoàn thành ${p}%`}>
        <g transform="rotate(-90 70 70)">
          <circle cx="70" cy="70" r={R} fill="none" stroke="#E2E8F0" strokeWidth="14" />
          <circle cx="70" cy="70" r={R} fill="none" stroke="#DC2626" strokeWidth="14" {...seg(0, 0.5)} />
          <circle cx="70" cy="70" r={R} fill="none" stroke="#F59E0B" strokeWidth="14" {...seg(0.5, 0.8)} />
          <circle cx="70" cy="70" r={R} fill="none" stroke="#16A34A" strokeWidth="14" {...seg(0.8, 1)} />
        </g>
        <text x="70" y="76" textAnchor="middle" fontSize="22" fontWeight="800" fill="#0F172A">{p.toFixed(1)}%</text>
      </svg>
      <div className="mt-1 text-center text-xs font-semibold text-slate-600">{inspected} / {total} thiết bị đã kiểm tra</div>
    </div>
  );
}

/** Thanh ngang tiến độ: đỏ 0–50%, vàng 50–80%, xanh 80–100% */
function BarGauge({ percent, inspected, total }: { percent: number; inspected: number; total: number }) {
  const p = Math.max(0, Math.min(100, percent));
  return (
    <div className="mx-auto w-full max-w-[420px]">
      <div className="relative my-1 h-6 w-full">
        <div className="flex h-6 w-full overflow-hidden rounded-full">
          <div className="h-full bg-[#DC2626]" style={{ width: '50%' }} />
          <div className="h-full bg-[#F59E0B]" style={{ width: '30%' }} />
          <div className="h-full bg-[#16A34A]" style={{ width: '20%' }} />
        </div>
        <div className="absolute -bottom-1 -top-1 w-[3px] -translate-x-1/2 rounded bg-pccc-ink" style={{ left: `${p}%` }} aria-hidden />
      </div>
      <div className="relative h-3 text-[10px] font-bold text-slate-400">
        <span className="absolute left-0">0%</span>
        <span className="absolute left-1/2 -translate-x-1/2">50%</span>
        <span className="absolute left-[80%] -translate-x-1/2">80%</span>
        <span className="absolute right-0">100%</span>
      </div>
      <div className="mt-1 text-center">
        <div className="text-3xl font-extrabold leading-none text-pccc-ink">{p.toFixed(1)}%</div>
        <div className="mt-1 text-xs font-semibold text-slate-600">{inspected} / {total} thiết bị đã kiểm tra</div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const nav = useNavigate();
  const { current, auth, config, onlineEpoch } = useApp();
  const startDay = config?.period_start_day || 15;
  const currentPeriod = vnMonth(new Date(), startDay);
  const [periodSel, setPeriodSel] = useState<string | null>(null);
  const period = periodSel || currentPeriod;
  const [duty, setDuty] = useState('');
  const [data, setData] = useState<DashboardData | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [kpi, setKpi] = useState<KpiKey | ''>('');
  const [search, setSearch] = useState('');
  const [style] = useState<GaugeStyle>(() => gaugeStyle());

  const token = auth?.token || '';
  const role = auth?.user.role;

  const load = useCallback(async () => {
    if (!current || !token) return;
    setError('');
    try {
      const [dash, list] = await Promise.all([
        callWorkspace<DashboardData>(current, 'getDashboard', { period, duty_position: duty || undefined }, token),
        callWorkspace<{ devices: Device[] }>(current, 'listDevices', { filters: { period, duty_position: duty || undefined } }, token),
      ]);
      setData(dash);
      setDevices(list.devices || []);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [current, token, period, duty, onlineEpoch]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const filtered = useMemo(() => {
    let list = devices;
    if (kpi === 'TOTAL') list = list.filter((d) => d.computed_status !== 'DECOMMISSIONED');
    if (kpi === 'INSPECTED') list = list.filter((d) => d.computed_status !== 'DECOMMISSIONED' && d.inspected_in_period);
    if (kpi === 'UNINSPECTED') list = list.filter((d) => d.computed_status !== 'DECOMMISSIONED' && !d.inspected_in_period);
    if (kpi === 'RECHARGE') list = list.filter((d) => d.computed_status !== 'DECOMMISSIONED' && !!d.needs_refill);
    if (kpi === 'REPLACEMENT') list = list.filter((d) => d.computed_status !== 'DECOMMISSIONED' && !!d.needs_replacement);
    const q = search.trim().toLowerCase();
    if (q) list = list.filter((d) => [d.qr_code_id, d.device_code, d.device_name, d.location_detail, d.room_corridor].join(' ').toLowerCase().includes(q));
    return list;
  }, [devices, kpi, search]);

  const isCurrent = period === currentPeriod;

  const cards: Array<{ key: KpiKey; title: string; value: number; sub?: string; tone: string; icon: string }> = data
    ? [
        { key: 'TOTAL', title: 'Tổng số thiết bị PCCC', value: data.total, sub: 'Đang quản lý (chưa thu hồi)', tone: 'border-slate-400 bg-white', icon: '◆' },
        { key: 'INSPECTED', title: 'Đã kiểm tra trong kỳ', value: data.inspected, sub: `Đạt ${data.passed} • Không đạt ${data.failed}`, tone: 'border-pccc-green bg-pccc-greenSoft/60', icon: '✔' },
        { key: 'UNINSPECTED', title: 'Chưa kiểm tra trong kỳ', value: data.uninspected, sub: 'Cần quét QR kiểm tra', tone: 'border-pccc-amber bg-pccc-amberSoft/60', icon: '◷' },
        { key: 'RECHARGE', title: 'Cần nạp/sạc bổ sung', value: data.need_recharge, sub: 'Bình chữa cháy cần nạp/sạc bổ sung', tone: 'border-pccc-amber bg-white', icon: '▲' },
        { key: 'REPLACEMENT', title: 'Cần thay thế / Bảo dưỡng / Bảo dưỡng chuyên sâu', value: data.need_replacement, sub: 'Không đạt hoặc đến hạn bảo dưỡng chuyên sâu', tone: 'border-pccc-red bg-pccc-redSoft/60', icon: '✖' },
      ]
    : [];

  return (
    <AppShell title="Tổng quan kiểm tra" subtitle={`Kỳ ${formatPeriodLabel(period)}`}>
      {error ? <Alert className="mb-3">{error}</Alert> : null}

      <div className="mb-3 flex items-center justify-between gap-2">
        <button type="button" className="btn-ghost min-h-[44px] px-3" onClick={() => setPeriodSel(addMonths(period, -1))} aria-label="Kỳ trước">‹ Kỳ trước</button>
        <div className="text-center">
          <div className="text-sm font-bold text-pccc-ink">{formatPeriodLabel(period)}</div>
        </div>
        <button type="button" className="btn-ghost min-h-[44px] px-3" onClick={() => setPeriodSel(addMonths(period, 1))} aria-label="Kỳ sau">Kỳ sau ›</button>
      </div>
      {!isCurrent ? (
        <button type="button" className="mb-3 w-full text-center text-xs font-semibold text-pccc-redDark underline" onClick={() => setPeriodSel(null)}>
          Quay về kỳ hiện tại ({formatPeriod(currentPeriod)})
        </button>
      ) : null}

      {config && config.duty_positions.length > 0 ? (
        <div className="no-scrollbar -mx-3 mb-3 flex gap-2 overflow-x-auto px-3 pb-1">
          <button type="button" className={cn('chip shrink-0', !duty && 'chip-active')} onClick={() => { setDuty(''); setKpi(''); }}>Tất cả vị trí</button>
          {config.duty_positions.map((p) => (
            <button key={p.code} type="button" className={cn('chip shrink-0', duty === p.code && 'chip-active')} onClick={() => { setDuty(p.code); setKpi(''); }}>
              {p.name}
            </button>
          ))}
        </div>
      ) : null}

      {loading && !data ? (
        <LoadingBlock label="Đang tải số liệu kỳ…" />
      ) : data ? (
        <>
          {style !== 'none' ? (
            <div className="panel mb-3 px-4 pb-4 pt-3">
              <div className="mb-1 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">Tiến độ hoàn thành kỳ tháng {formatPeriod(data.period)}</div>
              {style === 'ring' ? <RingGauge percent={data.progress_percent} inspected={data.inspected} total={data.total} />
                : style === 'bar' ? <BarGauge percent={data.progress_percent} inspected={data.inspected} total={data.total} />
                : <PressureGauge percent={data.progress_percent} inspected={data.inspected} total={data.total} />}
            </div>
          ) : null}

          <div className="mb-3 grid grid-cols-2 gap-2">
            {cards.map((c, i) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setKpi(kpi === c.key ? '' : c.key)}
                className={cn('rounded-xl border-2 p-3 text-left transition-colors', c.tone, kpi === c.key && 'ring-2 ring-pccc-ink ring-offset-1', i === 4 && 'col-span-2')}
                aria-pressed={kpi === c.key}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-pccc-ink2">{c.title}</span>
                  <span aria-hidden className="text-base">{c.icon}</span>
                </div>
                <div className="mt-1 text-3xl font-extrabold leading-none text-pccc-ink">{c.value}</div>
                {c.sub ? <div className="mt-1 text-[11px] font-medium text-slate-600">{c.sub}</div> : null}
              </button>
            ))}
          </div>

          {canManage(role) ? (
            <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button type="button" className="btn-dark min-h-[48px] text-sm" onClick={() => nav('/admin')}>Quản trị thiết bị</button>
              <button type="button" className="btn-ghost min-h-[48px] text-sm" onClick={() => nav('/admin?tab=export')}>Xuất sổ / báo cáo</button>
              <button type="button" className="btn-ghost min-h-[48px] text-sm" onClick={() => nav('/users')}>Nhân sự</button>
              <button type="button" className="btn-ghost min-h-[48px] text-sm" onClick={() => nav('/config')}>Cấu hình</button>
            </div>
          ) : null}

          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-pccc-ink">
              {kpi ? cards.find((c) => c.key === kpi)?.title : 'Danh sách thiết bị'} <span className="text-sm font-semibold text-slate-500">({filtered.length})</span>
            </h2>
            {kpi ? <button type="button" className="text-xs font-bold text-pccc-redDark underline" onClick={() => setKpi('')}>Bỏ lọc KPI</button> : null}
          </div>
          <input className="field mb-2" placeholder="Tìm theo mã QR, mã hiệu, tên, vị trí…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="space-y-2">
            {filtered.slice(0, 40).map((d) => (
              <button key={d.id} type="button" onClick={() => nav(`/device/${encodeURIComponent(d.qr_code_id)}`)} className="tag-card block w-full p-3 pl-4 text-left" style={{ ['--tag-color' as string]: d.computed_status === 'DEFECTIVE' ? '#DC2626' : d.computed_status === 'EXPIRED' || d.computed_status === 'EXPIRING_SOON' ? '#F59E0B' : d.computed_status === 'DECOMMISSIONED' ? '#64748B' : '#16A34A' }}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="mono text-xs font-semibold text-slate-600">{d.qr_code_id} • {d.device_code}</div>
                  <div className="truncate text-sm font-bold text-pccc-ink">{d.device_name}</div>
                  <div className="truncate text-xs text-slate-600">{d.room_corridor ? `${d.room_corridor} — ` : ''}{d.location_detail || d.elevation_section}</div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <StatusBadge status={d.computed_status} short />
                  {d.inspected_in_period ? <ResultBadge result={d.period_result || ''} /> : <span className="text-[11px] font-semibold text-slate-500">Chưa kiểm tra kỳ này</span>}
                </div>
              </div>
            </button>
          ))}
            {filtered.length === 0 ? <div className="panel p-6 text-center text-sm text-slate-600">Không có thiết bị phù hợp bộ lọc.</div> : null}
            {filtered.length > 40 ? (
              <button type="button" className="btn-ghost w-full" onClick={() => nav('/devices')}>Xem tất cả {filtered.length} thiết bị →</button>
            ) : null}
          </div>
        </>
      ) : null}
    </AppShell>
  );
}
