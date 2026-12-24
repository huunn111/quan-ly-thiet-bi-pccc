import React from 'react';
import type { ComputedStatus, InspectionResult } from '../types';
import { STATUS_META } from '../data/checklists';
import { cn, STATUS_TONE } from '../lib/utils';

export function Footer({ className }: { className?: string }) {
  return (
    <div className={cn('pt-6 pb-2 text-center text-[11px] font-medium tracking-wide text-slate-500', className)}>
      Phát triển bởi huunn
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn('inline-block h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent', className)}
      role="status"
      aria-label="Đang xử lý"
    />
  );
}

export function Alert({ tone = 'error', children, className }: { tone?: 'error' | 'success' | 'warn' | 'info'; children: React.ReactNode; className?: string }) {
  const styles = {
    error: 'border-pccc-red bg-pccc-redSoft text-pccc-redDark',
    success: 'border-pccc-green bg-pccc-greenSoft text-pccc-greenDark',
    warn: 'border-pccc-amber bg-pccc-amberSoft text-pccc-amberDark',
    info: 'border-slate-300 bg-slate-100 text-pccc-ink2',
  }[tone];
  const icon = { error: '✖', success: '✔', warn: '!', info: 'i' }[tone];
  return (
    <div className={cn('flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium', styles, className)} role={tone === 'error' ? 'alert' : undefined}>
      <span aria-hidden className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/70 text-xs font-bold">{icon}</span>
      <div className="min-w-0 break-words">{children}</div>
    </div>
  );
}

export function StatusBadge({ status, short = false }: { status: ComputedStatus | string; short?: boolean }) {
  const meta = STATUS_META[status as ComputedStatus] || { label: status, short: status, icon: '•', tone: 'slate' as const };
  const tone = STATUS_TONE[status as ComputedStatus] || STATUS_TONE.DECOMMISSIONED;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-bold', tone.bg, tone.text, tone.border)}>
      <span aria-hidden>{meta.icon}</span>
      {short ? meta.short : meta.label}
    </span>
  );
}

export function ResultBadge({ result, className }: { result: InspectionResult | string; className?: string }) {
  const pass = result === 'PASS';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-extrabold',
        pass ? 'border-pccc-green bg-pccc-greenSoft text-pccc-greenDark' : 'border-pccc-red bg-pccc-redSoft text-pccc-redDark',
        className
      )}
    >
      <span aria-hidden>{pass ? '✔' : '✖'}</span>
      {pass ? 'ĐẠT' : 'KHÔNG ĐẠT'}
    </span>
  );
}

export function Modal({
  open, title, onClose, children, wide = false, tone = 'default',
}: {
  open: boolean; title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; tone?: 'default' | 'danger';
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-pccc-ink/60 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className={cn('flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white sm:rounded-2xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}>
        <div className={cn('flex items-center justify-between gap-3 border-b px-4 py-3', tone === 'danger' ? 'border-pccc-red bg-pccc-redSoft' : 'border-pccc-line')}>
          <h2 className={cn('text-base font-bold', tone === 'danger' ? 'text-pccc-redDark' : 'text-pccc-ink')}>{title}</h2>
          <button type="button" onClick={onClose} className="tap min-h-[44px] min-w-[44px] px-2 text-xl leading-none text-slate-600 hover:bg-slate-100" aria-label="Đóng">×</button>
        </div>
        <div className="overflow-y-auto px-4 py-4">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open, title, message, confirmLabel = 'Xác nhận', cancelLabel = 'Huỷ', danger = false, busy = false, onConfirm, onCancel, children,
}: {
  open: boolean; title: string; message?: React.ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean; busy?: boolean;
  onConfirm: () => void; onCancel: () => void; children?: React.ReactNode;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} tone={danger ? 'danger' : 'default'}>
      {message ? <div className="mb-4 text-sm text-pccc-ink2">{message}</div> : null}
      {children}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn-ghost w-full sm:w-auto" onClick={onCancel} disabled={busy}>{cancelLabel}</button>
        <button type="button" className={cn(danger ? 'tap bg-pccc-red text-white hover:bg-pccc-redDark' : 'btn-primary', 'w-full sm:w-auto')} onClick={onConfirm} disabled={busy}>
          {busy ? <Spinner /> : null}
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function PageHeader({ title, subtitle, back, right }: { title: string; subtitle?: string; back?: () => void; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-2">
      <div className="flex min-w-0 items-start gap-2">
        {back ? (
          <button type="button" onClick={back} className="tap min-h-[48px] min-w-[48px] border border-pccc-line bg-white px-2 text-xl text-pccc-ink" aria-label="Quay lại">←</button>
        ) : null}
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold leading-tight text-pccc-ink">{title}</h1>
          {subtitle ? <p className="mt-0.5 text-sm text-slate-600">{subtitle}</p> : null}
        </div>
      </div>
      {right ? <div className="shrink-0">{right}</div> : null}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="panel px-4 py-8 text-center">
      <p className="text-base font-bold text-pccc-ink2">{title}</p>
      {children ? <div className="mt-1 text-sm text-slate-600">{children}</div> : null}
    </div>
  );
}

export function LoadingBlock({ label = 'Đang tải…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm font-medium text-slate-600">
      <Spinner className="text-pccc-red" /> {label}
    </div>
  );
}

export function InfoRow({ label, value, mono = false }: { label: string; value?: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-slate-100 py-2 last:border-b-0 sm:flex-row sm:gap-3">
      <span className="w-44 shrink-0 text-xs font-semibold text-slate-500">{label}</span>
      <span className={cn('min-w-0 break-words text-sm font-medium text-pccc-ink', mono && 'mono')}>{value || '—'}</span>
    </div>
  );
}
