import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { callWorkspace, errorMessage } from '../lib/api';
import { seedDevicesToImportRows } from '../lib/excelImport';
import { buildConnectUrl } from '../lib/qr';
import { currentAppBase, isLocalhostBase, loadImageFile } from '../lib/utils';
import seedFile from '../data/sonla_seed_data.json';
import type { ImportResult, SeedFile } from '../types';
import { AppShell } from '../components/Layout';
import { Alert, Footer, Spinner } from '../components/ui';
import { QrImage } from '../components/QrImage';

const seed = seedFile as unknown as SeedFile;

async function logoToDataUrl(file: File): Promise<string> {
  const img = await loadImageFile(file);
  const max = 256;
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (w > max || h > max) {
    if (w >= h) { h = Math.round((h * max) / w); w = max; } else { w = Math.round((w * max) / h); h = max; }
  }
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không xử lý được ảnh logo.');
  ctx.drawImage(img, 0, 0, w, h);
  let url = canvas.toDataURL('image/png');
  if (url.length > 280000) url = canvas.toDataURL('image/jpeg', 0.8);
  return url;
}

export default function OnboardingPage() {
  const nav = useNavigate();
  const { current, auth, config, updateConfigCache, addWorkspace } = useApp();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [org, setOrg] = useState(config?.organization_name || '');
  const [dept, setDept] = useState(config?.department_name || '');
  const [logo, setLogo] = useState(config?.logo_base64 || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [source, setSource] = useState<'seed' | 'blank' | 'excel'>('seed');
  const [baseUrl, setBaseUrl] = useState(current?.app_base_url || (isLocalhostBase(currentAppBase()) ? '' : currentAppBase()));
  const fileRef = useRef<HTMLInputElement>(null);

  if (!current || !auth) {
    nav('/connect', { replace: true });
    return null;
  }
  const token = auth.token;

  const saveInfo = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await callWorkspace<{ config: typeof config }>(current, 'updateConfig', {
        patch: { organization_name: org.trim(), department_name: dept.trim(), logo_base64: logo },
        reason: 'Onboarding: thông tin đơn vị',
      }, token);
      if (res.config) updateConfigCache(res.config);
      setStep(2);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const loadSeed = async () => {
    setError('');
    setBusy(true);
    try {
      setProgress('Cập nhật danh mục vị trí trực…');
      const cfgRes = await callWorkspace<{ config: typeof config }>(current, 'updateConfig', { patch: { duty_positions: seed.duty_positions }, reason: 'Onboarding: vị trí trực mẫu Sơn La' }, token);
      if (cfgRes.config) updateConfigCache(cfgRes.config);
      const rows = seedDevicesToImportRows(seed.devices);
      const chunkSize = 80;
      let created = 0, updated = 0, errors = 0;
      for (let i = 0; i < rows.length; i += chunkSize) {
        setProgress(`Đang nạp dữ liệu mẫu Sơn La: ${Math.min(i + chunkSize, rows.length)}/${rows.length} thiết bị…`);
        const res = await callWorkspace<ImportResult>(current, 'importDevices', { rows: rows.slice(i, i + chunkSize), mode: 'UPSERT_BY_CODE', file_name: 'sonla_seed_data.json' }, token, 120000);
        created += res.created_count; updated += res.updated_count; errors += res.error_count;
      }
      setProgress(`Hoàn tất: tạo mới ${created}, cập nhật ${updated}${errors ? `, lỗi ${errors}` : ''}.`);
      setStep(3);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const finish = (next: 'dashboard' | 'import') => {
    if (baseUrl.trim() && baseUrl.trim() !== (current.app_base_url || '')) {
      addWorkspace({ api_url: current.api_url, tenant_id: current.tenant_id, org_name: org || current.org_name, app_base_url: baseUrl.trim() });
    }
    localStorage.setItem(`pccc_onboarded_${current.workspace_id}`, '1');
    nav(next === 'import' ? '/admin?tab=import' : '/', { replace: true });
  };

  const appBase = (baseUrl.trim() || currentAppBase());
  const connectUrl = buildConnectUrl(appBase, { api_url: current.api_url, tenant_id: current.tenant_id, org_name: org || current.org_name || '' });

  return (
    <AppShell title="Thiết lập công trình" subtitle={`Bước ${step}/3 — ${step === 1 ? 'Thông tin đơn vị' : step === 2 ? 'Nguồn dữ liệu' : 'Chia sẻ kết nối'}`} showNav={false}>
      {error ? <Alert className="mb-3">{error}</Alert> : null}

      {step === 1 ? (
        <div className="panel space-y-3 p-4">
          <div>
            <label className="label" htmlFor="ob-org">Tên đơn vị / công trình</label>
            <input id="ob-org" className="field" value={org} onChange={(e) => setOrg(e.target.value)} placeholder="VD: Nhà máy Thủy điện Sơn La" />
          </div>
          <div>
            <label className="label" htmlFor="ob-dept">Phân xưởng / phòng ban</label>
            <input id="ob-dept" className="field" value={dept} onChange={(e) => setDept(e.target.value)} placeholder="VD: Phân xưởng Vận hành Sơn La" />
          </div>
          <div>
            <label className="label" htmlFor="ob-logo">Logo (tùy chọn, ≤ 200KB)</label>
            <div className="flex items-center gap-3">
              {logo ? <img src={logo} alt="Logo" className="h-16 w-16 rounded-lg border border-pccc-line object-contain" /> : null}
              <input id="ob-logo" ref={fileRef} type="file" accept="image/*" className="hidden" onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try { setLogo(await logoToDataUrl(f)); setError(''); } catch (err) { setError(errorMessage(err)); }
              }} />
              <button type="button" className="btn-ghost" onClick={() => fileRef.current?.click()}>Chọn ảnh logo</button>
              {logo ? <button type="button" className="tap min-h-[48px] px-3 text-sm text-pccc-redDark" onClick={() => setLogo('')}>Bỏ logo</button> : null}
            </div>
          </div>
          <button type="button" className="btn-primary w-full" disabled={busy || !org.trim()} onClick={saveInfo}>
            {busy ? <Spinner /> : null} Lưu &amp; tiếp tục
          </button>
          <button type="button" className="tap w-full text-sm text-slate-600" onClick={() => setStep(2)}>Bỏ qua bước này</button>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="space-y-3">
          <div className="panel p-4">
            <h2 className="mb-2 font-bold text-pccc-ink">Chọn nguồn dữ liệu ban đầu</h2>
            <div className="space-y-2">
              <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${source === 'seed' ? 'border-pccc-ink bg-slate-50' : 'border-pccc-line'}`}>
                <input type="radio" name="src" className="mt-1 h-5 w-5" checked={source === 'seed'} onChange={() => setSource('seed')} />
                <span>
                  <span className="block font-bold text-pccc-ink">Mẫu Thủy điện Sơn La ({seed.meta.total_devices} thiết bị)</span>
                  <span className="block text-xs text-slate-600">5 sổ Excel gốc: DKTT, TGM1, TGM2, TGM3, TPP — gồm BCH, HCH, EXIT, CSSC, trang thiết bị cá nhân. Mã QR sinh cố định theo vị trí.</span>
                </span>
              </label>
              <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${source === 'blank' ? 'border-pccc-ink bg-slate-50' : 'border-pccc-line'}`}>
                <input type="radio" name="src" className="mt-1 h-5 w-5" checked={source === 'blank'} onChange={() => setSource('blank')} />
                <span>
                  <span className="block font-bold text-pccc-ink">Trắng (tự nhập sau)</span>
                  <span className="block text-xs text-slate-600">Bắt đầu danh sách trống, thêm vị trí mới hoặc import Excel trong mục Quản trị.</span>
                </span>
              </label>
              <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${source === 'excel' ? 'border-pccc-ink bg-slate-50' : 'border-pccc-line'}`}>
                <input type="radio" name="src" className="mt-1 h-5 w-5" checked={source === 'excel'} onChange={() => setSource('excel')} />
                <span>
                  <span className="block font-bold text-pccc-ink">Import Excel của đơn vị</span>
                  <span className="block text-xs text-slate-600">Đi tới trang Quản trị → Import Excel sau khi hoàn tất thiết lập.</span>
                </span>
              </label>
            </div>
            {progress ? <div className="mt-3 rounded-lg border border-pccc-line bg-slate-50 px-3 py-2 text-xs font-medium text-pccc-ink2">{progress}</div> : null}
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <button type="button" className="btn-ghost sm:w-auto" disabled={busy} onClick={() => setStep(1)}>← Quay lại</button>
              {source === 'seed' ? (
                <button type="button" className="btn-primary flex-1" disabled={busy} onClick={loadSeed}>{busy ? <Spinner /> : null} Nạp dữ liệu mẫu Sơn La</button>
              ) : source === 'blank' ? (
                <button type="button" className="btn-primary flex-1" disabled={busy} onClick={() => setStep(3)}>Tiếp tục với danh sách trắng</button>
              ) : (
                <button type="button" className="btn-primary flex-1" disabled={busy} onClick={() => finish('import')}>Đi tới Import Excel</button>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="space-y-3">
          <div className="panel p-4">
            <h2 className="font-bold text-pccc-ink">QR Kết nối Công trình</h2>
            <p className="mb-3 text-xs text-slate-600">Co-Admin và NVVH quét QR này (hoặc mở link) để thêm công trình vào app và đăng nhập bằng tài khoản do Owner cấp.</p>
            <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
              <div className="rounded-xl border border-pccc-line bg-white p-2"><QrImage text={connectUrl} size={190} /></div>
              <div className="min-w-0 flex-1 space-y-2">
                <div>
                  <label className="label" htmlFor="ob-base">Địa chỉ web app (dùng trong QR tem thiết bị)</label>
                  <input id="ob-base" className="field font-mono text-xs" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://<owner>.github.io/<repo>/" />
                  {!baseUrl.trim() ? <p className="mt-1 text-xs text-pccc-amberDark">Chưa có địa chỉ web app: tem QR in từ máy này sẽ trỏ về localhost (chỉ dùng được trên máy này). Hãy nhập địa chỉ GitHub Pages.</p> : null}
                </div>
                <div className="rounded-lg bg-slate-50 p-2">
                  <div className="mb-1 text-[11px] font-semibold text-slate-500">Link kết nối</div>
                  <textarea readOnly className="mono h-20 w-full resize-none bg-transparent text-[10px] text-pccc-ink2" value={connectUrl} />
                  <div className="mt-1 flex flex-wrap gap-2">
                    <button type="button" className="btn-ghost min-h-[44px] px-3 text-sm" onClick={() => navigator.clipboard?.writeText(connectUrl).catch(() => undefined)}>Sao chép link</button>
                    {typeof navigator.share === 'function' ? (
                      <button type="button" className="btn-ghost min-h-[44px] px-3 text-sm" onClick={() => navigator.share({ title: 'Kết nối PCCC', text: connectUrl }).catch(() => undefined)}>Chia sẻ</button>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <button type="button" className="btn-ghost sm:w-auto" onClick={() => setStep(2)}>← Quay lại</button>
              <button type="button" className="btn-primary flex-1" onClick={() => finish('dashboard')}>Vào ứng dụng</button>
            </div>
          </div>
        </div>
      ) : null}

      <Footer />
    </AppShell>
  );
}
