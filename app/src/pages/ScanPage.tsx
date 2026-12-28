import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { callWorkspace, ApiError, errorMessage, isNetworkError } from '../lib/api';
import { getCachedDevice, searchCachedDevices } from '../lib/db';
import { parseQrText } from '../lib/qr';
import { cn, normalizeApiUrl } from '../lib/utils';
import type { Device, DeviceDetail } from '../types';
import { AppShell } from '../components/Layout';
import { QrScanner } from '../components/QrScanner';
import { Alert, Spinner } from '../components/ui';
import { hapticTap } from '../lib/haptics';

export default function ScanPage() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const { current, auth, online, serverDown } = useApp();
  const offline = !online || serverDown;
  const token = auth?.token || '';
  const mode: 'inspect' | 'view' = params.get('mode') === 'view' ? 'view' : 'inspect';

  const [scanKey, setScanKey] = useState(0);
  const [message, setMessage] = useState<{ tone: 'error' | 'warn' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Device[]>([]);
  const [searching, setSearching] = useState(false);

  const rescan = (msg?: { tone: 'error' | 'warn' | 'info'; text: string }) => {
    setMessage(msg || null);
    setScanKey((k) => k + 1);
  };

  const openByQr = useCallback(async (qr: string) => {
    if (!current || !token) return;
    hapticTap();
    if (mode === 'view') {
      nav(`/device/${encodeURIComponent(qr)}`);
      return;
    }
    setBusy(true);
    // Tra bản sao thiết bị đã lưu trên máy; trả về true nếu đã điều hướng được
    const openCached = async (): Promise<boolean> => {
      const cached = await getCachedDevice(current.workspace_id, qr).catch(() => null);
      if (!cached) return false;
      if (cached.decommissioned_at || cached.computed_status === 'DECOMMISSIONED') {
        rescan({ tone: 'warn', text: `Vị trí ${qr} đã thu hồi — ngừng sử dụng, không thể kiểm tra.` });
        return true;
      }
      nav(`/inspect/${encodeURIComponent(cached.id)}`);
      return true;
    };
    try {
      // Đang ngoại tuyến: tra máy ngay, không chờ gọi mạng
      if (offline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        if (await openCached()) return;
        rescan({ tone: 'error', text: 'Không có kết nối mạng và chưa có dữ liệu thiết bị này trên máy. Hãy kết nối mạng ít nhất một lần (để app tải danh sách thiết bị về máy) rồi quét lại.' });
        return;
      }
      const res = await callWorkspace<DeviceDetail>(current, 'getDevice', { qr_code_id: qr }, token);
      if (res.device.decommissioned_at) {
        rescan({ tone: 'warn', text: `Vị trí ${qr} đã thu hồi — ngừng sử dụng, không thể kiểm tra.` });
        return;
      }
      nav(`/inspect/${encodeURIComponent(res.device.id)}`);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'NOT_FOUND') { rescan({ tone: 'error', text: 'Mã QR không thuộc công trình này.' }); return; }
      // Vừa mất kết nối: dùng bản sao thiết bị đã lưu trên máy để vẫn mở checklist kiểm tra
      if (isNetworkError(e)) {
        if (await openCached()) return;
        rescan({ tone: 'error', text: 'Không có kết nối mạng và chưa có dữ liệu thiết bị này trên máy. Hãy kết nối mạng ít nhất một lần (để app tải danh sách thiết bị về máy) rồi quét lại.' });
        return;
      }
      rescan({ tone: 'error', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }, [current, token, mode, nav, offline]);

  const onDecode = async (text: string) => {
    const parsed = parseQrText(text);
    if (!parsed) { rescan({ tone: 'error', text: 'Mã QR không hợp lệ. Thử lại hoặc dùng "Tìm thiết bị".' }); return; }
    if (parsed.type === 'connect') {
      rescan({ tone: 'info', text: 'Đây là QR Kết nối Công trình. Mở màn hình Kết nối để thêm công trình này.' });
      return;
    }
    if (parsed.type === 'card' || parsed.type === 'qr') {
      if (parsed.type === 'card') {
        if (parsed.api_url && current && normalizeApiUrl(parsed.api_url) !== current.api_url) {
          rescan({ tone: 'error', text: 'Mã QR không thuộc công trình này.' });
          return;
        }
        if (parsed.tenant_id && current && parsed.tenant_id !== current.tenant_id) {
          rescan({ tone: 'error', text: 'Mã QR không thuộc công trình này.' });
          return;
        }
      }
      if (parsed.qr_code_id) await openByQr(parsed.qr_code_id);
    }
  };

  const search = useCallback(async () => {
    if (!current || !token) return;
    const q = query.trim();
    if (!q) { setResults([]); return; }
    setSearching(true);
    try {
      const res = await callWorkspace<{ devices: Device[] }>(current, 'listDevices', { filters: { search: q } }, token);
      setResults((res.devices || []).slice(0, 30));
    } catch {
      // Ngoại tuyến: tìm trong danh sách thiết bị đã lưu trên máy
      setResults(await searchCachedDevices(current.workspace_id, q).catch(() => []));
    } finally {
      setSearching(false);
    }
  }, [current, token, query]);

  useEffect(() => {
    if (!showManual) return;
    const t = window.setTimeout(search, 300);
    return () => window.clearTimeout(t);
  }, [showManual, search]);

  const pick = (d: Device) => {
    if (mode === 'view') { nav(`/device/${encodeURIComponent(d.qr_code_id)}`); return; }
    if (d.computed_status === 'DECOMMISSIONED') {
      setMessage({ tone: 'warn', text: `Vị trí ${d.qr_code_id} đã thu hồi — ngừng sử dụng, không thể kiểm tra.` });
      return;
    }
    nav(`/inspect/${encodeURIComponent(d.id)}`);
  };

  return (
    <AppShell title="Quét QR thiết bị" subtitle={mode === 'inspect' ? 'Chế độ Kiểm tra định kỳ (MODE_INSPECTION)' : 'Chế độ Xem thông tin (MODE_VIEW_INFO)'} back={() => nav(-1)}>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <button type="button" className={cn('tap border text-sm', mode === 'inspect' ? 'border-pccc-ink bg-pccc-ink text-white' : 'border-pccc-line bg-white text-pccc-ink')} onClick={() => { setParams({}); rescan(); }}>
          Kiểm tra định kỳ
        </button>
        <button type="button" className={cn('tap border text-sm', mode === 'view' ? 'border-pccc-ink bg-pccc-ink text-white' : 'border-pccc-line bg-white text-pccc-ink')} onClick={() => { setParams({ mode: 'view' }); rescan(); }}>
          Xem thông tin
        </button>
      </div>

      {offline ? (
        <Alert tone="info" className="mb-3">Đang ngoại tuyến — vẫn quét QR kiểm tra được bằng danh sách thiết bị đã lưu trên máy; kết quả sẽ tự đồng bộ khi có mạng.</Alert>
      ) : null}

      {message ? (
        <Alert tone={message.tone === 'error' ? 'error' : message.tone === 'warn' ? 'warn' : 'info'} className="mb-3">
          {message.text}
          {message.text.startsWith('Đây là QR Kết nối') ? (
            <button type="button" className="ml-1 font-bold underline" onClick={() => nav('/connect')}>Mở Kết nối</button>
          ) : null}
        </Alert>
      ) : null}

      <div className="relative">
        <QrScanner key={scanKey} hint={mode === 'inspect' ? 'Quét mã QR trên tem thiết bị để mở checklist kiểm tra' : 'Quét mã QR trên tem thiết bị để xem thẻ theo dõi'} onDecode={onDecode} />
        {busy ? <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-white/70"><Spinner className="text-pccc-red" /></div> : null}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" className="btn-ghost text-sm" onClick={() => rescan()}>↻ Quét lại</button>
        <button type="button" className="btn-ghost text-sm" onClick={() => setShowManual((v) => !v)}>{showManual ? 'Ẩn tìm kiếm' : 'Tìm thiết bị'}</button>
      </div>

      {showManual ? (
        <div className="panel mt-3 p-3">
          <label className="label" htmlFor="scan-search">QR không đọc được? Tìm theo mã hiệu / vị trí / tên thiết bị</label>
          <input id="scan-search" className="field" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="VD: VH.BB.124.126 hoặc HL 8-17" />
          {searching ? <Spinner className="mt-2 text-pccc-red" /> : null}
          <div className="mt-2 space-y-2">
            {results.map((d) => (
              <button key={d.id} type="button" onClick={() => pick(d)} className="block w-full rounded-lg border border-pccc-line p-2.5 text-left hover:bg-slate-50">
                <div className="mono text-xs font-semibold text-slate-600">{d.qr_code_id} • {d.device_code}</div>
                <div className="text-sm font-bold text-pccc-ink">{d.device_name}</div>
                <div className="text-xs text-slate-600">{d.room_corridor} — {d.location_detail}</div>
              </button>
            ))}
            {!searching && query.trim() && results.length === 0 ? <p className="text-sm text-slate-600">Không tìm thấy thiết bị phù hợp.</p> : null}
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
