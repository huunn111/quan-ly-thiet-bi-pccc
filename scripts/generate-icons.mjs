// Sinh icon PWA (192px, 512px) không cần thư viện ngoài — vẽ bằng pixel + nén zlib.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'app/public');
mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const DARK = hex('#0F172A'), RED = hex('#DC2626'), WHITE = [255, 255, 255];

// Các hình trong hệ toạ độ 512×512: [x, y, w, h, bán kính góc, màu]
function shapes() {
  const s = [];
  s.push([0, 0, 512, 512, 0, DARK]);
  s.push([40, 40, 432, 432, 72, RED]);
  s.push([250, 104, 12, 44, 6, WHITE]);          // cần van
  s.push([196, 140, 120, 56, 16, WHITE]);        // nắp bình
  s.push([196, 196, 120, 200, 24, WHITE]);       // thân bình
  s.push([256, 232, 2, 2, 1, RED]);              // tâm ngọn lửa (gốc tam giác)
  s.push([256, 300, 84, 84, 42, RED]);           // bầu ngọn lửa
  s.push([256, 236, 34, 60, 17, RED]);           // thân ngọn lửa
  return s;
}

function insideRoundRect(px, py, x, y, w, h, r) {
  if (px < x || py < y || px > x + w || py > y + h) return false;
  const cx = Math.min(Math.max(px, x + r), x + w - r);
  const cy = Math.min(Math.max(py, y + r), y + h - r);
  if (px === cx || py === cy) return true;
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
}

function render(size) {
  const SS = 2; // siêu mẫu 2x cho cạnh mượt
  const buf = Buffer.alloc(size * size * 4);
  const S = shapes();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const fx = ((x + (sx + 0.5) / SS) / size) * 512;
        const fy = ((y + (sy + 0.5) / SS) / size) * 512;
        let col = DARK;
        for (const [rx, ry, rw, rh, rr, c] of S) {
          if (rr === 0 ? (fx >= rx && fx <= rx + rw && fy >= ry && fy <= ry + rh) : insideRoundRect(fx, fy, rx, ry, rw, rh, rr)) col = c;
        }
        r += col[0]; g += col[1]; b += col[2];
      }
      const i = (y * size + x) * 4;
      buf[i] = Math.round(r / (SS * SS)); buf[i + 1] = Math.round(g / (SS * SS)); buf[i + 2] = Math.round(b / (SS * SS)); buf[i + 3] = 255;
    }
  }
  return encodePng(size, buf);
}

for (const size of [192, 512]) {
  const p = resolve(outDir, `icon-${size}.png`);
  writeFileSync(p, render(size));
  console.log('wrote', p);
}
