import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { callApi, errorMessage } from '../lib/api';
import type { AuthState, User } from '../types';
import { Alert, Footer, Spinner } from '../components/ui';
import { PasswordField } from '../components/PasswordField';
import { hapticTap } from '../lib/haptics';

interface LoginResult {
  token: string;
  user: User;
  expires_at: string;
}

function SwipeToLogin({ onConfirm, busy, disabled }: { onConfirm: () => void; busy: boolean; disabled: boolean }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startX = useRef(0);
  const maxRef = useRef(0);
  const fired = useRef(false);

  const getMax = () => {
    const el = trackRef.current;
    return el ? Math.max(0, el.clientWidth - 64) : 0;
  };

  const onDown = (e: React.PointerEvent) => {
    if (busy || disabled) return;
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* bỏ qua */ }
    startX.current = e.clientX;
    maxRef.current = getMax();
    fired.current = false;
    setDragging(true);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - startX.current;
    const nx = Math.max(0, Math.min(maxRef.current, dx));
    setX(nx);
    if (!fired.current && maxRef.current > 0 && nx >= maxRef.current * 0.86) {
      fired.current = true;
      setDragging(false);
      setX(maxRef.current);
      hapticTap();
      onConfirm();
    }
  };
  const onUp = () => {
    if (!dragging) return;
    setDragging(false);
    if (!fired.current) setX(0);
  };

  return (
    <div
      ref={trackRef}
      className="relative h-[64px] w-full select-none overflow-hidden rounded-full border-2 border-pccc-ink bg-pccc-ink"
      role="group"
      aria-label="Giật chốt bình và đăng nhập"
    >
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center pl-6 text-sm font-extrabold tracking-wide text-white">
        GIẬT CHỐT BÌNH &amp; ĐĂNG NHẬP
      </div>
      <div className="pointer-events-none absolute inset-y-0 left-0 bg-pccc-red/70" style={{ width: x + 64 }} />
      <button
        type="button"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClick={() => { if (!dragging && !fired.current) { fired.current = true; onConfirm(); } }}
        disabled={busy || disabled}
        className="absolute top-1/2 flex h-[54px] w-[54px] -translate-y-1/2 touch-none items-center justify-center rounded-full bg-pccc-red text-2xl text-white shadow-md transition-transform active:scale-95 disabled:opacity-60"
        style={{ left: x + 4, transition: dragging ? 'none' : 'left .18s ease' }}
        aria-label="Kéo hoặc bấm để đăng nhập"
      >
        {busy ? <Spinner className="h-5 w-5" /> : '🧯'}
      </button>
    </div>
  );
}

function FireAnimation({ onSkip }: { onSkip: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-pccc-ink/95">
      <div className="relative flex h-[220px] w-[300px] items-center justify-center">
        {/* Đám lửa */}
        <div className="absolute right-6 top-6 animate-extinguish">
          <div className="relative h-28 w-24">
            <div className="absolute bottom-0 left-3 h-20 w-10 rounded-t-full rounded-bl-full bg-pccc-red animate-flame" />
            <div className="absolute bottom-0 left-9 h-16 w-8 rounded-t-full rounded-bl-full bg-pccc-amber animate-flame" style={{ animationDelay: '.15s' }} />
            <div className="absolute bottom-0 left-12 h-10 w-5 rounded-t-full rounded-bl-full bg-yellow-200" />
          </div>
        </div>
        {/* Bình chữa cháy */}
        <div className="relative z-10 flex items-center">
          <span className="text-7xl" role="img" aria-label="Bình chữa cháy">🧯</span>
          <div className="animate-spray ml-1 h-5 w-24 origin-left rounded-full bg-gradient-to-r from-white via-slate-200 to-transparent blur-[1px]" />
        </div>
        <div className="absolute bottom-2 text-sm font-bold text-white">Đang dập lửa &amp; đăng nhập…</div>
      </div>
      <button type="button" onClick={onSkip} className="absolute right-4 top-4 rounded-lg border border-white/40 px-3 py-2 text-sm font-semibold text-white">
        Bỏ qua
      </button>
    </div>
  );
}

export default function LoginPage() {
  const nav = useNavigate();
  const { current, auth, config, setAuthFor } = useApp();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [forgot, setForgot] = useState(false);
  const [animating, setAnimating] = useState(false);
  const animTimer = useRef<number | null>(null);
  const pendingRef = useRef<LoginResult | null>(null);
  const finishedAnimRef = useRef(false);

  if (!current) {
    nav('/connect', { replace: true });
    return null;
  }

  const finishLogin = (res: LoginResult) => {
    setAuthFor(current, { token: res.token, user: res.user, expires_at: res.expires_at } as AuthState);
    setAnimating(false);
    const onboarded = localStorage.getItem(`pccc_onboarded_${current.workspace_id}`) === '1';
    if (res.user.role === 'OWNER_ADMIN' && !onboarded) nav('/onboarding', { replace: true });
    else nav('/', { replace: true });
  };

  const doLogin = async () => {
    if (busy) return;
    setError('');
    if (!username.trim() || !password) { setError('Nhập tên đăng nhập và mật khẩu.'); return; }
    setBusy(true);
    pendingRef.current = null;
    finishedAnimRef.current = false;
    const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) {
      setAnimating(true);
      animTimer.current = window.setTimeout(() => {
        finishedAnimRef.current = true;
        if (pendingRef.current) finishLogin(pendingRef.current);
      }, 1200);
    }
    try {
      const res = await callApi<LoginResult>(current.api_url, 'login', {
        username: username.trim(),
        password,
        device_info: navigator.userAgent.slice(0, 120),
      });
      if (reduce) {
        finishLogin(res);
      } else {
        pendingRef.current = res;
        if (finishedAnimRef.current) finishLogin(res);
      }
    } catch (e) {
      if (animTimer.current) window.clearTimeout(animTimer.current);
      setAnimating(false);
      setBusy(false);
      setError(errorMessage(e));
    }
  };

  const skipAnim = () => {
    if (animTimer.current) window.clearTimeout(animTimer.current);
    finishedAnimRef.current = true;
    if (pendingRef.current) { finishLogin(pendingRef.current); return; }
    setAnimating(false);
  };

  const org = config?.organization_name || current.org_name || 'Công trình PCCC';

  return (
    <div className="flex min-h-full flex-col bg-pccc-ink text-white">
      {animating ? <FireAnimation onSkip={skipAnim} /> : null}
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-6 pt-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="font-display flex h-14 w-14 items-center justify-center rounded-lg bg-pccc-red text-sm font-extrabold tracking-tight text-white" aria-hidden>PCCC</div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-pccc-amber">Quản lý thiết bị PCCC</div>
            <h1 className="font-display truncate text-2xl font-extrabold leading-tight">{org}</h1>
            <div className="mono text-xs text-slate-400">{current.tenant_id}</div>
          </div>
        </div>

        {auth && auth.user.role === 'OWNER_ADMIN' ? (
          <Alert tone="info" className="mb-3">
            <span className="text-pccc-ink2">Đã đăng nhập sẵn với {auth.user.full_name}. </span>
            <button type="button" className="font-bold underline" onClick={() => nav('/')}>Vào ứng dụng</button>
          </Alert>
        ) : null}
        {error ? <Alert className="mb-3">{error}</Alert> : null}

        <form
          className="space-y-3"
          onSubmit={(e) => { e.preventDefault(); doLogin(); }}
        >
          <div>
            <label className="mb-1 block text-sm font-semibold text-slate-200" htmlFor="login-user">Tên đăng nhập</label>
            <input
              id="login-user"
              className="field bg-white/95 font-mono text-pccc-ink"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="username"
              placeholder="VD: nvvh_01"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold text-slate-200" htmlFor="login-pass">Mật khẩu</label>
            <PasswordField
              id="login-pass"
              className="bg-white/95 text-pccc-ink"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="••••••"
            />
          </div>

          <div className="pt-1">
            <SwipeToLogin onConfirm={doLogin} busy={busy} disabled={!username.trim() || !password} />
          </div>
          <p className="text-center text-xs text-slate-400">Kéo nút 🧯 sang phải hoặc bấm nút để đăng nhập</p>
        </form>

        <button type="button" className="mt-4 self-center text-sm font-semibold text-slate-300 underline" onClick={() => setForgot((v) => !v)}>
          Quên mật khẩu?
        </button>
        {forgot ? (
          <div className="mt-2 rounded-lg border border-white/20 bg-white/5 p-3 text-sm text-slate-200">
            Hãy liên hệ <b>Owner Admin</b> của công trình để đặt lại mật khẩu (Owner vào <i>Quản trị → Nhân sự → Đặt lại mật khẩu</i>). Hệ thống không lưu mật khẩu dạng đọc được.
          </div>
        ) : null}

        <div className="mt-auto pt-8">
          <button type="button" className="tap w-full border border-white/25 bg-white/5 text-sm text-slate-200" onClick={() => nav('/connect')}>
            ⇄ Chuyển đổi / Kết nối công trình khác
          </button>
          <Footer className="text-slate-400" />
        </div>
      </div>
    </div>
  );
}
