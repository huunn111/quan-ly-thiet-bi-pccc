import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { callApi, errorMessage } from '../lib/api';
import { b64urlDecode, formatDate, formatDateTime, formatPeriodLabel, daysUntil, cn } from '../lib/utils';
import { readDParamFromLocation } from '../lib/qr';
import type { PublicCardData } from '../types';
import { Footer, LoadingBlock, ResultBadge, StatusBadge, InfoRow, Alert } from '../components/ui';
import { STATUS_TONE } from '../lib/utils';

interface CardParams {
  api_url: string;
  tenant_id: string;
  qr_code_id: string;
}

/** Thẻ theo dõi điện tử công khai — KHÔNG cần đăng nhập (§4.4, §6.2) */
export default function CardPage() {
  const loc = useLocation();
  const nav = useNavigate();
  const d = readDParamFromLocation(loc.search, loc.hash);
  const parsed = d ? b64urlDecode<CardParams>(d) : null;
  const [card, setCard] = useState<PublicCardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      if (!parsed || !parsed.api_url || !parsed.qr_code_id) {
        setError('Liên kết thẻ không hợp lệ hoặc thiếu mã QR thiết bị.');
        setLoading(false);
        return;
      }
      try {
        const res = await callApi<PublicCardData>(parsed.api_url, 'getPublicCard', { qr_code_id: parsed.qr_code_id });
        setCard(res);
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setLoading(false);
      }
    })();
  }, [d]);

  if (loading) {
    return <div className="min-h-full bg-pccc-ink p-6 text-white"><div className="mx-auto max-w-md"><LoadingBlock label="Đang tải thẻ theo dõi điện tử…" /></div></div>;
  }

  const org = card?.organization_name || 'Thẻ theo dõi thiết bị PCCC';
  const closeCard = () => {
    if (loc.key && loc.key !== 'default') nav(-1);
    else if (window.opener) window.close();
    else nav('/');
  };

  return (
    <div className="min-h-full bg-pccc-ink pb-6 text-white">
      <header className="border-b border-white/15 px-4 pb-4 pt-5">
        <div className="mx-auto flex max-w-md items-start gap-3">
          {card?.logo_base64 ? <img src={card.logo_base64} alt="Logo" className="h-12 w-12 shrink-0 rounded-lg bg-white object-contain p-1" /> : <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-pccc-red text-2xl" aria-hidden>🔥</div>}
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-pccc-amber">Thẻ theo dõi điện tử PCCC</div>
            <h1 className="truncate text-lg font-extrabold leading-tight">{org}</h1>
            {card?.department_name ? <div className="truncate text-xs text-slate-300">{card.department_name}</div> : null}
          </div>
          <button type="button" onClick={closeCard} className="tap min-h-[44px] shrink-0 border border-white/30 bg-white/10 px-3 text-xs font-bold text-white" aria-label="Đóng thẻ điện tử và quay lại ứng dụng">✕ Đóng</button>
        </div>
      </header>

      <main className="mx-auto max-w-md space-y-3 px-4 pt-4">
        {error ? <Alert tone="error">{error}</Alert> : null}

        {card && card.computed_status === 'DECOMMISSIONED' ? (
          <div className="rounded-xl border-2 border-slate-400 bg-slate-200 p-5 text-center text-pccc-ink">
            <div className="text-4xl" aria-hidden>■</div>
            <div className="mt-1 text-lg font-extrabold">Vị trí đã ngừng sử dụng</div>
            {card.device_code ? <div className="mono mt-1 text-lg font-bold text-pccc-redDark">{card.device_code}</div> : null}
            <div className="mono mt-1 text-sm font-semibold">{card.qr_code_id}</div>
            <div className="mt-1 text-sm">{card.device_name}</div>
          </div>
        ) : null}

        {card && card.computed_status !== 'DECOMMISSIONED' ? (
          <>
            <div className={cn('rounded-xl border-2 bg-white p-4 text-pccc-ink', STATUS_TONE[card.computed_status]?.border || 'border-slate-300')}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-xl font-extrabold leading-tight">{card.device_name}</h2>
                  <div className="mono text-lg font-bold leading-tight text-pccc-redDark">{card.device_code || '—'}</div>
                  <div className="mono text-sm font-semibold text-pccc-ink">{card.qr_code_id}</div>
                </div>
                <StatusBadge status={card.computed_status} />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                {card.expiry_date ? (
                  (() => {
                    const days = daysUntil(card.expiry_date);
                    return (
                      <span className={cn('rounded-md border px-2 py-1 font-bold', days !== null && days < 0 ? 'border-pccc-red bg-pccc-redSoft text-pccc-redDark' : days !== null && days <= 90 ? 'border-pccc-amber bg-pccc-amberSoft text-pccc-amberDark' : 'border-pccc-green bg-pccc-greenSoft text-pccc-greenDark')}>
                        Hạn sử dụng: {formatDate(card.expiry_date)} {days !== null ? (days < 0 ? `(quá hạn ${-days} ngày)` : `(còn ${days} ngày)`) : ''}
                      </span>
                    );
                  })()
                ) : <span className="rounded-md border border-slate-300 bg-slate-100 px-2 py-1 font-semibold text-slate-600">Chưa nhập hạn sử dụng</span>}
                <span className="rounded-md border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-700">{card.category}</span>
              </div>
              <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-sm">
                <div className="font-bold text-pccc-ink">{card.location_detail || card.room_corridor || card.sub_zone}</div>
                <div className="text-xs text-slate-600">{card.sub_zone} • {card.duty_position} {card.room_corridor ? `• ${card.room_corridor}` : ''}</div>
                {card.elevation_section ? <div className="mt-0.5 text-xs text-slate-500">{card.elevation_section}</div> : null}
              </div>
              <div className="mt-3">
                <InfoRow label="Quy cách kỹ thuật" value={card.specifications} />
                <InfoRow label="Nước sản xuất" value={card.origin_country} />
                <InfoRow label="Ngày đưa vào sử dụng" value={card.commissioned_date ? formatDate(card.commissioned_date) : ''} />
                <InfoRow label="Số tem kiểm định" value={card.inspection_stamp_no} mono />
                <InfoRow label="Ngày nạp sạc gần nhất" value={card.last_recharge_date ? formatDate(card.last_recharge_date) : ''} />
                <InfoRow label="Hạn sử dụng / bảo dưỡng chuyên sâu" value={card.expiry_date ? formatDate(card.expiry_date) : ''} />
                <InfoRow label="Kiểm tra gần nhất" value={card.last_inspected_at ? `${formatDateTime(card.last_inspected_at)} — ${card.last_inspected_by || ''}` : 'Chưa kiểm tra'} />
              </div>
            </div>

            <div className="rounded-xl bg-white p-4 text-pccc-ink">
              <h3 className="mb-2 text-sm font-extrabold">Nhật ký kiểm tra định kỳ (12 kỳ gần nhất)</h3>
              {card.inspections && card.inspections.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-pccc-line text-slate-500">
                        <th className="py-1.5 pr-2">Kỳ</th>
                        <th className="py-1.5 pr-2">Ngày giờ</th>
                        <th className="py-1.5 pr-2">Kết quả</th>
                        <th className="py-1.5 pr-2">Người kiểm tra</th>
                        <th className="py-1.5">Ghi chú</th>
                      </tr>
                    </thead>
                    <tbody>
                      {card.inspections.map((r, i) => (
                        <tr key={i} className="border-b border-slate-100 align-top">
                          <td className="py-2 pr-2 font-semibold">{formatPeriodLabel(r.inspection_month)}</td>
                          <td className="py-2 pr-2">{formatDateTime(r.captured_at_device)}</td>
                          <td className="py-2 pr-2"><ResultBadge result={r.result} /></td>
                          <td className="py-2 pr-2">{r.inspector_name}</td>
                          <td className="py-2">{r.note || ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-slate-600">Chưa có kết quả kiểm tra định kỳ.</p>
              )}
            </div>
          </>
        ) : null}

        <Footer className="text-slate-400" />
      </main>
    </div>
  );
}
