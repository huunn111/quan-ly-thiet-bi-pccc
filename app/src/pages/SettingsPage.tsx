import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp, canManage, isOwner } from '../state/AppContext';
import { callWorkspace, errorMessage } from '../lib/api';
import { ROLE_LABELS } from '../data/checklists';
import { cn, currentAppBase, formatDateTime, formatPeriodLabel, gaugeStyle, isLocalhostBase, periodRange, setGaugeStyle, vnMonth, type GaugeStyle } from '../lib/utils';
import type { AppConfig } from '../types';
import { buildConnectUrl } from '../lib/qr';
import { AppShell } from '../components/Layout';
import { Alert, Footer, InfoRow, Spinner } from '../components/ui';
import { PasswordField } from '../components/PasswordField';
import { QrImage } from '../components/QrImage';

export default function SettingsPage() {
  const nav = useNavigate();
  const { current, auth, config, sync, workspaces, logout, runSync, refreshSync, switchWorkspace, removeWorkspace, online, updateConfigCache } = useApp();
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');
  const [pwOpen, setPwOpen] = useState(false);
  const [periodStart, setPeriodStart] = useState('15');
  const [style, setStyle] = useState<GaugeStyle>(() => gaugeStyle());
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [qrWsId, setQrWsId] = useState('');

  useEffect(() => {
    if (config) setPeriodStart(String(config.period_start_day || 15));
  }, [config]);

  const pending = sync.inspections + sync.images + sync.replacements;

  const connectUrlOf = (w: { workspace_id?: string; api_url: string; tenant_id: string; org_name?: string; app_base_url?: string }) => {
    const cfgBase = config?.app_base_url && w.workspace_id === current?.workspace_id ? config.app_base_url : '';
    const base = cfgBase || w.app_base_url || (!isLocalhostBase(currentAppBase()) ? currentAppBase() : '');
    return base ? buildConnectUrl(base, { api_url: w.api_url, tenant_id: w.tenant_id, org_name: w.org_name || '' }) : '';
  };
  const copyText = async (text: string, label: string) => {
    try { await navigator.clipboard.writeText(text); setError(''); setNotice(label); }
    catch { setNotice(''); setError('Không sao chép được. Hãy bấm giữ và sao chép thủ công.'); }
  };

  const changePw = async () => {
    if (!current) return;
    setError(''); setNotice('');
    if (newPw.length < 6) { setError('Mật khẩu mới phải từ 6 ký tự.'); return; }
    if (newPw !== newPw2) { setError('Nhập lại mật khẩu mới không khớp.'); return; }
    setBusy('pw');
    try {
      await callWorkspace(current, 'changeOwnPassword', { old_password: oldPw, new_password: newPw }, auth?.token || '');
      setOldPw(''); setNewPw(''); setNewPw2('');
      setNotice('Đã đổi mật khẩu. Các thiết bị khác đang đăng nhập tài khoản này sẽ bị đăng xuất.');
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(''); }
  };

  const savePeriod = async () => {
    if (!current) return;
    setError(''); setNotice('');
    const n = Number(periodStart);
    if (!Number.isInteger(n) || n < 1 || n > 28) { setError('Ngày bắt đầu kỳ phải là số nguyên từ 1 đến 28.'); return; }
    setBusy('period');
    try {
      const res = await callWorkspace<{ config: AppConfig }>(current, 'updateConfig', { patch: { period_start_day: n }, reason: 'Đổi ngày bắt đầu kỳ kiểm tra' }, auth?.token || '');
      if (res.config) updateConfigCache(res.config);
      setNotice('Đã lưu ngày kỳ kiểm tra.');
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(''); }
  };

  const doLogout = async () => {
    if (pending > 0 && !window.confirm(`Còn ${pending} mục chưa đồng bộ trong hàng đợi. Đăng xuất khi chưa đồng bộ sẽ phải đăng nhập lại mới gửi được. Vẫn đăng xuất?`)) return;
    await logout();
    nav('/login', { replace: true });
  };

  const doRemove = (id: string, name: string) => {
    if (!window.confirm(`Gỡ công trình "${name || id}" khỏi máy này? Dữ liệu hàng đợi offline của công trình này trên máy sẽ bị xóa. Dữ liệu trên Google Drive không bị ảnh hưởng.`)) return;
    removeWorkspace(id);
    setNotice('Đã gỡ công trình khỏi máy.');
  };

  return (
    <AppShell title="Cài đặt" subtitle="Tài khoản, công trình, đồng bộ">
      {error ? <Alert className="mb-2">{error}</Alert> : null}
      {notice ? <Alert tone="success" className="mb-2">{notice}</Alert> : null}

      <section className="panel mb-3 p-3">
        <h2 className="mb-1 text-sm font-extrabold uppercase tracking-wide text-pccc-ink">Tài khoản</h2>
        {auth ? (
          <>
            <InfoRow label="Họ và tên" value={auth.user.full_name} />
            <InfoRow label="Tên đăng nhập" value={auth.user.username} mono />
            <InfoRow label="Vai trò" value={ROLE_LABELS[auth.user.role]} />
            <InfoRow label="Phiên hết hạn" value={formatDateTime(auth.expires_at)} />
          </>
        ) : <p className="text-sm text-slate-600">Chưa đăng nhập.</p>}
      </section>

      {current ? (
        <section className="panel mb-3 p-3">
          <h2 className="mb-1 text-sm font-extrabold uppercase tracking-wide text-pccc-ink">Công trình hiện tại</h2>
          <InfoRow label="Tên công trình" value={config?.organization_name || current.org_name || '—'} />
          <InfoRow label="Mã công trình (tenant_id)" value={current.tenant_id} mono />
          <InfoRow label="Mã vùng dữ liệu offline" value={current.workspace_id} mono />
          <InfoRow label="Địa chỉ máy chủ (API — Apps Script)" value={current.api_url} mono />
          <InfoRow label="Địa chỉ ứng dụng" value={config?.app_base_url || current.app_base_url || '—'} mono />
          {config?.forward_api_url ? <InfoRow label="Đang chuyển tiếp tới" value={<span className="text-pccc-amberDark">{config.forward_api_url} (máy chủ cũ chuyển tiếp sang nhà lưu trữ mới)</span>} mono /> : null}
          <InfoRow label="Kết nối mạng" value={online ? 'Trực tuyến' : 'Ngoại tuyến — dữ liệu được lưu chờ gửi'} />
          <InfoRow label="Đồng bộ lần cuối" value={sync.lastSyncAt ? formatDateTime(sync.lastSyncAt) : '—'} />
          <InfoRow label="Hàng đợi chờ gửi" value={`${sync.inspections} kiểm tra • ${sync.images} ảnh • ${sync.replacements} thay mới/nạp sạc${sync.errors ? ` • ${sync.errors} lỗi` : ''}`} />
          {sync.lastError ? <Alert tone="warn" className="mt-2">{sync.lastError}</Alert> : null}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" className="btn-dark" disabled={sync.syncing || !online} onClick={() => { runSync().then(() => refreshSync()); }}>{sync.syncing ? <Spinner /> : null} Đồng bộ ngay</button>
            <button type="button" className="btn-ghost" onClick={() => nav('/connect')}>Đổi / thêm công trình</button>
          </div>
        </section>
      ) : null}

      {current ? (
        <section className="panel mb-3 space-y-2 p-3">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-pccc-ink">Kỳ kiểm tra</h2>
          {(() => {
            const sd = config?.period_start_day || 15;
            const p = vnMonth(new Date(), sd);
            const r = periodRange(p, sd);
            return (
              <>
                <p className="text-sm text-pccc-ink2">Kỳ hiện tại: <b>{formatPeriodLabel(p)}</b>{r ? ` — từ ${r.start} đến ${r.end}` : ''}</p>
                <p className="text-xs text-slate-600">Kỳ kiểm tra tính từ ngày bắt đầu kỳ của tháng MM đến hết ngày liền trước ngày bắt đầu kỳ của tháng MM+1.</p>
                {isOwner(auth?.user.role) ? (
                  <>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <label className="label" htmlFor="st-period-start">Ngày bắt đầu kỳ (mỗi tháng, 1–28)</label>
                        <input id="st-period-start" type="number" min={1} max={28} className="field" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
                      </div>
                      <div>
                        <span className="label">Ngày kết thúc kỳ (tháng sau)</span>
                        <div className="field flex items-center bg-slate-50 text-pccc-ink2">
                          {Number(periodStart) === 1 ? 'Cuối tháng' : Number.isInteger(Number(periodStart)) && Number(periodStart) >= 2 && Number(periodStart) <= 28 ? `Ngày ${Number(periodStart) - 1}` : '—'}
                        </div>
                      </div>
                    </div>
                    <button type="button" className="btn-primary w-full" disabled={busy === 'period'} onClick={savePeriod}>{busy === 'period' ? <Spinner /> : null} Lưu kỳ kiểm tra</button>
                    <p className="text-[11px] text-slate-500">Đổi ngày bắt đầu kỳ sẽ tính lại kỳ của các lượt kiểm tra đã có theo ngày kiểm tra.</p>
                  </>
                ) : <p className="text-xs text-slate-600">Chỉ chủ công trình (Owner) được thay đổi ngày kỳ kiểm tra.</p>}
              </>
            );
          })()}
          <div className="border-t border-slate-100 pt-2">
            <span className="label">Kiểu hiển thị đồng hồ tiến độ ở màn hình Tổng quan <span className="font-normal text-slate-600">(lưu trên thiết bị này)</span></span>
            <div className="flex flex-wrap gap-2">
              {([['pressure', 'Đồng hồ áp lực'], ['ring', 'Vòng tròn'], ['bar', 'Thanh ngang'], ['none', 'Ẩn']] as Array<[GaugeStyle, string]>).map(([k, label]) => (
                <button key={k} type="button" className={cn('chip', style === k && 'chip-active')} aria-pressed={style === k} onClick={() => { setStyle(k); setGaugeStyle(k); }}>{label}</button>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {canManage(auth?.user.role) ? (
        <section className="panel mb-3 p-3">
          <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-pccc-ink">Quản trị</h2>
          <div className="grid gap-2">
            <button type="button" className="btn-ghost" onClick={() => nav('/admin')}>Quản trị thiết bị (tem QR, nhập/xuất Excel…)</button>
            {isOwner(auth?.user.role) ? (
              <>
                <button type="button" className="btn-ghost" onClick={() => nav('/users')}>Quản lý nhân sự</button>
                <button type="button" className="btn-ghost" onClick={() => nav('/config')}>Cấu hình hệ thống</button>
                <button type="button" className="btn-ghost" onClick={() => nav('/migrate')}>Chuyển nhà lưu trữ (đổi tài khoản Google Drive)</button>
                <button type="button" className="btn-ghost" onClick={() => nav('/onboarding')}>Thiết lập ban đầu (Onboarding)</button>
              </>
            ) : null}
          </div>
        </section>
      ) : null}

      {workspaces.length > 0 ? (
        <section className="panel mb-3 p-3">
          <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-pccc-ink">Công trình đã kết nối trên máy ({workspaces.length})</h2>
          <div className="space-y-2">
            {workspaces.map((w) => {
              const url = connectUrlOf(w);
              const open = qrWsId === w.workspace_id;
              return (
                <div key={w.workspace_id} className={cn('rounded-lg border p-2.5', open ? 'border-pccc-ink' : 'border-pccc-line')}>
                  <div className="flex items-center justify-between gap-2">
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { if (w.workspace_id !== current?.workspace_id) { switchWorkspace(w.workspace_id); setNotice(`Đã chuyển sang công trình ${w.org_name || w.tenant_id}.`); } }}>
                      <div className="truncate text-sm font-bold text-pccc-ink">{w.org_name || w.tenant_id}{w.workspace_id === current?.workspace_id ? ' (đang dùng)' : ''}</div>
                      <div className="mono truncate text-[11px] text-slate-500">{w.tenant_id} • {w.workspace_id}</div>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" className="btn-ghost min-h-[44px] px-2.5 text-xs" aria-expanded={open} onClick={() => setQrWsId(open ? '' : w.workspace_id)}>Mã QR</button>
                      {w.workspace_id !== current?.workspace_id ? <button type="button" className="tap min-h-[44px] shrink-0 px-2 text-xs font-semibold text-pccc-redDark" onClick={() => doRemove(w.workspace_id, w.org_name)}>Gỡ</button> : null}
                    </div>
                  </div>
                  {open ? (
                    url ? (
                      <div className="mt-2 flex flex-col items-center gap-1.5 rounded-lg border border-pccc-line bg-slate-50 p-3">
                        <QrImage text={url} size={180} className="rounded-lg bg-white p-1" />
                        <div className="text-center text-xs font-bold text-pccc-ink2">Mã QR kết nối: {w.org_name || w.tenant_id}</div>
                        <div className="text-center text-[11px] text-slate-500">Chia sẻ cho NVVH / Co-Admin quét để kết nối công trình này.</div>
                        <button type="button" className="btn-ghost mt-1 min-h-[40px] px-3 text-xs" onClick={() => copyText(url, 'Đã sao chép liên kết kết nối công trình.')}>Sao chép liên kết kết nối</button>
                      </div>
                    ) : <Alert tone="warn" className="mt-2">Chưa có địa chỉ ứng dụng (app_base_url) của công trình này để tạo mã QR.</Alert>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {auth ? (
        <section className="panel mb-3 p-3">
          <button type="button" className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left" aria-expanded={pwOpen} onClick={() => setPwOpen((v) => !v)}>
            <span className="text-sm font-extrabold uppercase tracking-wide text-pccc-ink">Đổi mật khẩu</span>
            <span aria-hidden className="text-sm text-slate-500">{pwOpen ? '▾' : '▸'}</span>
          </button>
          {pwOpen ? (
            <div className="mt-3 space-y-3">
              <div>
                <label className="label" htmlFor="st-old">Mật khẩu hiện tại</label>
                <PasswordField id="st-old" value={oldPw} onChange={(e) => setOldPw(e.target.value)} autoComplete="current-password" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><label className="label" htmlFor="st-new">Mật khẩu mới (≥ 6 ký tự)</label><PasswordField id="st-new" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" /></div>
                <div><label className="label" htmlFor="st-new2">Nhập lại mật khẩu mới</label><PasswordField id="st-new2" value={newPw2} onChange={(e) => setNewPw2(e.target.value)} autoComplete="new-password" /></div>
              </div>
              <button type="button" className="btn-primary w-full" disabled={busy === 'pw' || !oldPw || newPw.length < 6} onClick={changePw}>{busy === 'pw' ? <Spinner /> : null} Đổi mật khẩu</button>
            </div>
          ) : null}
        </section>
      ) : null}

      {auth ? <button type="button" className="btn-danger-outline mb-4 w-full" onClick={doLogout}>Đăng xuất</button> : null}

      <Footer className="pb-2" />
    </AppShell>
  );
}
