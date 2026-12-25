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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-pccc-ink/95 px-4" role="status" aria-live="polite">
      <div className="w-full max-w-[360px]">
        <svg viewBox="0 0 360 200" className="w-full" role="img" aria-label="Bình chữa cháy phun chất chữa cháy qua vòi dập lửa">
          <defs>
            <linearGradient id="lgBody" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F87171" />
              <stop offset="45%" stopColor="#DC2626" />
              <stop offset="100%" stopColor="#991B1B" />
            </linearGradient>
            <linearGradient id="lgSprayGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
              <stop offset="55%" stopColor="#E2E8F0" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.08" />
            </linearGradient>
            <radialGradient id="lgFlameGrad" cx="50%" cy="80%" r="70%">
              <stop offset="0%" stopColor="#FDE68A" />
              <stop offset="45%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#DC2626" />
            </radialGradient>
          </defs>

          {/* Mặt sàn */}
          <line x1="18" y1="180" x2="342" y2="180" stroke="#334155" strokeWidth="3" strokeLinecap="round" />

          {/* Chất chữa cháy phun ra từ vòi */}
          <g className="lg-spray">
            <path d="M196 95 L 302 118 L 302 178 L 196 105 Z" fill="url(#lgSprayGrad)" />
          </g>
          <g className="lg-puffs" fill="#F8FAFC">
            <circle className="lg-puff" cx="204" cy="99" r="3.2" />
            <circle className="lg-puff" cx="206" cy="104" r="4" style={{ animationDelay: '.18s' }} />
            <circle className="lg-puff" cx="203" cy="102" r="2.6" style={{ animationDelay: '.36s' }} />
            <circle className="lg-puff" cx="207" cy="107" r="3.6" style={{ animationDelay: '.54s' }} />
            <circle className="lg-puff" cx="205" cy="100" r="2.8" style={{ animationDelay: '.72s' }} />
          </g>

          {/* Bình chữa cháy */}
          <g>
            <path d="M50 70 Q 62 46 80 62" fill="none" stroke="#0F172A" strokeWidth="6" strokeLinecap="round" />
            <rect x="34" y="82" width="60" height="98" rx="13" fill="url(#lgBody)" />
            <rect x="44" y="110" width="40" height="48" rx="4" fill="#F8FAFC" opacity="0.96" />
            <rect x="50" y="118" width="28" height="4" rx="2" fill="#DC2626" />
            <rect x="50" y="128" width="22" height="3" rx="1.5" fill="#0F172A" opacity="0.75" />
            <rect x="50" y="136" width="26" height="3" rx="1.5" fill="#0F172A" opacity="0.5" />
            <rect x="50" y="144" width="16" height="3" rx="1.5" fill="#0F172A" opacity="0.4" />
            <rect x="57" y="62" width="14" height="22" rx="3" fill="#334155" />
            <path d="M50 64 L 88 48" stroke="#0F172A" strokeWidth="7" strokeLinecap="round" />
            <path d="M42 72 L 86 68" stroke="#334155" strokeWidth="6" strokeLinecap="round" />
            <rect x="62" y="56" width="12" height="10" rx="2" fill="#0F172A" />
            <circle cx="82" cy="80" r="7" fill="#F8FAFC" stroke="#0F172A" strokeWidth="2" />
            <line x1="82" y1="80" x2="85" y2="76" stroke="#16A34A" strokeWidth="2" strokeLinecap="round" />
            <path d="M70 72 C 102 92, 120 122, 146 114 C 158 110, 168 106, 176 103" fill="none" stroke="#0F172A" strokeWidth="8" strokeLinecap="round" />
            <path d="M70 72 C 102 92, 120 122, 146 114 C 158 110, 168 106, 176 103" fill="none" stroke="#475569" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
            <g transform="rotate(-9 174 103)">
              <rect x="168" y="96" width="20" height="13" rx="4" fill="#0F172A" />
              <rect x="186" y="92" width="12" height="21" rx="3" fill="#1E293B" />
            </g>
          </g>

          {/* Ngọn lửa (bị dập tắt dần) */}
          <g className="lg-fire">
            <path className="lg-flame" d="M292 178 C 266 178 258 154 272 134 C 274 148 280 152 283 144 C 278 120 294 98 299 74 C 318 98 330 124 325 146 C 335 137 340 122 338 110 C 351 134 343 178 292 178 Z" fill="url(#lgFlameGrad)" />
            <path className="lg-flame lg-flame2" d="M296 178 C 280 178 276 162 285 148 C 287 157 291 159 293 152 C 293 136 304 124 308 110 C 321 127 326 147 319 160 C 325 155 329 147 327 138 C 336 154 330 178 296 178 Z" fill="#FDE68A" />
          </g>

          {/* Khói sau khi lửa tắt */}
          <g className="lg-smoke" fill="#94A3B8">
            <circle cx="286" cy="112" r="12" opacity="0.5" />
            <circle cx="304" cy="92" r="16" opacity="0.4" />
            <circle cx="292" cy="70" r="19" opacity="0.28" />
          </g>
        </svg>
        <div className="mt-2 text-center text-sm font-bold text-white">Đang phun chất chữa cháy &amp; đăng nhập…</div>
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
    // Vào thẳng ứng dụng; thiết lập ban đầu (Onboarding) chỉ mở khi người dùng tự chọn
    nav('/', { replace: true });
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
