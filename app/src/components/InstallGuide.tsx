import { useState } from 'react';
import { BACKEND_BUNDLE } from '../data/backendBundle';
import { cn } from '../lib/utils';

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* thử cách cũ */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch { return false; }
}

/** Hướng dẫn tạo máy chủ Google (Apps Script) bằng bộ cài 1 file — dùng chung cho Thiết lập mới và Di trú. */
export function InstallGuide({ defaultOpen = false, heading = 'Hướng dẫn tạo máy chủ Google (khoảng 2 phút)' }: { defaultOpen?: boolean; heading?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');

  const onCopy = async () => {
    const ok = await copyText(BACKEND_BUNDLE);
    setCopied(ok ? 'ok' : 'fail');
    window.setTimeout(() => setCopied('idle'), 2500);
  };

  return (
    <div className="mb-3 rounded-lg border border-pccc-line bg-slate-50">
      <button type="button" className="flex min-h-[48px] w-full items-center justify-between gap-2 px-3 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="text-sm font-bold text-pccc-ink">{heading}</span>
        <span className="text-xs font-semibold text-slate-600">{open ? 'Thu gọn ▲' : 'Mở ra ▼'}</span>
      </button>
      {open ? (
        <div className="space-y-3 border-t border-pccc-line px-3 py-3 text-sm text-pccc-ink2">
          <p className="text-xs text-slate-600">Máy chủ là một project Apps Script nằm trong tài khoản Google sẽ lưu dữ liệu (Drive + Sheets). Mỗi công trình dùng một tài khoản Google riêng.</p>
          <ol className="list-decimal space-y-1.5 pl-5 text-[13px]">
            <li>Bấm <b>Sao chép mã máy chủ</b> bên dưới (1 file duy nhất, không cần tạo nhiều file).</li>
            <li>Mở <a className="font-semibold text-pccc-redDark underline" href="https://script.google.com/home" target="_blank" rel="noreferrer">script.google.com</a> bằng tài khoản Google muốn dùng làm nhà lưu trữ → <b>Dự án mới (New project)</b>.</li>
            <li>Xoá hết nội dung mặc định trong <span className="mono">Code.gs</span>, dán mã vừa sao chép vào, bấm <b>Lưu (Save)</b> (Ctrl+S).</li>
            <li>Chọn hàm <span className="mono font-bold">setup</span> → <b>Chạy (Run)</b> → <b>Cho phép (Allow)</b> (cấp quyền) → mở <b>Nhật ký thực thi (Execution log)</b>, ghi lại 3 dòng: <span className="mono">TENANT_ID</span>, <span className="mono">SETUP_CODE</span>, <span className="mono">PIN_QUẢN_TRỊ_MẶC_ĐỊNH</span>.</li>
            <li><b>Triển khai (Deploy) → Triển khai mới (New deployment) → Ứng dụng web (Web app)</b>: Thực thi bằng (Execute as) <b>Me — Tôi</b>, Ai có quyền truy cập (Who has access) <b>Anyone — Bất kỳ ai</b> → <b>Triển khai (Deploy)</b> → sao chép <b>URL ứng dụng web (Web app URL)</b> (kết thúc bằng <span className="mono">/exec</span>) → dán vào ô bên dưới.</li>
          </ol>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" className={cn('tap w-full text-sm font-bold text-white', copied === 'ok' ? 'bg-pccc-green' : 'bg-pccc-ink hover:bg-black')} onClick={onCopy}>
              {copied === 'ok' ? '✔ Đã sao chép mã máy chủ' : copied === 'fail' ? 'Không sao chép được — thử lại' : `Sao chép mã máy chủ (${Math.round(BACKEND_BUNDLE.length / 1024)} KB)`}
            </button>
            <a className="tap w-full border border-pccc-line bg-white text-center text-sm font-bold leading-[48px] text-pccc-ink" href="https://script.google.com/home" target="_blank" rel="noreferrer">Mở script.google.com</a>
          </div>
          {copied === 'fail' ? <p className="text-xs text-pccc-redDark">Trình duyệt chặn sao chép. Mở file <span className="mono">backend/PCCC_Backend.gs</span> trong thư mục dự án để copy thủ công.</p> : null}
        </div>
      ) : null}
    </div>
  );
}
