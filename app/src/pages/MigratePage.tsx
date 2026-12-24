import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp, isOwner } from '../state/AppContext';
import { callApi, callWorkspace, errorMessage, ApiError } from '../lib/api';
import { normalizeApiUrl } from '../lib/utils';
import type { AuthState, User, Workspace } from '../types';
import { AppShell } from '../components/Layout';
import { InstallGuide } from '../components/InstallGuide';
import { PasswordField } from '../components/PasswordField';
import { Alert, Spinner } from '../components/ui';

interface PingResult { app_version: string; tenant_id: string; schema_version: string; organization_name?: string; forwarding?: boolean }
interface AuthResult { token: string; expires_at: string; user: User; pin?: string }
interface MigrationPackage {
  exported_at: string;
  config: Record<string, string>;
  users: Array<Record<string, unknown>>;
  devices: Array<Record<string, unknown>>;
  inspections: Array<Record<string, unknown>>;
  replacements: Array<Record<string, unknown>>;
}
interface ImportChunkResult { added: number; skipped: number; images_migrated?: number; images_failed?: number }
interface MigrationSummary { devices: number; inspections: number; replacements: number; users: number; imagesOk: number; imagesFail: number; forwardNote: string }

const TMP_KEY = 'pccc_migrate_tmp_v1';

export default function MigratePage() {
  const nav = useNavigate();
  const { current, auth, workspaces, addWorkspace, setAuthFor, switchWorkspace, removeWorkspace } = useApp();
  const [phase, setPhase] = useState<'form' | 'running' | 'done' | 'error'>('form');
  const [newUrl, setNewUrl] = useState('');
  const [setupCode, setSetupCode] = useState('');
  const [tempUser, setTempUser] = useState('owner');
  const [tempName, setTempName] = useState('Owner');
  const [tempPass, setTempPass] = useState('');
  const [logs, setLogs] = useState<string[]>([]);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<MigrationSummary | null>(null);
  const newWsRef = useRef<Workspace | null>(null);
  const oldWsRef = useRef<Workspace | null>(null);

  const owner = isOwner(auth?.user.role);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(TMP_KEY);
      if (!raw) return;
      const t = JSON.parse(raw) as { url?: string; username?: string; password?: string; full_name?: string };
      if (t.url) setNewUrl(t.url);
      if (t.username) setTempUser(t.username);
      if (t.password) setTempPass(t.password);
      if (t.full_name) setTempName(t.full_name);
    } catch { /* bỏ qua */ }
  }, []);

  const log = (s: string) => setLogs((l) => [...l, s]);

  const run = async () => {
    if (!current || !auth) return;
    const url = normalizeApiUrl(newUrl.trim());
    setError('');
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)) { setError('URL máy chủ mới phải có dạng https://script.google.com/macros/s/.../exec'); return; }
    if (url === current.api_url) { setError('URL máy chủ mới trùng với máy chủ hiện tại. Hãy tạo project mới bằng tài khoản Google khác.'); return; }
    if (!setupCode.trim()) { setError('Cần nhập Mã kích hoạt (Setup code) của máy chủ mới.'); return; }
    if (!/^[a-z0-9._-]{3,32}$/.test(tempUser.trim())) { setError('Tên đăng nhập tạm: 3–32 ký tự chữ thường không dấu, số, dấu chấm/gạch.'); return; }
    if (tempPass.length < 6) { setError('Mật khẩu tạm phải từ 6 ký tự.'); return; }

    oldWsRef.current = current;
    setPhase('running'); setLogs([]); setProgress(''); setSummary(null);
    try {
      localStorage.setItem(TMP_KEY, JSON.stringify({ url, username: tempUser.trim(), password: tempPass, full_name: tempName.trim() || tempUser.trim() }));

      log('1/7 Kiểm tra kết nối máy chủ mới…');
      const ping = await callApi<PingResult>(url, 'ping');
      if (ping.forwarding) throw new Error('Máy chủ mới đang chuyển tiếp đi nơi khác. Hãy tạo project mới cho tài khoản Google mới.');
      log(`• Máy chủ mới phản hồi OK (tenant ${ping.tenant_id}).`);

      // Lấy token trên máy chủ mới: ưu tiên đăng nhập tài khoản tạm (khi chạy tiếp sau gián đoạn), nếu chưa có thì kích hoạt Owner tạm
      let newAuth: AuthState;
      try {
        const r = await callApi<AuthResult>(url, 'login', { username: tempUser.trim(), password: tempPass });
        newAuth = { token: r.token, user: r.user, expires_at: r.expires_at };
        log('• Máy chủ mới đã được kích hoạt trước đó — dùng lại tài khoản tạm.');
      } catch (e) {
        if (e instanceof ApiError && e.code === 'FORBIDDEN') {
          throw new Error('Máy chủ mới đã có Owner (không phải tài khoản tạm). Nếu bạn đã di trú xong trước đó, hãy vào Kết nối Công trình → thêm URL này → đăng nhập bằng tài khoản cũ. Nếu chưa, hãy tạo project Apps Script mới tinh và thử lại.');
        }
        const r = await callApi<AuthResult>(url, 'activateOwner', {
          setup_code: setupCode.trim().toUpperCase(), username: tempUser.trim(), password: tempPass,
          full_name: tempName.trim() || tempUser.trim(), device_info: navigator.userAgent.slice(0, 120),
        });
        newAuth = { token: r.token, user: r.user, expires_at: r.expires_at };
        log('• Đã kích hoạt Owner tạm trên máy chủ mới.');
      }
      const wsNew = addWorkspace({ api_url: url, tenant_id: ping.tenant_id, org_name: current.org_name, app_base_url: current.app_base_url });
      newWsRef.current = wsNew;
      setAuthFor(wsNew, newAuth);

      log('2/7 Xuất dữ liệu từ máy chủ hiện tại…');
      const pkg = await callWorkspace<MigrationPackage>(current, 'exportMigration', {}, auth.token, 300000);
      log(`• Nhận ${pkg.devices.length} thiết bị, ${pkg.inspections.length} lượt kiểm tra, ${pkg.replacements.length} thay mới/nạp sạc, ${pkg.users.length} tài khoản.`);

      let imagesOk = 0, imagesFail = 0;
      const sendChunks = async (section: string, rows: Array<Record<string, unknown>>, size: number, label: string) => {
        if (!rows.length) { log(`${label}: không có dữ liệu.`); return; }
        for (let i = 0; i < rows.length; i += size) {
          setProgress(`${label}: ${Math.min(i + size, rows.length)}/${rows.length}`);
          const res = await callWorkspace<ImportChunkResult>(wsNew, 'importMigration', { section, rows: rows.slice(i, i + size) }, newAuth.token, 300000);
          imagesOk += res.images_migrated || 0;
          imagesFail += res.images_failed || 0;
        }
        setProgress('');
        log(`${label}: xong ${rows.length} dòng.`);
      };

      await sendChunks('devices', pkg.devices, 100, '3/7 Thiết bị');
      await sendChunks('inspections', pkg.inspections, 15, '4/7 Lượt kiểm tra + ảnh minh chứng');
      await sendChunks('replacements', pkg.replacements, 20, '5/7 Thay mới / nạp sạc');

      log('6/7 Chuyển tài khoản, cấu hình, Admin PIN sang máy chủ mới…');
      await callWorkspace(wsNew, 'finalizeMigration', { config: pkg.config, users: pkg.users }, newAuth.token, 180000);
      log('• Đã chuyển tài khoản & cấu hình. Mã công trình (tenant_id) giữ nguyên.');

      log('7/7 Bật chuyển tiếp từ máy chủ cũ sang máy chủ mới…');
      let forwardNote = '';
      try {
        await callWorkspace(current, 'setForward', { forward_api_url: url }, auth.token, 90000);
        log('• Đã bật chuyển tiếp: tem QR cũ và máy NVVH đang dùng URL cũ vẫn hoạt động bình thường.');
      } catch (e) {
        forwardNote = errorMessage(e);
        log('⚠ Chưa bật được chuyển tiếp: ' + forwardNote);
      }

      localStorage.removeItem(TMP_KEY);
      setSummary({ devices: pkg.devices.length, inspections: pkg.inspections.length, replacements: pkg.replacements.length, users: pkg.users.length, imagesOk, imagesFail, forwardNote });
      setPhase('done');
    } catch (e) {
      setProgress('');
      setError(errorMessage(e));
      setPhase('error');
    }
  };

  const finish = () => {
    const wsNew = newWsRef.current;
    if (!wsNew) return;
    setAuthFor(wsNew, null); // token tạm hết hiệu lực sau khi thay tài khoản -> đăng nhập lại bằng tài khoản cũ
    switchWorkspace(wsNew.workspace_id);
    nav('/login', { replace: true });
  };

  if (!owner || !current || !auth) {
    return (
      <AppShell title="Chuyển nhà lưu trữ" back={() => nav(-1)}>
        <Alert tone="warn">Chỉ Owner Admin (OWNER_ADMIN) đang đăng nhập mới được chuyển nhà lưu trữ Google Drive.</Alert>
      </AppShell>
    );
  }

  const oldName = current.org_name || current.tenant_id;

  return (
    <AppShell title="Chuyển nhà lưu trữ" subtitle="Đổi tài khoản Google Drive lưu dữ liệu công trình" back={() => nav(-1)}>
      {phase === 'form' || phase === 'error' ? (
        <>
          <div className="panel mb-3 p-3 text-sm text-pccc-ink2">
            <div className="font-bold text-pccc-ink">Công trình hiện tại: {oldName}</div>
            <div className="mono mt-0.5 text-[11px] text-slate-500">{current.api_url}</div>
            <p className="mt-2 text-xs text-slate-600">
              Di trú chuyển toàn bộ thiết bị, lượt kiểm tra, ảnh minh chứng, thay mới/nạp sạc, tài khoản và cấu hình sang một máy chủ Apps Script mới nằm trong <b>tài khoản Google Drive khác</b>. Sau khi xong, máy chủ cũ tự chuyển tiếp sang máy chủ mới nên <b>tem QR đã in vẫn dùng được</b>. Dữ liệu cũ trên Drive cũ vẫn còn (có thể tự xoá sau khi kiểm tra xong).
            </p>
          </div>
          {phase === 'error' ? (
            <Alert className="mb-3">
              <b>Di trú bị dừng:</b> {error}
              <div className="mt-1 text-xs">Cứ bấm "Tiếp tục di trú" lại với cùng URL và tài khoản tạm bên dưới — dữ liệu đã nhập sẽ được bỏ qua, không bị trùng.</div>
            </Alert>
          ) : null}
          {phase === 'form' && error ? <Alert className="mb-3">{error}</Alert> : null}

          <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-pccc-ink">Bước 1 — Tạo máy chủ mới bằng tài khoản Google mới</h2>
          <InstallGuide defaultOpen={false} heading="Hướng dẫn tạo máy chủ mới (tài khoản Google Drive mới)" />

          <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-pccc-ink">Bước 2 — Nhập thông tin máy chủ mới</h2>
          <div className="panel space-y-3 p-3">
            <div>
              <label className="label" htmlFor="mg-url">URL Web App của máy chủ mới (/exec)</label>
              <input id="mg-url" className="field font-mono text-xs" value={newUrl} onChange={(e) => setNewUrl(e.target.value)} placeholder="https://script.google.com/macros/s/.../exec" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
            </div>
            <div>
              <label className="label" htmlFor="mg-code">Mã kích hoạt (Setup code) của máy chủ mới</label>
              <input id="mg-code" className="field font-mono uppercase" value={setupCode} onChange={(e) => setSetupCode(e.target.value.toUpperCase())} placeholder="VD: AB12CD34" autoCapitalize="characters" />
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-600">Tài khoản tạm chỉ dùng trong lúc di trú để ghi dữ liệu vào máy chủ mới; sau khi xong, danh sách tài khoản của công trình cũ (kèm mật khẩu) sẽ thay thế hoàn toàn.</p>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                <div><label className="label" htmlFor="mg-user">Tên đăng nhập tạm</label><input id="mg-user" className="field font-mono" value={tempUser} onChange={(e) => setTempUser(e.target.value.toLowerCase().replace(/\s+/g, ''))} autoCapitalize="off" /></div>
                <div><label className="label" htmlFor="mg-name">Họ tên tạm</label><input id="mg-name" className="field" value={tempName} onChange={(e) => setTempName(e.target.value)} /></div>
                <div><label className="label" htmlFor="mg-pass">Mật khẩu tạm (≥ 6)</label><PasswordField id="mg-pass" value={tempPass} onChange={(e) => setTempPass(e.target.value)} autoComplete="new-password" /></div>
              </div>
            </div>
            <button type="button" className="btn-primary w-full" onClick={run}>
              {phase === 'error' ? 'Tiếp tục di trú' : 'Bắt đầu di trú sang máy chủ mới'}
            </button>
            <p className="text-center text-xs text-slate-500">Không tắt app / khoá màn hình trong lúc di trú. Thời gian tuỳ lượng dữ liệu và ảnh (vài chục giây đến vài phút).</p>
          </div>
        </>
      ) : null}

      {phase === 'running' ? (
        <div className="panel p-4">
          <div className="flex items-center gap-2 text-sm font-bold text-pccc-ink"><Spinner className="text-pccc-red" /> Đang di trú dữ liệu…</div>
          {progress ? <div className="mt-2 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-pccc-ink2">{progress}</div> : null}
          <ul className="mt-3 space-y-1 text-xs text-slate-600">
            {logs.map((l, i) => <li key={i}>{l}</li>)}
          </ul>
        </div>
      ) : null}

      {phase === 'done' && summary ? (
        <div className="panel space-y-3 p-4">
          <div className="text-base font-extrabold text-pccc-greenDark">✔ Di trú hoàn tất</div>
          <ul className="space-y-1 text-sm text-pccc-ink2">
            <li>• {summary.devices} thiết bị, {summary.inspections} lượt kiểm tra, {summary.replacements} thay mới/nạp sạc</li>
            <li>• {summary.users} tài khoản (giữ nguyên tên đăng nhập &amp; mật khẩu cũ)</li>
            <li>• Ảnh minh chứng đã chuyển: {summary.imagesOk}{summary.imagesFail ? ` — ${summary.imagesFail} ảnh lỗi (vẫn trỏ về Drive cũ)` : ''}</li>
            <li>• Chuyển tiếp máy chủ cũ → mới: {summary.forwardNote ? `chưa bật (${summary.forwardNote})` : 'đã bật'}</li>
          </ul>
          <p className="text-xs text-slate-600">Bước tiếp theo: đăng nhập lại bằng tài khoản cũ của bạn trên máy chủ mới. NVVH dùng QR kết nối cũ (hoặc tem QR cũ) vẫn hoạt động bình thường vì máy chủ cũ đã chuyển tiếp sang máy chủ mới.</p>
          <button type="button" className="btn-primary w-full" onClick={finish}>Đăng nhập bằng tài khoản cũ trên máy chủ mới</button>
          {workspaces.some((w) => w.workspace_id === current.workspace_id) ? (
            <button type="button" className="tap w-full px-3 text-xs text-slate-500 underline" onClick={() => { if (window.confirm('Gỡ máy chủ CŨ khỏi thiết bị này? Chỉ gỡ lối tắt trên máy; máy chủ cũ vẫn chuyển tiếp trên Google.')) removeWorkspace(current.workspace_id); }}>
              Gỡ máy chủ cũ khỏi thiết bị này
            </button>
          ) : null}
        </div>
      ) : null}
    </AppShell>
  );
}
