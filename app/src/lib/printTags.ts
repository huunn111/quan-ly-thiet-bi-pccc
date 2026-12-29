import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import type { AppConfig, Device } from '../types';
import { buildCardUrl } from './qr';
import { categoryLabel, downloadDataUrl } from './utils';

interface TagInput {
  device: Device;
  config: AppConfig;
  apiUrl: string;
  appBase: string;
}

function truncate(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  let t = text;
  if (ctx.measureText(t).width <= maxWidth) return t;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
  return t + '…';
}

/** Ngắt văn bản thành nhiều dòng theo bề rộng; quá maxLines thì cắt "…" ở dòng cuối. */
function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  const flush = () => { if (cur) { lines.push(cur); cur = ''; } };
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (ctx.measureText(test).width <= maxWidth) { cur = test; continue; }
    flush();
    if (ctx.measureText(w).width <= maxWidth) { cur = w; continue; }
    let chunk = '';
    for (const ch of w) {
      if (ctx.measureText(chunk + ch).width > maxWidth) { lines.push(chunk); chunk = ch; } else chunk += ch;
    }
    cur = chunk;
  }
  flush();
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines - 1);
  kept.push(truncate(ctx, lines.slice(maxLines - 1).join(' '), maxWidth));
  return kept;
}

/** Vẽ 1 tem QR (600x300 logic px, scale 2) bằng canvas để giữ nguyên tiếng Việt có dấu. */
export async function renderTagCanvas(input: TagInput): Promise<HTMLCanvasElement> {
  const { device, config, apiUrl, appBase } = input;
  const W = 600, H = 300, S = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * S; canvas.height = H * S;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không tạo được canvas.');
  ctx.scale(S, S);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);
  // Dải màu đỏ PCCC bên trái (tem theo vị trí)
  ctx.fillStyle = '#DC2626';
  ctx.fillRect(1, 1, 14, H - 2);
  // Lỗ treo tem
  ctx.fillStyle = '#eef2f7';
  ctx.beginPath(); ctx.arc(36, 30, 9, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#94A3B8'; ctx.lineWidth = 1.5; ctx.stroke();

  // Cột chữ trái rộng tối đa 300px (56..356); cột QR bắt đầu x=368
  const TEXT_W = 300;
  ctx.fillStyle = '#0F172A';
  ctx.textBaseline = 'alphabetic';
  // Tên đơn vị
  ctx.font = '600 15px "Be Vietnam Pro", sans-serif';
  const org = truncate(ctx, config.organization_name || 'ĐƠN VỊ QUẢN LÝ PCCC', TEXT_W);
  ctx.fillText(org, 56, 36);
  // Tên thiết bị (tối đa 2 dòng)
  ctx.font = '800 24px "Be Vietnam Pro", sans-serif';
  const name = device.device_name || categoryLabel(device.category);
  let line1 = name, line2 = '';
  if (ctx.measureText(name).width > TEXT_W) {
    let cut = name.length;
    while (cut > 1 && ctx.measureText(name.slice(0, cut)).width > TEXT_W) cut--;
    line1 = name.slice(0, cut).trim();
    line2 = truncate(ctx, name.slice(cut).trim(), TEXT_W);
  }
  ctx.fillText(line1, 56, 74);
  if (line2) ctx.fillText(line2, 56, 104);
  // Mã hiệu (chữ to, màu đỏ)
  ctx.font = '700 22px "Roboto Mono", monospace';
  ctx.fillStyle = '#B91C1C';
  ctx.fillText(truncate(ctx, device.device_code || '—', TEXT_W), 56, 142);
  // Mã QR định danh vị trí (chữ nhỏ, màu đen, ngay dưới mã hiệu)
  ctx.font = '500 17px "Roboto Mono", monospace';
  ctx.fillStyle = '#0F172A';
  ctx.fillText(truncate(ctx, device.qr_code_id, TEXT_W), 56, 170);
  // Vị trí đặt thiết bị — chỉ trong cột trái nên QR to không che chữ
  ctx.font = '500 15px "Be Vietnam Pro", sans-serif';
  ctx.fillStyle = '#334155';
  const locText = [device.room_corridor, device.location_detail].filter(Boolean).join(' — ') || categoryLabel(device.category);
  const locLines = wrapLines(ctx, locText, TEXT_W - 10, 3);
  let locY = 200;
  for (let i = 0; i < locLines.length; i++) { ctx.fillText(locLines[i], 56, locY); locY += 18; }
  // Vị trí trực: "Vị trí: Trực ĐKTT" (lấy tên khu vực trong danh mục, không có thì dùng mã)
  const duty = (config.duty_positions || []).find((p) => p.code === device.duty_position);
  const subName = duty?.sub_zones?.find((s) => s.code === device.sub_zone)?.name || device.sub_zone;
  ctx.fillText(truncate(ctx, `Vị trí: Trực ${subName}`, TEXT_W - 10), 56, locY);
  // QR to bên phải: 216x216, cách mép phải 16px, dưới còn 2 dòng chú thích + chân tem
  const QR_X = 368, QR_Y = 16, QR_S = 216;
  const cardUrl = buildCardUrl(appBase, apiUrl, config.tenant_id, device.qr_code_id);
  const qrData = await QRCode.toDataURL(cardUrl, { width: 480, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0F172A', light: '#FFFFFF' } });
  const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('Không tạo được mã QR.'));
    im.src = qrData;
  });
  ctx.drawImage(qrImg, QR_X, QR_Y, QR_S, QR_S);
  ctx.strokeStyle = '#CBD5E1'; ctx.lineWidth = 1; ctx.strokeRect(QR_X, QR_Y, QR_S, QR_S);
  // Chú thích dưới QR (căn giữa trong cột QR)
  const qrMid = QR_X + QR_S / 2;
  ctx.font = '600 11px "Be Vietnam Pro", sans-serif';
  ctx.fillStyle = '#64748B';
  ctx.textAlign = 'center';
  ctx.fillText('Quét QR để xem', qrMid, 244);
  ctx.fillText('Thẻ theo dõi thiết bị điện tử', qrMid, 259);
  ctx.textAlign = 'left';
  // Chân tem
  ctx.font = '500 12px "Be Vietnam Pro", sans-serif';
  ctx.fillText('Kiểm tra định kỳ hằng tháng', 56, 280);
  return canvas;
}

export async function downloadTagPng(input: TagInput): Promise<void> {
  const canvas = await renderTagCanvas(input);
  downloadDataUrl(`Tem_QR_${input.device.qr_code_id}.png`, canvas.toDataURL('image/png'));
}

/** In hàng loạt tem QR ra 1 file PDF A4 (3 cột x 7 hàng = 21 tem/trang, tem 63x34mm), căn giữa trang nên 4 cạnh đều có lề trống khi in. */
export async function printTagsPdf(devices: Device[], base: { config: AppConfig; apiUrl: string; appBase: string }, filename?: string): Promise<void> {
  if (!devices.length) return;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = 210, pageH = 297;
  const labelW = 63, labelH = 34, gapX = 4, gapY = 3;
  const cols = 3, rows = 7;
  // Căn giữa cả ngang lẫn dọc: lề trái/phải 6,5mm, lề trên/dưới 20,5mm (tránh máy in cắt mất chân tem)
  const marginX = (pageW - (cols * labelW + (cols - 1) * gapX)) / 2;
  const marginY = (pageH - (rows * labelH + (rows - 1) * gapY)) / 2;
  for (let i = 0; i < devices.length; i++) {
    const posInPage = i % (cols * rows);
    if (i > 0 && posInPage === 0) doc.addPage();
    const col = posInPage % cols;
    const row = Math.floor(posInPage / cols);
    const x = marginX + col * (labelW + gapX);
    const y = marginY + row * (labelH + gapY);
    const canvas = await renderTagCanvas({ device: devices[i], ...base });
    doc.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', x, y, labelW, labelH);
  }
  doc.save(filename || `Tem_QR_PCCC_${devices.length}.pdf`);
}
