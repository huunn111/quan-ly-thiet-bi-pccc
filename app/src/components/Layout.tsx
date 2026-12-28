import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useApp, canManage } from '../state/AppContext';
import { getDb } from '../lib/db';
import { retryFailedItems, discardFailedItems } from '../lib/sync';
import { Modal, Spinner } from './ui';
import { cn } from '../lib/utils';

type IconName = 'home' | 'list' | 'qr' | 'admin' | 'settings' | 'card' | 'swap';

function Icon({ name, className }: { name: IconName; className?: string }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (name) {
    case 'home':
      return <svg viewBox="0 0 24 24" className={cn('h-6 w-6', className)} {...common} aria-hidden><path d="M3 11l9-8 9 8" /><path d="M5 10v10h5v-6h4v6h5V10" /></svg>;
    case 'list':
      return <svg viewBox="0 0 24 24" className={cn('h-6 w-6', className)} {...common} aria-hidden><path d="M8 6h13M8 12h13M8 18h13" /><circle cx="3.5" cy="6" r="1.2" /><circle cx="3.5" cy="12" r="1.2" /><circle cx="3.5" cy="18" r="1.2" /></svg>;
    case 'qr':
      return <svg viewBox="0 0 24 24" className={cn('h-7 w-7', className)} {...common} aria-hidden><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z" /><path d="M14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z" /></svg>;
    case 'admin':
      return <svg viewBox="0 0 24 24" className={cn('h-6 w-6', className)} {...common} aria-hidden><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /><path d="M9 12l2 2 4-4" /></svg>;
    case 'settings':
      return <svg viewBox="0 0 24 24" className={cn('h-6 w-6', className)} {...common} aria-hidden><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" /></svg>;
    case 'card':
      return <svg viewBox="0 0 24 24" className={cn('h-6 w-6', className)} {...common} aria-hidden><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 9h4M7 13h6M15 9h2v4h-2z" /></svg>;
    case 'swap':
      return <svg viewBox="0 0 24 24" className={cn('h-5 w-5', className)} {...common} aria-hidden><path d="M7 7h11l-3-3M17 17H6l3 3" /></svg>;
  }
}

function SyncBar() {
  const { current, sync, runSync, online, serverDown, justReconnected } = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<Array<{ id: string; kind: string; message: string; code?: string; at: string }>>([]);

  const totalPending = sync.inspections + sync.images + sync.replacements;
  const hasIssue = sync.errors > 0 || !!sync.lastError;

  const loadErrors = async () => {
    if (!current) return;
    const db = getDb(current.workspace_id);
    const badInsp = await db.pending_inspections.where('status').equals('error').toArray();
    const badRep = await db.pending_replacements.where('status').equals('error').toArray();
    setItems([
      ...badInsp.map((i) => ({ id: i.id, kind: 'Kiểm tra', message: i.error || 'Lỗi không xác định', code: i.payload.qr_code_id, at: i.created_at })),
      ...badRep.map((r) => ({ id: r.id, kind: 'Thay mới / Nạp sạc', message: r.error || 'Lỗi không xác định', code: String((r.payload as { qr_code_id?: string }).qr_code_id || ''), at: r.created_at })),
    ]);
  };

  useEffect(() => {
    if (open) loadErrors().catch(() => undefined);
  }, [open]);

  const retry = async () => {
    if (!current) return;
    setBusy(true);
    try {
      await retryFailedItems(current.workspace_id);
      await runSync();
      await loadErrors();
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    if (!current) return;
    setBusy(true);
    try {
      await discardFailedItems(current.workspace_id);
      await runSync();
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  let tone = 'bg-pccc-greenSoft text-pccc-greenDark border-pccc-green';
  let label = 'Đã đồng bộ';
  let icon = '✔';
  if (!online || serverDown) { tone = 'bg-slate-200 text-slate-700 border-slate-400'; label = 'Đang ngoại tuyến — dữ liệu lưu tạm trên máy'; icon = '○'; }
  else if (justReconnected) { tone = 'bg-pccc-greenSoft text-pccc-greenDark border-pccc-green'; label = 'Đã khôi phục kết nối — đã tự tải lại dữ liệu'; icon = '✔'; }
  else if (hasIssue) { tone = 'bg-pccc-redSoft text-pccc-redDark border-pccc-red'; label = 'Đồng bộ lỗi — chạm để xem & thử lại'; icon = '✖'; }
  else if (sync.syncing) { tone = 'bg-pccc-amberSoft text-pccc-amberDark border-pccc-amber'; label = 'Đang đồng bộ…'; icon = '↻'; }
  else if (totalPending > 0) { tone = 'bg-pccc-amberSoft text-pccc-amberDark border-pccc-amber'; label = `Đang chờ đồng bộ: ${sync.inspections} bản ghi, ${sync.images} ảnh`; icon = '↻'; }

  return (
    <>
      <button
        type="button"
        onClick={() => (hasIssue || totalPending > 0 ? setOpen(true) : undefined)}
        className={cn('mb-3 flex h-11 w-full items-center justify-between gap-2 overflow-hidden rounded-lg border px-3 text-left text-xs font-semibold', tone)}
        aria-live="polite"
      >
        <span className="flex min-w-0 items-center gap-1.5"><span aria-hidden className="shrink-0">{icon}</span><span className="truncate">{label}</span></span>
        <span className="flex w-14 shrink-0 justify-end">
          {sync.syncing ? <Spinner className="h-4 w-4" /> : (hasIssue || totalPending > 0 ? <span className="underline">Chi tiết</span> : null)}
        </span>
      </button>

      <Modal open={open} title="Hàng đợi đồng bộ" onClose={() => setOpen(false)}>
        <p className="mb-3 text-sm text-pccc-ink2">
          Đang chờ: <b>{sync.inspections}</b> bản ghi kiểm tra, <b>{sync.images}</b> ảnh, <b>{sync.replacements}</b> thay mới/nạp sạc.
          {sync.lastError ? <span className="mt-1 block text-pccc-redDark">{sync.lastError}</span> : null}
        </p>
        {items.length > 0 ? (
          <div className="mb-3 space-y-2">
            {items.map((it) => (
              <div key={it.kind + it.id} className="rounded-lg border border-pccc-red bg-pccc-redSoft px-3 py-2 text-xs">
                <div className="font-bold text-pccc-redDark">{it.kind} • {it.code || it.id}</div>
                <div className="mt-0.5 text-pccc-ink2">{it.message}</div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mb-3 text-xs text-slate-600">Không có bản ghi lỗi. Bản ghi chờ sẽ tự gửi khi có mạng (thử lại mỗi 30 giây).</p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn-ghost w-full sm:w-auto" onClick={() => runSync()} disabled={busy || !online || serverDown}>
            {busy ? <Spinner /> : null} Đồng bộ ngay
          </button>
          {items.length > 0 ? (
            <>
              <button type="button" className="btn-dark w-full sm:w-auto" onClick={retry} disabled={busy}>Thử lại bản ghi lỗi</button>
              <button type="button" className="btn-danger-outline w-full sm:w-auto" onClick={discard} disabled={busy}>Xoá bản ghi lỗi</button>
            </>
          ) : null}
        </div>
      </Modal>
    </>
  );
}

function BottomNav() {
  const nav = useNavigate();
  const loc = useLocation();
  const { auth } = useApp();
  const manage = canManage(auth?.user.role);
  const path = loc.pathname;
  const active = (p: string) => (p === '/' ? path === '/' : path.startsWith(p));

  const item = (to: string, label: string, icon: IconName) => (
    <button
      type="button"
      onClick={() => nav(to)}
      className={cn('flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold', active(to) ? 'text-pccc-red' : 'text-slate-500')}
      aria-current={active(to) ? 'page' : undefined}
    >
      <Icon name={icon} />
      {label}
    </button>
  );

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-pccc-line bg-white pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto grid max-w-3xl grid-cols-5 items-end">
        {item('/', 'Tổng quan', 'home')}
        {item('/devices', 'Thiết bị', 'list')}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => nav('/scan')}
            className="-mt-6 flex h-[64px] w-[64px] items-center justify-center rounded-full border-4 border-white bg-pccc-red text-white shadow-lg active:bg-pccc-redDark animate-pulseRing"
            aria-label="Quét QR kiểm tra"
          >
            <Icon name="qr" />
          </button>
        </div>
        {manage ? item('/admin', 'Quản trị', 'admin') : item('/scan?mode=view', 'Thẻ', 'card')}
        {item('/settings', 'Cài đặt', 'settings')}
      </div>
    </nav>
  );
}

export function AppShell({
  title, subtitle, back, right, children, showNav = true, hideTop = false,
}: {
  title?: string; subtitle?: string; back?: () => void; right?: React.ReactNode; children: React.ReactNode; showNav?: boolean; hideTop?: boolean;
}) {
  const nav = useNavigate();
  const { current, config, auth } = useApp();
  const org = config?.organization_name || current?.org_name || 'Quản lý thiết bị PCCC';

  return (
    <div className="min-h-full pb-24">
      {!hideTop ? (
        <header className="sticky top-0 z-30 border-b border-black/20 bg-pccc-ink text-white">
          <div className="mx-auto flex max-w-3xl items-center gap-2 px-3 py-2">
            <div className="font-display flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-pccc-red text-[11px] font-extrabold tracking-tight text-white" aria-hidden>PCCC</div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold leading-tight">{org}</div>
              <div className="truncate text-[11px] text-slate-300">
                {config?.department_name || (auth ? `${auth.user.full_name}` : '')}
              </div>
            </div>
            <button
              type="button"
              onClick={() => nav('/connect')}
              className="tap min-h-[44px] min-w-[44px] border border-white/25 bg-white/10 px-2 text-white hover:bg-white/20"
              aria-label="Chuyển đổi công trình"
              title="Chuyển đổi công trình"
            >
              <Icon name="swap" />
            </button>
          </div>
        </header>
      ) : null}

      <main className="mx-auto max-w-3xl px-3 pt-3">
        <SyncBar />
        {title ? (
          <div className="mb-3 flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2">
              {back ? (
                <button type="button" onClick={back} className="tap min-h-[48px] min-w-[48px] border border-pccc-line bg-white px-2 text-xl text-pccc-ink" aria-label="Quay lại">←</button>
              ) : null}
              <div className="min-w-0">
                <h1 className="font-display text-xl font-extrabold leading-tight text-pccc-ink">{title}</h1>
                {subtitle ? <p className="mt-0.5 text-sm text-slate-600">{subtitle}</p> : null}
              </div>
            </div>
            {right ? <div className="shrink-0">{right}</div> : null}
          </div>
        ) : null}
        {children}
      </main>

      {showNav ? <BottomNav /> : null}
    </div>
  );
}
