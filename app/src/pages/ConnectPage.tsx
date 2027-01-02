import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp, hasValidAuthFor } from '../state/AppContext';
import { callApi, errorMessage } from '../lib/api';
import { parseQrText, readDParamFromLocation } from '../lib/qr';
import { currentAppBase, isLocalhostBase, normalizeApiUrl } from '../lib/utils';
import type { Workspace } from '../types';
import { AppShell } from '../components/Layout';
import { QrScanner } from '../components/QrScanner';
import { InstallGuide } from '../components/InstallGuide';
import { PasswordField } from '../components/PasswordField';
import { Alert, Footer, LoadingBlock, Modal, Spinner } from '../components/ui';
import { hapticTap } from '../lib/haptics';

interface PingResult {
  app_version: string;
  tenant_id: string;
  schema_version: string;
  organization_name?: string;
}

interface ActivateResult {
  token: string;
  expires_at: string;
  user: { id: string; username: string; full_name: string; role: 'OWNER_ADMIN'; is_active: boolean };
  pin: string;
  pin_note: string;
}

export default function ConnectPage() {
  const nav = useNavigate();
  const loc = useLocation();
  const { workspaces, current, addWorkspace, switchWorkspace, setAuthFor, removeWorkspace } = useApp();

  const [panel, setPanel] = useState<'none' | 'connect' | 'setup'>('none');
  const [scanning, setScanning] = useState(false);
  const [tenantCode, setTenantCode] = useState('');
  const [serverUrl, setServerUrl] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  // Setup owner
  const [apiUrl, setApiUrl] = useState('');
  const [appBase, setAppBase] = useState(() => (isLocalhostBase(currentAppBase()) ? '' : currentAppBase()));
  const [ping, setPing] = useState<PingResult | null>(null);
  const [setupCode, setSetupCode] = useState('');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [newPinModal, setNewPinModal] = useState<{ pin: string; wsId: string } | null>(null);

  const connectWith = async (raw: string) => {
    setError('');
    setInfo('');
    const parsed = parseQrText(raw);
    // Chấp nhận QR Kết nối Công trình và cả QR tem thiết bị (có sẵn api_url + tenant_id trong tem)
    if (!parsed || !parsed.api_url || (parsed.type !== 'connect' && parsed.type !== 'card')) {
      setError('QR/link không phải mã kết nối công trình hợp lệ.');
      return;
    }
    setBusy(true);
    try {
      // Lấy mã công trình hiện hành từ máy chủ; QR Kết nối / tem in trước khi đổi mã (mang mã cũ) vẫn dùng được
      const p = await callApi<PingResult>(parsed.api_url, 'ping');
      const ws = addWorkspace({
        api_url: parsed.api_url,
        tenant_id: p.tenant_id,
        org_name: parsed.org_name || p.organization_name || '',
        app_base_url: parsed.app_url || (isLocalhostBase(currentAppBase()) ? '' : currentAppBase()),
      });
      switchWorkspace(ws.workspace_id);
      hapticTap();
      nav(hasValidAuthFor(ws.workspace_id) ? '/' : '/login', { replace: true });
    } catch (e) {
      setError(`Không kết nối được: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const finishConnect = (ws: Workspace) => {
    switchWorkspace(ws.workspace_id);
    hapticTap();
    nav(hasValidAuthFor(ws.workspace_id) ? '/' : '/login', { replace: true });
  };

  /** Danh bạ công trình đi kèm app (tenants.json): tenant_id → địa chỉ máy chủ Web App */
  const fetchTenantDirectory = async (): Promise<Array<{ tenant_id?: string; api_url?: string; org_name?: string }>> => {
    try {
      const res = await fetch(new URL('tenants.json', currentAppBase()).toString(), { cache: 'no-store' });
      if (!res.ok) return [];
      const data = (await res.json()) as { tenants?: Array<{ tenant_id?: string; api_url?: string; org_name?: string }> };
      return Array.isArray(data.tenants) ? data.tenants : [];
    } catch {
      return [];
    }
  };

  // Kết nối bằng mã công trình (tenant_id): tra công trình đã lưu, danh bạ tenants.json và các máy chủ đã biết
  const connectByTenant = async () => {
    setError('');
    setInfo('');
    const raw = tenantCode.trim();
    if (!raw) return;
    if (/^https?:\/\//i.test(raw) || raw.includes('#/connect') || raw.includes('#/card')) { await connectWith(raw); return; }
    const tid = raw.toUpperCase();
    setBusy(true);
    try {
      const saved = workspaces.find((w) => String(w.tenant_id).toUpperCase() === tid);
      if (saved) { finishConnect(saved); return; }
      // Danh bạ có thể còn ghi mã cũ (file tĩnh trong app, không sửa được khi đổi mã công trình):
      // thử ping mọi máy chủ trong danh bạ (ưu tiên mục ghi đúng mã) rồi so mã do máy chủ trả về.
      const dir = await fetchTenantDirectory();
      const dirUrls = dir
        .filter((t) => t && t.api_url)
        .sort((a, b) => Number(String(b.tenant_id || '').toUpperCase() === tid) - Number(String(a.tenant_id || '').toUpperCase() === tid))
        .map((t) => normalizeApiUrl(String(t.api_url)));
      const srv = normalizeApiUrl(serverUrl);
      const urls = Array.from(new Set<string>([
        ...dirUrls,
        ...(srv ? [srv] : []),
        ...(current ? [current.api_url] : []),
        ...workspaces.map((w) => w.api_url),
      ]));
      let lastErr = '';
      let lastUrl = '';
      let otherTenant = '';
      for (const url of urls) {
        try {
          const p = await callApi<PingResult>(url, 'ping');
          if (String(p.tenant_id).toUpperCase() === tid) {
            const ws = addWorkspace({
              api_url: url,
              tenant_id: p.tenant_id,
              org_name: p.organization_name || '',
              app_base_url: isLocalhostBase(currentAppBase()) ? (current?.app_base_url || '') : currentAppBase(),
            });
            finishConnect(ws);
            return;
          }
          otherTenant = String(p.tenant_id || '');
        } catch (e) { lastErr = errorMessage(e); lastUrl = url; /* thử máy chủ kế tiếp */ }
      }
      setAdvancedOpen(true);
      if (dirUrls.length && !serverUrl.trim()) setServerUrl(dirUrls[0]);
      if (otherTenant) {
        setError(`Máy chủ phản hồi mã công trình "${otherTenant}", không phải "${tid}". Kiểm tra lại mã công trình.`);
      } else if (lastErr) {
        setError(`Không kết nối được tới máy chủ của công trình "${tid}" (${lastUrl}): ${lastErr} Hãy dán địa chỉ máy chủ Web App (Apps Script) hiện hành vào ô bên dưới rồi bấm Kết nối lại.`);
      } else {
        setError(`Không tìm thấy công trình có mã "${tid}". Hãy quét QR Kết nối (hoặc QR tem thiết bị), hoặc dán địa chỉ máy chủ Web App (Apps Script) vào ô bên dưới rồi bấm Kết nối lại.`);
      }
    } finally {
      setBusy(false);
    }
  };

  // QR Kết nối mở từ URL /connect?d=...
  useEffect(() => {
    const d = readDParamFromLocation(loc.search, loc.hash);
    if (!d) return;
    const obj = parseQrText(`${loc.search}${loc.hash}#d=${d}`) || parseQrText(`#/connect?d=${d}`);
    if (obj && obj.type === 'connect' && obj.api_url) {
      connectWith(`#/connect?d=${d}`);
    } else {
      setError('Liên kết kết nối không hợp lệ.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const checkPing = async () => {
    setError('');
    setPing(null);
    const url = apiUrl.trim();
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/.test(url)) {
      setError('URL Web App phải có dạng https://script.google.com/macros/s/.../exec');
      return;
    }
    setBusy(true);
    try {
      const p = await callApi<PingResult>(url, 'ping');
      setPing(p);
      if (!appBase) setAppBase(isLocalhostBase(currentAppBase()) ? '' : currentAppBase());
    } catch (e) {
      setError(`Không gọi được ping: ${errorMessage(e)}. Kiểm tra đã triển khai Web App (Deploy) với quyền Thực thi bằng tôi (Execute as: Me) và Truy cập: Bất kỳ ai (Who has access: Anyone) chưa.`);
    } finally {
      setBusy(false);
    }
  };

  const activate = async () => {
    if (!ping) return;
    setError('');
    if (password.length < 6) { setError('Mật khẩu phải từ 6 ký tự.'); return; }
    if (password !== password2) { setError('Nhập lại mật khẩu không khớp.'); return; }
    setBusy(true);
    try {
      const url = apiUrl.trim();
      const res = await callApi<ActivateResult>(url, 'activateOwner', {
        setup_code: setupCode.trim(),
        username: username.trim(),
        password,
        full_name: fullName.trim(),
        device_info: navigator.userAgent.slice(0, 120),
      });
      const ws = addWorkspace({
        api_url: url,
        tenant_id: ping.tenant_id,
        org_name: ping.organization_name || '',
        app_base_url: appBase.trim(),
      });
      switchWorkspace(ws.workspace_id);
      setAuthFor(ws, { token: res.token, user: res.user, expires_at: res.expires_at });
      hapticTap();
      setNewPinModal({ pin: res.pin, wsId: ws.workspace_id });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const dParamLoading = !!readDParamFromLocation(loc.search, loc.hash) && busy;

  return (
    <AppShell title="Kết nối Công trình" subtitle="Chọn công trình đã lưu hoặc thiết lập công trình mới">
      {dParamLoading ? <LoadingBlock label="Đang kết nối công trình từ QR…" /> : null}
      {error && panel !== 'connect' ? <Alert className="mb-3">{error}</Alert> : null}
      {info ? <Alert tone="success" className="mb-3">{info}</Alert> : null}

      {panel === 'none' ? (
        <>
          <div className="mb-4 grid gap-2">
            <button type="button" className="btn-primary w-full" onClick={() => { setPanel('connect'); setScanning(true); setError(''); setAdvancedOpen(false); }}>
              Quét QR kết nối / Nhập mã công trình
            </button>
            <button type="button" className="btn-dark w-full" onClick={() => { setPanel('setup'); setError(''); setPing(null); }}>
              Thiết lập công trình mới (Chủ công trình — Owner)
            </button>
          </div>

          {workspaces.length > 0 ? (
            <div className="mb-4">
              <h2 className="mb-2 text-sm font-bold text-pccc-ink2">Công trình đã lưu trên thiết bị này</h2>
              <div className="space-y-2">
                {workspaces.map((w) => (
                  <div key={w.workspace_id} className={`panel p-3 ${current?.workspace_id === w.workspace_id ? 'border-pccc-ink' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-bold text-pccc-ink">{w.org_name || '(Chưa đặt tên đơn vị)'}</div>
                        <div className="mono text-xs text-slate-600">{w.tenant_id} • {w.workspace_id}</div>
                        <div className="truncate text-[11px] text-slate-500">{w.api_url}</div>
                      </div>
                      <div className="flex shrink-0 flex-col gap-1">
                        <button type="button" className="btn-ghost min-h-[44px] px-3 text-sm" onClick={() => { switchWorkspace(w.workspace_id); nav(hasValidAuthFor(w.workspace_id) ? '/' : '/login', { replace: true }); }}>Mở</button>
                        <button type="button" className="tap min-h-[44px] px-3 text-xs text-pccc-redDark" onClick={() => { if (confirm(`Xoá công trình "${w.org_name || w.tenant_id}" khỏi thiết bị này? (Dữ liệu trên Google Drive không bị ảnh hưởng)`)) removeWorkspace(w.workspace_id); }}>Xoá</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="panel mb-4 p-4 text-sm text-slate-600">
              Chưa có công trình nào. <b>Co-Admin / NVVH</b>: quét QR Kết nối Công trình do Owner chia sẻ.
              <b> Owner</b>: chọn "Thiết lập Công trình mới" sau khi đã chạy <span className="mono">setup()</span> và Deploy Apps Script.
            </div>
          )}
        </>
      ) : null}

      {panel === 'connect' ? (
        <div className="panel p-3">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold text-pccc-ink">Quét QR / Nhập mã công trình</h2>
            <button type="button" className="tap min-h-[44px] px-2 text-sm text-slate-600" onClick={() => { setPanel('none'); setScanning(false); setError(''); }}>Đóng</button>
          </div>
          {error ? <Alert className="mb-3">{error}</Alert> : null}
          {scanning ? (
            <div className="relative">
              <QrScanner
                hint="Đưa mã QR Kết nối Công trình (hoặc QR tem thiết bị có thẻ điện tử) vào khung hình — mã đúng sẽ tự kết nối"
                onDecode={(text) => {
                  const parsed = parseQrText(text);
                  if (!parsed || !parsed.api_url || (parsed.type !== 'connect' && parsed.type !== 'card')) {
                    setError(parsed && parsed.type === 'qr'
                      ? 'Đây là mã QR chỉ có mã tem (không kèm thông tin công trình). Hãy quét QR Kết nối hoặc QR tem thiết bị in trên tem.'
                      : 'Mã QR không hợp lệ. Hãy quét mã QR Kết nối Công trình do Chủ công trình (Owner) chia sẻ, hoặc nhập mã công trình bên dưới.');
                    return;
                  }
                  setError('');
                  setScanning(false);
                  connectWith(text);
                }}
              />
              {busy ? <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-white/70"><Spinner className="text-pccc-red" /></div> : null}
            </div>
          ) : (
            <button type="button" className="btn-ghost mb-3 w-full" onClick={() => { setError(''); setScanning(true); }}>{busy ? 'Đang kết nối…' : 'Mở lại camera quét QR'}</button>
          )}
          <label className="label mt-3" htmlFor="tenant-connect">Hoặc nhập / dán mã công trình (tenant_id)</label>
          <div className="flex gap-2">
            <input id="tenant-connect" className="field font-mono uppercase" value={tenantCode} onChange={(e) => setTenantCode(e.target.value)} placeholder="VD: T-2R3P2X" autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
            <button type="button" className="btn-primary shrink-0 px-4" disabled={busy || !tenantCode.trim()} onClick={connectByTenant}>
              {busy ? <Spinner /> : null} Kết nối
            </button>
          </div>
          <button type="button" className="mt-3 flex w-full items-center justify-between gap-2 rounded-lg border border-pccc-line bg-slate-50 px-2.5 py-2 text-left text-xs font-semibold text-pccc-ink2" aria-expanded={advancedOpen} onClick={() => setAdvancedOpen((v) => !v)}>
            <span>Chưa kết nối được bằng mã công trình?</span>
            <span aria-hidden>{advancedOpen ? '▾' : '▸'}</span>
          </button>
          {advancedOpen ? (
            <div className="mt-1.5 rounded-lg border border-pccc-line bg-slate-50 p-2.5 text-xs text-slate-600">
              <p>Nhập địa chỉ máy chủ Web App (Google Apps Script, kết thúc bằng /exec) của công trình — dùng cùng mã công trình ở trên rồi bấm Kết nối lại. Trong Apps Script: Triển khai → Quản lý các tùy chọn triển khai → ô URL → Sao chép.</p>
              <input id="server-url" className="field mt-1.5 font-mono text-xs" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} placeholder="https://script.google.com/macros/s/.../exec" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
            </div>
          ) : null}
        </div>
      ) : null}

      {panel === 'setup' ? (
        <div className="panel p-3">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold text-pccc-ink">Thiết lập Công trình mới</h2>
            <button type="button" className="tap min-h-[44px] px-2 text-sm text-slate-600" onClick={() => setPanel('none')}>Đóng</button>
          </div>
          <InstallGuide />
          <label className="label" htmlFor="api-url">URL Web App (kết thúc bằng /exec)</label>
          <input id="api-url" className="field font-mono text-xs" value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} placeholder="https://script.google.com/macros/s/.../exec" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          <label className="label mt-3" htmlFor="app-base">Địa chỉ Web App (để in tem QR, VD https://ten.github.io/repo/)</label>
          <input id="app-base" className="field font-mono text-xs" value={appBase} onChange={(e) => setAppBase(e.target.value)} placeholder="https://<owner>.github.io/<repo>/" />
          <button type="button" className="btn-dark mt-3 w-full" disabled={busy} onClick={checkPing}>
            {busy ? <Spinner /> : null} Kiểm tra kết nối (ping)
          </button>

          {ping ? (
            <div className="mt-4 rounded-lg border border-pccc-green bg-pccc-greenSoft p-3 text-sm">
              <div className="font-bold text-pccc-greenDark">✔ Kết nối thành công</div>
              <div className="mt-1 text-pccc-ink2">Tenant: <span className="mono font-semibold">{ping.tenant_id}</span> • Phiên bản {ping.app_version}</div>
              <div className="mt-4 space-y-3 border-t border-pccc-green/40 pt-3">
                <div>
                  <label className="label" htmlFor="setup-code">Mã kích hoạt (Setup code)</label>
                  <input id="setup-code" className="field font-mono uppercase" value={setupCode} onChange={(e) => setSetupCode(e.target.value.toUpperCase())} placeholder="VD: AB12CD34" autoCapitalize="characters" />
                </div>
                <div>
                  <label className="label" htmlFor="owner-username">Tên đăng nhập chủ công trình (Owner)</label>
                  <input id="owner-username" className="field font-mono" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="VD: admin" autoCapitalize="off" />
                </div>
                <div>
                  <label className="label" htmlFor="owner-name">Họ tên</label>
                  <input id="owner-name" className="field" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Nguyễn Văn A" />
                </div>
                <div>
                  <label className="label" htmlFor="owner-pw">Mật khẩu (≥ 6 ký tự)</label>
                  <PasswordField id="owner-pw" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
                </div>
                <div>
                  <label className="label" htmlFor="owner-pw2">Nhập lại mật khẩu</label>
                  <PasswordField id="owner-pw2" value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" />
                  {password2 && password !== password2 ? <p className="mt-1 text-xs font-semibold text-pccc-redDark">Mật khẩu nhập lại không khớp.</p> : null}
                </div>
                <button type="button" className="btn-primary w-full" disabled={busy || !setupCode || !username || !fullName || password.length < 6 || password !== password2} onClick={activate}>
                  {busy ? <Spinner /> : null} Kích hoạt chủ công trình (Owner) &amp; tạo công trình
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 text-center text-xs text-slate-500">Thiết bị này đã lưu {workspaces.length} công trình</div>
      <Footer />

      <Modal open={!!newPinModal} title="PIN quản trị mới" onClose={() => undefined}>
        <p className="text-sm text-pccc-ink2">PIN này chỉ hiển thị <b>một lần</b>. Hãy ghi lại và đổi lại trong Cài đặt khi cần. PIN dùng để sửa định danh gốc thiết bị, đổi cấu hình và Factory Reset.</p>
        <div className="mono my-4 rounded-lg border-2 border-dashed border-pccc-ink bg-slate-50 py-4 text-center text-4xl font-bold tracking-[0.35em]">{newPinModal?.pin}</div>
        <button
          type="button"
          className="btn-primary w-full"
          onClick={() => { const id = newPinModal?.wsId; setNewPinModal(null); nav('/onboarding', { state: { wsId: id } }); }}
        >
          Đã ghi lại — tiếp tục thiết lập ban đầu (Onboarding)
        </button>
      </Modal>
    </AppShell>
  );
}
