// Gộp toàn bộ backend/*.gs thành 1 file để Owner dán 1 lần vào Apps Script (không cần tạo nhiều file).
// Xuất: backend/PCCC_Backend.gs (để tải/copy tay) và app/src/data/backendBundle.ts (nút "Sao chép mã máy chủ" trong app).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ORDER = ['Checklists', 'Code', 'SheetDb', 'Auth', 'Config', 'Public', 'Devices', 'Inspections', 'Imports', 'Reports', 'Migration'];

const files = readdirSync(resolve(root, 'backend')).filter((f) => f.endsWith('.gs') && f !== 'PCCC_Backend.gs').map((f) => f.replace(/\.gs$/, ''));
const missing = files.filter((f) => !ORDER.includes(f));
const absent = ORDER.filter((n) => !files.includes(n));
if (missing.length || absent.length) {
  console.error('Lệch danh sách file backend. Thiếu trong ORDER:', missing, '| Không tồn tại:', absent);
  process.exit(1);
}

const parts = [];
const seen = new Map();
for (const name of ORDER) {
  const src = readFileSync(resolve(root, 'backend', name + '.gs'), 'utf8').replace(/\r\n/g, '\n');
  for (const m of src.matchAll(/^(?:function\s+([A-Za-z0-9_$]+)|var\s+([A-Za-z0-9_$]+)\s*=)/gm)) {
    const id = m[1] || m[2];
    if (seen.has(id)) { console.error(`Trùng tên khai báo cấp cao nhất: ${id} (${seen.get(id)} và ${name})`); process.exit(1); }
    seen.set(id, name);
  }
  parts.push(`// ======================== ${name}.gs ========================\n` + src.trim());
}

const header = `/**
 * PCCC Backend — BỘ CÀI NHANH 1 FILE (tự sinh từ backend/*.gs — chạy lại: npm run bundle:backend)
 *
 * CÀI ĐẶT (khoảng 2 phút, không cần tạo nhiều file):
 * 1. Mở https://script.google.com → New project → đặt tên tùy ý.
 * 2. Xoá toàn bộ nội dung mặc định trong Code.gs (Ctrl+A → Delete), dán TOÀN BỘ nội dung file này vào, Ctrl+S.
 * 3. Bấm Run (hàm mặc định "myFunction" cũng đã được gán sẵn để chạy setup(); hoặc chọn "setup" ở ô chọn hàm)
 *    → Allow (cấp quyền) → xem kết quả ở tab "Nhật ký thực thi" (hoặc tab "Nhật ký"), ghi lại:
 *    TENANT_ID, SETUP_CODE, PIN_QUẢN_TRỊ_MẶC_ĐỊNH. Lỡ mất log: chạy hàm "showSetupInfo", hoặc mở Google Drive →
 *    thư mục PCCC_System_* → file THONG_TIN_CAI_DAT.txt (setup tự ghi file này).
 * 4. Deploy → New deployment → Web app → Execute as: Me → Who has access: Anyone → Deploy → copy Web app URL.
 * 5. Mở app → Kết nối Công trình → Thiết lập Công trình mới → dán URL → Kiểm tra kết nối.
 *
 * MẸO: Muốn công trình dùng tài khoản Google Drive khác → tạo máy chủ mới theo đúng 4 bước trên bằng
 * tài khoản Google mới, rồi trong app vào Cài đặt → Chuyển nhà lưu trữ (di trú dữ liệu, tem QR cũ vẫn dùng được).
 */
`;

const epilogue = `// ======================== Tương thích nút Run mặc định ========================
// Ô chọn hàm mặc định của Apps Script là "myFunction" (hàm mẫu rỗng). Gán nó về setup()
// để bấm Run là chạy setup() dù chưa kịp đổi ô chọn hàm. Đặt ở cuối file để thắng hàm mẫu cũ nếu còn sót.
function myFunction() {
  return setup();
}
`;

const bundle = header + '\n' + parts.join('\n\n') + '\n\n' + epilogue;
writeFileSync(resolve(root, 'backend/PCCC_Backend.gs'), bundle);
writeFileSync(
  resolve(root, 'app/src/data/backendBundle.ts'),
  '// Tự sinh bởi scripts/bundle-backend.mjs — không sửa tay.\nexport const BACKEND_BUNDLE: string = ' + JSON.stringify(bundle) + ';\n'
);
console.log(`Đã gộp ${ORDER.length} file backend → backend/PCCC_Backend.gs (${(bundle.length / 1024).toFixed(1)} KB) + app/src/data/backendBundle.ts`);
