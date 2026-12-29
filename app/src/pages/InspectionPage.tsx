import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { callWorkspace, errorMessage, isNetworkError } from '../lib/api';
import { CHECKLISTS, CO2_WEIGHT_HINTS } from '../data/checklists';
import { compressImage, cn, formatDateTime, formatPeriod, formatPeriodLabel, uuid, vnMonth } from '../lib/utils';
import { getCachedDevice, getDb } from '../lib/db';
import { hapticSuccess, hapticTap } from '../lib/haptics';
import type { ChecklistItemResult, DeviceDetail, Inspection, InspectionResult } from '../types';
import { AppShell } from '../components/Layout';
import { Alert, LoadingBlock, ResultBadge, StatusBadge } from '../components/ui';

interface LocalImage {
  dataUrl: string;
  sizeBytes: number;
  name: string;
}

export default function InspectionPage() {
  const nav = useNavigate();
  const { deviceId = '' } = useParams();
  const { current, auth, config, runSync, refreshSync, onlineEpoch } = useApp();
  const token = auth?.token || '';
  const [detail, setDetail] = useState<DeviceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);

  const [checks, setChecks] = useState<Record<string, InspectionResult | ''>>({});
  const [yellowGauge, setYellowGauge] = useState(false);
  const [weight, setWeight] = useState('');
  const [csscTotal, setCsscTotal] = useState('');
  const [csscPassed, setCsscPassed] = useState('');
  const [note, setNote] = useState('');
  const [images, setImages] = useState<LocalImage[]>([]);
  const [imgBusy, setImgBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ record: Inspection; offlineQueued: boolean } | null>(null);
  const [paperSigned, setPaperSigned] = useState(false);
  const [needRefill, setNeedRefill] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (async () => {
      if (!current || !token) return;
      // Đang ngoại tuyến: dùng bản sao thiết bị đã lưu trên máy ngay, không chờ gọi mạng
      const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
      const useCache = async (): Promise<boolean> => {
        const cached = await getCachedDevice(current.workspace_id, deviceId).catch(() => null);
        if (!cached) return false;
        setDetail({ device: cached, inspections: [], total_inspections: 0, replacements: [], period: '', duty_positions: [] });
        setOffline(true);
        setError('');
        setCsscTotal(cached.total_bulbs !== null && cached.total_bulbs !== undefined ? String(cached.total_bulbs) : '');
        return true;
      };
      try {
        if (isOffline && (await useCache())) { setLoading(false); return; }
        const res = await callWorkspace<DeviceDetail>(current, 'getDevice', { device_id: deviceId }, token);
        setDetail(res);
        setOffline(false);
        setError('');
        setCsscTotal(res.device.total_bulbs !== null && res.device.total_bulbs !== undefined ? String(res.device.total_bulbs) : '');
      } catch (e) {
        // Vừa mất kết nối: dùng bản sao thiết bị đã lưu trên máy để vẫn kiểm tra được
        const handled = isNetworkError(e) ? await useCache() : false;
        if (!handled) setError(errorMessage(e));
      } finally {
        setLoading(false);
      }
    })();
  }, [current, token, deviceId, onlineEpoch]);

  const device = detail?.device;
  const items = device ? CHECKLISTS[device.category] || [] : [];

  const csscTotalN = Number(csscTotal);
  const csscPassedN = Number(csscPassed);
  const csscValid = !!device && device.category === 'CHIEU_SANG_SU_CO'
    ? csscTotal.trim() !== '' && csscPassed.trim() !== '' && Number.isFinite(csscTotalN) && Number.isFinite(csscPassedN) && csscTotalN >= 0 && csscPassedN >= 0 && csscPassedN <= csscTotalN && Number.isInteger(csscTotalN) && Number.isInteger(csscPassedN)
    : true;
  const csscFailed = device && device.category === 'CHIEU_SANG_SU_CO' && csscValid ? csscTotalN - csscPassedN : 0;

  const allChosen = items.length > 0 && items.every((i) => checks[i.code] === 'PASS' || checks[i.code] === 'FAIL');
  const anyFail = items.some((i) => checks[i.code] === 'FAIL') || (device?.category === 'CHIEU_SANG_SU_CO' && csscFailed > 0);
  const result: InspectionResult = anyFail ? 'FAIL' : 'PASS';
  const needsImage = result === 'FAIL';
  const canSave = allChosen && csscValid && (!needsImage || images.length > 0) && !saving;

  const isPowder = !!device && device.category === 'BINH_CHUA_CHAY' && /bột/i.test(device.device_name || '');
  const isCo2 = !!device && device.category === 'BINH_CHUA_CHAY' && /CO2|MT\d/i.test(device.device_name || '');
  const isAirCylinder = !!device && device.category === 'TRANG_THIET_BI_CA_NHAN' && /dưỡng khí|bình khí|bình thở|SCBA|oxygen/i.test(device.device_name || '');
  const canNeedRefill = !!device && (device.category === 'BINH_CHUA_CHAY' || isAirCylinder);
  const weightHint = useMemo(() => CO2_WEIGHT_HINTS.find((h) => h.match.test(`${device?.device_name || ''} ${device?.origin_country || ''}`)), [device]);
  const previewMonth = vnMonth(new Date(), config?.period_start_day);

  const setCheck = (code: string, status: InspectionResult) => {
    hapticTap();
    setChecks((c) => ({ ...c, [code]: status }));
  };

  const onPickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setImgBusy(true);
    setError('');
    try {
      const res = await compressImage(f);
      if (res.sizeBytes > 300 * 1024) throw new Error('Ảnh sau khi nén vẫn vượt 300KB. Hãy chụp lại gần hơn.');
      setImages((arr) => [...arr, { dataUrl: res.dataUrl, sizeBytes: res.sizeBytes, name: f.name || 'anh.jpg' }].slice(0, 4));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setImgBusy(false);
    }
  };

  const confirmSave = async () => {
    if (!current || !auth || !device || !canSave) return;
    setSaving(true);
    setError('');
    try {
      const id = uuid();
      const captured = new Date().toISOString();
      const checklistDetails: ChecklistItemResult[] = items.map((i) => ({
        item_code: i.code,
        item_label: i.label,
        status: (checks[i.code] || 'PASS') as InspectionResult,
      }));
      const record: Inspection = {
        id,
        device_id: device.id,
        qr_code_id: device.qr_code_id,
        duty_position: device.duty_position,
        sub_zone: device.sub_zone,
        category: device.category,
        inspection_month: previewMonth,
        captured_at_device: captured,
        inspector_name: auth.user.full_name,
        result,
        checklist_details: checklistDetails,
        measured_weight_kg: isCo2 && weight.trim() !== '' && Number.isFinite(Number(weight)) ? Number(weight) : null,
        yellow_gauge_note: isPowder && !!checks['BCH-03'] && checks['BCH-03'] === 'PASS' ? yellowGauge : false,
        cssc_total_bulbs: device.category === 'CHIEU_SANG_SU_CO' ? csscTotalN : null,
        cssc_passed_bulbs: device.category === 'CHIEU_SANG_SU_CO' ? csscPassedN : null,
        cssc_failed_bulbs: device.category === 'CHIEU_SANG_SU_CO' ? csscFailed : null,
        note: note.trim(),
        evidence_images: [],
        paper_card_signed: false,
        need_refill: canNeedRefill ? needRefill : false,
      };
      const db = getDb(current.workspace_id);
      await db.transaction('rw', db.pending_inspections, db.pending_images, async () => {
        await db.pending_inspections.put({ id, created_at: captured, payload: record, status: 'pending' });
        for (let i = 0; i < images.length; i++) {
          await db.pending_images.add({
            record_id: id,
            qr_code_id: device.qr_code_id,
            index: i + 1,
            data_url: images[i].dataUrl,
            file_name: `${device.qr_code_id}_${id}_${i + 1}.jpg`,
            created_at: captured,
          });
        }
      });
      await hapticSuccess();
      setSaved({ record, offlineQueued: offline || !navigator.onLine });
      await refreshSync();
      runSync().catch(() => undefined);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <AppShell title="Kiểm tra thiết bị"><LoadingBlock /></AppShell>;
  if (!device) {
    return (
      <AppShell title="Kiểm tra thiết bị" back={() => nav(-1)}>
        <Alert>{error || 'Không tìm thấy thiết bị.'}</Alert>
      </AppShell>
    );
  }

  if (saved) {
    return (
      <AppShell title="Đã ghi nhận kết quả" showNav={false}>
        <div className="panel overflow-hidden">
          <div className={cn('px-4 py-5 text-center text-white', saved.record.result === 'PASS' ? 'bg-pccc-green' : 'bg-pccc-red')}>
            <div className="text-4xl" aria-hidden>{saved.record.result === 'PASS' ? '✔' : '✖'}</div>
            <div className="mt-1 text-xl font-extrabold">{saved.record.result === 'PASS' ? 'ĐẠT' : 'KHÔNG ĐẠT'}</div>
            <div className="text-sm font-medium opacity-90">{saved.record.result === 'PASS' ? 'Thiết bị đạt yêu cầu kiểm tra' : 'Đã ghi nhận lỗi & ảnh minh chứng'}</div>
          </div>
          <div className="space-y-2 p-4 text-sm">
            <div className="flex justify-between gap-2"><span className="text-slate-500">Mã QR</span><span className="mono font-bold">{saved.record.qr_code_id}</span></div>
            <div className="flex justify-between gap-2"><span className="text-slate-500">Mã hiệu</span><span className="mono font-bold">{device.device_code}</span></div>
            <div className="flex justify-between gap-2"><span className="text-slate-500">Thiết bị</span><span className="text-right font-semibold">{device.device_name}</span></div>
            <div className="flex justify-between gap-2"><span className="text-slate-500">Thời điểm</span><span className="text-right font-semibold">{formatDateTime(saved.record.captured_at_device)}</span></div>
            <div className="flex justify-between gap-2"><span className="text-slate-500">Kỳ kiểm tra</span><span className="font-bold">{formatPeriodLabel(saved.record.inspection_month)}</span></div>
            <div className="flex justify-between gap-2"><span className="text-slate-500">Người kiểm tra</span><span className="text-right font-semibold">{saved.record.inspector_name}</span></div>
            {canNeedRefill ? <div className="flex justify-between gap-2"><span className="text-slate-500">Cần nạp/sạc bổ sung</span><span className="font-bold">{saved.record.need_refill ? 'Có' : 'Không'}</span></div> : null}
            {saved.offlineQueued ? (
              <Alert tone="warn">Đang ngoại tuyến — bản ghi đã lưu vào hàng đợi trên máy và sẽ tự đồng bộ khi có mạng.</Alert>
            ) : null}
            {config?.require_paper_card_sign ? (
              <label className="mt-2 flex items-start gap-2 rounded-lg border border-pccc-amber bg-pccc-amberSoft p-3 text-sm">
                <input type="checkbox" className="mt-0.5 h-5 w-5" checked={paperSigned} onChange={(e) => setPaperSigned(e.target.checked)} />
                <span className="font-medium text-pccc-amberDark">Đã ghi &amp; ký vào thẻ kiểm tra giấy (nhắc nhở — không bắt buộc)</span>
              </label>
            ) : null}
          </div>
        </div>
        <div className="mt-4 space-y-2">
          <button type="button" className="btn-primary w-full" onClick={() => nav('/scan', { replace: true })}>TIẾP TỤC QUÉT QR THIẾT BỊ KẾ TIẾP</button>
          <button type="button" className="btn-ghost w-full" onClick={() => nav('/', { replace: true })}>KẾT THÚC PHIÊN KIỂM TRA</button>
        </div>
      </AppShell>
    );
  }

  if (device.decommissioned_at) {
    return (
      <AppShell title="Kiểm tra thiết bị" back={() => nav(-1)}>
        <Alert tone="warn">Thiết bị đã thu hồi — ngừng sử dụng, không thể kiểm tra.</Alert>
      </AppShell>
    );
  }

  return (
    <AppShell title={device.device_name} subtitle={`${device.qr_code_id} • ${device.device_code}`} back={() => nav(-1)}>
      {error ? <Alert className="mb-3">{error}</Alert> : null}
      {offline ? <Alert tone="info" className="mb-3">Đang ngoại tuyến — dùng thông tin thiết bị lưu trên máy. Kết quả kiểm tra sẽ lưu vào hàng đợi và tự đồng bộ khi có mạng.</Alert> : null}

      <div className="tag-card mb-3 p-3 pl-4" style={{ ['--tag-color' as string]: '#0F172A' }}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-pccc-ink">{device.device_name}</div>
            <div className="mono text-base font-bold leading-tight text-pccc-redDark">{device.device_code || '—'}</div>
            <div className="mono text-xs font-semibold text-pccc-ink">{device.qr_code_id}</div>
            <div className="truncate text-xs text-slate-600">{device.room_corridor ? `${device.room_corridor} — ` : ''}{device.location_detail || device.elevation_section}</div>
            <div className="mt-0.5 text-xs text-slate-600">Kỳ dự kiến: <span className="mono font-bold">{formatPeriod(previewMonth)}</span> • {device.last_inspection_month === previewMonth ? `Đã kiểm tra kỳ này: ${device.last_inspection_result === 'PASS' ? 'Đạt' : 'Không đạt'} (${formatDateTime(device.last_inspected_at)})` : 'Chưa kiểm tra trong kỳ này'}</div>
          </div>
          <StatusBadge status={device.computed_status} short />
        </div>
      </div>

      <div className="space-y-3">
        {items.map((it) => {
          const chosen = checks[it.code];
          const isCssc02 = it.code === 'CSSC-02';
          return (
            <div key={it.code} className={cn('panel p-3', chosen === 'FAIL' && 'border-pccc-red', chosen === 'PASS' && 'border-pccc-green')}>
              <div className="mb-2 flex items-start gap-2">
                <span className="mono shrink-0 rounded bg-pccc-ink px-1.5 py-0.5 text-[11px] font-bold text-white">{it.code}</span>
                <span className="text-sm font-semibold text-pccc-ink">{it.label}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setCheck(it.code, 'PASS')} aria-pressed={chosen === 'PASS'} className={cn('tap min-h-[52px] border-2 text-base', chosen === 'PASS' ? 'border-pccc-green bg-pccc-green text-white' : 'border-pccc-green bg-white text-pccc-greenDark')}>
                  ✔ Đạt
                </button>
                <button type="button" onClick={() => setCheck(it.code, 'FAIL')} aria-pressed={chosen === 'FAIL'} className={cn('tap min-h-[52px] border-2 text-base', chosen === 'FAIL' ? 'border-pccc-red bg-pccc-red text-white' : 'border-pccc-red bg-white text-pccc-redDark')}>
                  ✖ Không đạt
                </button>
              </div>

              {it.code === 'BCH-03' && isPowder && chosen === 'PASS' ? (
                <label className="mt-2 flex items-start gap-2 rounded-lg border border-pccc-amber bg-pccc-amberSoft p-2.5 text-sm">
                  <input type="checkbox" className="mt-0.5 h-5 w-5" checked={yellowGauge} onChange={(e) => setYellowGauge(e.target.checked)} />
                  <span className="font-medium text-pccc-amberDark">Kim áp suất chỉ vạch vàng — vẫn Đạt nhưng cần theo dõi (ghi chú "Vàng – Đạt")</span>
                </label>
              ) : null}

              {it.code === 'BCH-03' && isCo2 ? (
                <div className="mt-2">
                  <label className="label" htmlFor="co2-weight">Cân nặng thực tế (kg, tùy chọn)</label>
                  <input id="co2-weight" type="number" inputMode="decimal" step="0.1" min="0" className="field" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="VD: 15.2" />
                  {weightHint ? <p className="mt-1 text-xs text-slate-600">Ngưỡng tham khảo: {weightHint.label}</p> : <p className="mt-1 text-xs text-slate-600">Ngưỡng tham khảo: MT5 VN ≥ 14,8 kg • MT5 TQ ≥ 16,1 kg • MT3 VN ≥ 8,9 kg • MT3 TQ ≥ 8,7 kg</p>}
                </div>
              ) : null}

              {isCssc02 ? (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <label className="label" htmlFor="cssc-total">Tổng số bóng</label>
                    <input id="cssc-total" type="number" inputMode="numeric" min="0" step="1" className="field" value={csscTotal} onChange={(e) => setCsscTotal(e.target.value)} />
                  </div>
                  <div>
                    <label className="label" htmlFor="cssc-passed">Số bóng đạt</label>
                    <input id="cssc-passed" type="number" inputMode="numeric" min="0" step="1" className="field" value={csscPassed} onChange={(e) => setCsscPassed(e.target.value)} />
                  </div>
                  <div className="col-span-2 text-xs font-semibold text-slate-600">
                    {csscTotal.trim() === '' || csscPassed.trim() === '' ? 'Nhập tổng số bóng và số bóng đạt.' : !csscValid ? 'Số bóng đạt phải từ 0 đến tổng số bóng (số nguyên).' : `Số bóng không đạt: ${csscFailed} ${csscFailed > 0 ? '→ cần chọn/Không đạt & chụp ảnh' : '→ Đạt'}`}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {canNeedRefill ? (
        <div className="panel mt-3 p-3">
          <label className="flex items-start gap-2 rounded-lg border border-pccc-amber bg-pccc-amberSoft p-3 text-sm">
            <input type="checkbox" className="mt-0.5 h-5 w-5" checked={needRefill} onChange={(e) => setNeedRefill(e.target.checked)} />
            <span>
              <span className="block font-bold text-pccc-amberDark">Cần nạp/sạc bổ sung</span>
              <span className="block text-xs text-pccc-ink2">{isAirCylinder ? 'Bình dưỡng khí cần nạp/sạc bổ sung' : 'Bình chữa cháy cần nạp/sạc bổ sung'} — hiển thị ở mục “Cần nạp/sạc bổ sung” trên Tổng quan.</span>
            </span>
          </label>
        </div>
      ) : null}

      <div className="panel mt-3 p-3">
        <label className="label" htmlFor="insp-note">Ghi chú / mô tả lỗi</label>
        <textarea id="insp-note" className="field min-h-[84px]" value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: Hỏng 02 bóng tại hành lang; vỏ bình móp nhẹ…" />
      </div>

      <div className="panel mt-3 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <div className="text-sm font-bold text-pccc-ink">Ảnh minh chứng {needsImage ? <span className="text-pccc-redDark">(bắt buộc khi Không đạt)</span> : <span className="font-normal text-slate-500">(không bắt buộc)</span>}</div>
            <div className="text-xs text-slate-500">Ảnh nén JPEG, tối đa 1024px, &lt; 300KB</div>
          </div>
          <span className="mono text-xs font-bold text-slate-600">{images.length} ảnh</span>
        </div>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPickImage} />
        <button type="button" className="btn-ghost w-full" disabled={imgBusy || images.length >= 4} onClick={() => fileRef.current?.click()}>
          {imgBusy ? 'Đang nén ảnh…' : '📷 Chụp / chọn ảnh minh chứng'}
        </button>
        {images.length > 0 ? (
          <div className="mt-2 grid grid-cols-3 gap-2">
            {images.map((im, i) => (
              <div key={i} className="relative overflow-hidden rounded-lg border border-pccc-line">
                <img src={im.dataUrl} alt={`Ảnh ${i + 1}`} className="h-24 w-full object-cover" />
                <span className="absolute bottom-0 left-0 bg-black/60 px-1 text-[10px] font-semibold text-white">{(im.sizeBytes / 1024).toFixed(0)} KB</span>
                <button type="button" onClick={() => setImages((arr) => arr.filter((_, idx) => idx !== i))} className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-sm font-bold text-pccc-redDark" aria-label="Xoá ảnh">×</button>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="sticky bottom-[76px] z-20 mt-4 rounded-xl border border-pccc-line bg-white/95 p-3 shadow-tag backdrop-blur">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-pccc-ink">Kết quả tổng:</span>
          <ResultBadge result={result} />
        </div>
        {!allChosen ? <p className="mb-2 text-xs font-semibold text-pccc-amberDark">Chọn [Đạt] hoặc [Không đạt] cho đủ {items.length} hạng mục để mở nút xác nhận.</p> : null}
        {needsImage && images.length === 0 ? <p className="mb-2 text-xs font-semibold text-pccc-redDark">Kết quả Không đạt bắt buộc có ít nhất 1 ảnh minh chứng.</p> : null}
        <button type="button" className={cn('w-full min-h-[52px] rounded-lg text-base font-extrabold text-white', canSave ? (result === 'PASS' ? 'bg-pccc-green hover:bg-pccc-greenDark' : 'bg-pccc-red hover:bg-pccc-redDark') : 'cursor-not-allowed bg-slate-400')} disabled={!canSave} onClick={confirmSave}>
          {saving ? 'Đang lưu…' : result === 'PASS' ? 'XÁC NHẬN ĐẠT & LƯU' : 'XÁC NHẬN KHÔNG ĐẠT & LƯU'}
        </button>
      </div>
    </AppShell>
  );
}
