// Sinh bộ icon app (PWA + Android APK) và ảnh splash từ một bản vẽ SVG duy nhất.
// Render bằng Chrome headless (cần cài Chrome/Chromium; đặt biến môi trường CHROME nếu khác đường dẫn mặc định).
// Chạy: node scripts/generate-icons.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = resolve(root, 'app/public');
const resDir = resolve(root, 'app/android/app/src/main/res');

const CHROME = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].find((p) => p && existsSync(p));
if (!CHROME) {
  console.error('Không tìm thấy Chrome. Đặt biến môi trường CHROME trỏ tới chrome.exe / google-chrome.');
  process.exit(1);
}

const work = mkdtempSync(join(tmpdir(), 'pccc-icons-'));
let seq = 0;

function render(svg, outPath, w, h, { transparent = false, skipIfExists = false } = {}) {
  if (skipIfExists && existsSync(outPath)) return;
  mkdirSync(dirname(outPath), { recursive: true });
  const svgPath = join(work, `i${++seq}.svg`);
  const pngPath = join(work, `i${seq}.png`);
  writeFileSync(svgPath, svg);
  execFileSync(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--force-device-scale-factor=1', `--window-size=${w},${h}`,
    ...(transparent ? ['--default-background-color=00000000'] : []),
    `--screenshot=${pngPath}`,
    pathToFileURL(svgPath).href,
  ], { stdio: 'ignore', timeout: 60000 });
  const png = readFileSync(pngPath);
  const pw = png.readUInt32BE(16), ph = png.readUInt32BE(20);
  if (pw !== w || ph !== h) throw new Error(`Render sai kích thước ${outPath}: ${pw}x${ph} (mong đợi ${w}x${h})`);
  writeFileSync(outPath, png);
  console.log('wrote', outPath.replace(root + '\\', '').replace(root + '/', ''), `${w}x${h}`);
}

/* ---------- Bản vẽ: bình chữa cháy trắng cách điệu, ngọn lửa cắt xuyên, trên nền đỏ gradient ---------- */
const DEFS = `
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#EF4444"/><stop offset="0.45" stop-color="#DC2626"/><stop offset="1" stop-color="#991B1B"/>
  </linearGradient>
  <radialGradient id="glow" cx="0.26" cy="0.18" r="0.7">
    <stop offset="0" stop-color="#ffffff" stop-opacity="0.28"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
  </radialGradient>`;

// Khối bình chữa cháy trong hệ toạ độ 100×100 (tâm khoảng 50; 50.75)
const GLYPH = `
  <mask id="flameHole" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
    <rect x="0" y="0" width="100" height="100" fill="#fff"/>
    <path d="M45 52 C 46.5 58.5 55 62 55 71 a10 10 0 1 1 -20 0 c0 -5.5 2.5 -9.5 6 -13.5 c 0.9 4.6 2.7 7 5 8.2 c -1.7 -5.2 -0.9 -9.8 0 -14.2 z" fill="#000"/>
  </mask>
  <g fill="#fff">
    <g mask="url(#flameHole)"><rect x="28" y="40" width="34" height="52" rx="10"/></g>
    <rect x="38.5" y="28" width="13" height="15" rx="3.5"/>
    <rect x="33" y="18" width="24" height="11" rx="5"/>
    <path d="M48 20 L80 9.5 L82.2 15.6 L50.5 26 Z"/>
    <circle cx="26" cy="23.5" r="6.6" fill="none" stroke="#fff" stroke-width="3.2"/>
    <rect x="26" y="21.9" width="9" height="3.2"/>
    <path d="M57 23 C 74 27 84 43 78 62" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
    <path d="M74.4 64.2 L80.6 62.7 L80.4 76.4 L70.6 73.4 Z"/>
  </g>`;

/** Khối glyph, đặt tâm tại (cx, cy) và phóng to/thu nhỏ theo scale */
const glyph = (scale, cx, cy) => `<g transform="translate(${cx} ${cy}) scale(${scale}) translate(-50 -50.75)">${GLYPH}</g>`;

const svgDoc = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${DEFS}</defs>${body}</svg>`;

// Ô vuông bo góc (dùng cho favicon, icon APK cũ API<26, ảnh splash)
const tile = (size, glyphScale = 1) => svgDoc(size, size,
  `<rect width="${size}" height="${size}" rx="${size * 0.22}" fill="url(#bg)"/>
   <rect width="${size}" height="${size}" rx="${size * 0.22}" fill="url(#glow)"/>
   ${glyph(glyphScale * size / 100, size / 2, size / 2)}`);

// Ô vuông tràn viền (PWA any / maskable / apple-touch-icon)
const fullSquare = (size, glyphScale) => svgDoc(size, size,
  `<rect width="${size}" height="${size}" fill="url(#bg)"/>
   <rect width="${size}" height="${size}" fill="url(#glow)"/>
   ${glyph(glyphScale * size / 100, size / 2, size / 2)}`);

// Icon tròn (APK cũ ic_launcher_round)
const roundIcon = (size) => svgDoc(size, size,
  `<clipPath id="round"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></clipPath>
   <g clip-path="url(#round)">
     <rect width="${size}" height="${size}" fill="url(#bg)"/>
     <rect width="${size}" height="${size}" fill="url(#glow)"/>
     ${glyph(0.82 * size / 100, size / 2, size / 2)}
   </g>`);

// Lớp trước của adaptive icon: nền trong suốt, canvas 108×108, glyph nằm gọn trong vùng an toàn (vòng tròn 66dp)
const adaptiveForeground = (px) => {
  const s = px / 108;
  return svgDoc(px, px, `<g transform="scale(${s})">${glyph(0.63, 54, 54)}</g>`);
};
// Lớp nền của adaptive icon: nền đỏ tràn viền
const adaptiveBackground = (px) => {
  const s = px / 108;
  return svgDoc(px, px,
    `<g transform="scale(${s})">
       <rect width="108" height="108" fill="url(#bg)"/>
       <radialGradient id="glow108" cx="0.3" cy="0.22" r="0.62">
         <stop offset="0" stop-color="#ffffff" stop-opacity="0.28"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
       </radialGradient>
       <rect width="108" height="108" fill="url(#glow108)"/>
     </g>`);
};

// Ảnh splash: nền trắng, icon bo góc ở giữa
const splash = (w, h) => {
  const t = Math.round(Math.min(w, h) * 0.32);
  const x = Math.round((w - t) / 2), y = Math.round((h - t) / 2);
  return svgDoc(w, h,
    `<rect width="${w}" height="${h}" fill="#FFFFFF"/>
     <svg x="${x}" y="${y}" width="${t}" height="${t}" viewBox="0 0 100 100">${tile100()}</svg>`);
};
// Nội dung tile trong hệ 100×100 (dùng nhúng vào splash)
function tile100() {
  return `<rect width="100" height="100" rx="22" fill="url(#bg)"/>
    <rect width="100" height="100" rx="22" fill="url(#glow)"/>
    ${glyph(1, 50, 50)}`;
}

/* ---------- PWA (app/public) ---------- */
writeFileSync(resolve(publicDir, 'icon.svg'), svgDoc(512, 512,
  `<rect width="512" height="512" rx="${512 * 0.22}" fill="url(#bg)"/>
   <rect width="512" height="512" rx="${512 * 0.22}" fill="url(#glow)"/>
   ${glyph(1 * 512 / 100, 256, 256)}`));
console.log('wrote app/public/icon.svg');
render(fullSquare(192, 0.88), resolve(publicDir, 'icon-192.png'), 192, 192);
render(fullSquare(512, 0.88), resolve(publicDir, 'icon-512.png'), 512, 512);
render(fullSquare(512, 0.76), resolve(publicDir, 'icon-maskable-512.png'), 512, 512);
render(fullSquare(180, 0.88), resolve(publicDir, 'apple-touch-icon.png'), 180, 180);

/* ---------- Android (APK) ---------- */
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(densities)) {
  const dir = resolve(resDir, `mipmap-${d}`);
  const legacy = Math.round(48 * k);       // 48dp
  const layer = Math.round(108 * k);       // 108dp
  render(tile(legacy), resolve(dir, 'ic_launcher.png'), legacy, legacy);
  render(roundIcon(legacy), resolve(dir, 'ic_launcher_round.png'), legacy, legacy);
  render(adaptiveForeground(layer), resolve(dir, 'ic_launcher_foreground.png'), layer, layer, { transparent: true });
  render(adaptiveBackground(layer), resolve(dir, 'ic_launcher_background.png'), layer, layer);
}

/* ---------- Splash (giữ nguyên kích thước các file hiện có) ---------- */
const splashFiles = [
  'drawable/splash.png',
  ...['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'].flatMap((d) => [`drawable-land-${d}/splash.png`, `drawable-port-${d}/splash.png`]),
];
for (const rel of splashFiles) {
  const p = resolve(resDir, rel);
  if (!existsSync(p)) { console.warn('bỏ qua (không có file gốc):', rel); continue; }
  const b = readFileSync(p);
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
  render(splash(w, h), p, w, h);
}

rmSync(work, { recursive: true, force: true });
console.log('Xong.');
