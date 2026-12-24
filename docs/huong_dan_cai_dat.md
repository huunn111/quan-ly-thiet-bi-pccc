# Hướng dẫn cài đặt — Hệ thống Quản lý thiết bị PCCC

Phần mềm gồm 3 phần, tất cả dữ liệu lưu trên **Google Drive** (không cần máy chủ riêng, không dùng Firebase):

| Thành phần | Thư mục | Chạy ở đâu |
|---|---|---|
| Backend (Google Apps Script) | `backend/` | Google Apps Script, gắn với Google Drive của chủ công trình |
| Web PWA (React + Vite) | `app/` → build ra `app-dist/` | GitHub Pages |
| Ứng dụng Android (Capacitor) | `app/android/` | APK tải từ GitHub Actions |

---

## 1. Deploy Backend (Google Apps Script)

### Cách nhanh (khuyến nghị) — 1 file, làm ngay trong app

1. Mở app → **Kết nối Công trình → Thiết lập Công trình mới (Owner)** → mở mục **"Hướng dẫn tạo máy chủ Google"**.
2. Bấm **Sao chép mã máy chủ** (toàn bộ backend đã gộp sẵn trong 1 file — cũng có thể mở `backend/PCCC_Backend.gs` để copy).
3. Bấm **Mở script.google.com** → **New project** → xoá nội dung mặc định của `Code.gs` → dán mã → **Save**.
4. Chọn đúng hàm **`setup`** ở ô chọn hàm cạnh nút **Run** (không chạy `myFunction` mẫu) → **Run** → **Allow** → xem ở tab **Nhật ký thực thi** (hoặc tab **Nhật ký**), ghi lại `TENANT_ID`, `SETUP_CODE`, `PIN_QUẢN_TRỊ_MẶC_ĐỊNH`. Nếu lỡ mất log: chọn hàm **`showSetupInfo`** → **Run** để xem lại.
5. **Deploy → New deployment → Web app** (Execute as: **Me**, Who has access: **Anyone**) → copy URL → dán vào ô URL trong app → **Kiểm tra kết nối (ping)**.

> Mỗi lần sửa backend: chạy `npm run bundle:backend` ở thư mục gốc để sinh lại `backend/PCCC_Backend.gs` và `app/src/data/backendBundle.ts`.

### Cách tách nhiều file (tùy chọn, để bảo trì)

1. Đăng nhập Google bằng tài khoản sở hữu Drive dùng làm nơi lưu dữ liệu công trình.
2. Mở <https://script.google.com> → **New project** → đặt tên (ví dụ `PCCC Backend`).
3. Trong **Project Settings**, bật **Show `appsscript.json` manifest file** (và đặt timezone `Asia/Ho_Chi_Minh`).
4. Tạo đủ các file và dán nội dung tương ứng từ thư mục `backend/`:
   - `appsscript.json` (thay nội dung manifest mặc định)
   - `Code.gs`, `SheetDb.gs`, `Auth.gs`, `Devices.gs`, `Inspections.gs`, `Imports.gs`, `Reports.gs`, `Config.gs`, `Public.gs`, `Checklists.gs`, `Migration.gs`
5. Lưu tất cả (Ctrl+S).
6. Chọn hàm **`setup`** → bấm **Run** → cấp quyền cho script (Drive, Sheets, UrlFetch).
7. Mở **Execution log**. Ghi lại 3 giá trị:
   - `TENANT_ID`
   - `SETUP_CODE` (dùng một lần để kích hoạt Owner trên app)
   - `PIN_QUẢN_TRỊ_MẶC_ĐỊNH` (6 số — đổi ngay sau khi đăng nhập)

   Script tự tạo trên Drive thư mục `PCCC_System_<tenant_id>/` gồm `Anh_Minh_Chung/`, `BaoCao/`, `SaoLuu/` và file Google Sheets **`PCCC_Database`** (8 tab: Config, Users, Devices, Inspections, Replacements, AuditLogs, ImportLogs, Sessions). `setup()` chạy lại nhiều lần không tạo trùng.

8. **Deploy → New deployment → Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Bấm **Deploy**, cấp quyền nếu được hỏi, rồi sao chép **Web app URL** (`https://script.google.com/macros/s/.../exec`).

> Kiểm tra nhanh: dán `<Web app URL>?action=ping` lên trình duyệt phải trả JSON có `"ok":true` và `tenant_id`.
> Mỗi lần sửa code backend: **Deploy → Manage deployments → sửa bản hiện có → Version: New version** để URL không đổi.
> Trigger sao lưu hằng tuần (`weeklyBackup`, thứ Hai 02:00, giữ 8 bản trong `SaoLuu/`) được tạo tự động bởi `setup()`.

---

## 2. Deploy Web PWA (GitHub Pages)

1. Tạo repository GitHub (public), đẩy toàn bộ thư mục dự án lên nhánh `main`:
   ```
   app/  backend/  scripts/  seed_data/  docs/  .github/  app-dist/  dac_ta_he_thong_pccc.md
   ```
   (Không cần đẩy `node_modules/`.)
2. Trên GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Workflow `.github/workflows/deploy-pages.yml` tự chạy mỗi khi push vào `main` (nhánh `master` cũng được): cài phụ thuộc trong `app/`, chạy `npm run build` ra `app-dist/`, deploy lên Pages.
4. Địa chỉ app: `https://<owner>.github.io/<repo>/`. Ứng dụng dùng `HashRouter` nên mở trực tiếp `/#/connect?...`, `/#/card?...` đều chạy, không cần cấu hình rewrite.
5. Nếu chạy cục bộ để thử:
   ```
   cd app
   npm install
   npm run dev
   ```

---

## 3. Kết nối & kích hoạt công trình (lần đầu)

1. Mở app (GitHub Pages hoặc APK) → màn hình **Kết nối Công trình**.
2. Chọn **Kết nối thủ công / Thiết lập công trình mới**: dán Web app URL ở bước 1, bấm **Kiểm tra kết nối (ping)**.
3. Nhập `SETUP_CODE` + tạo tài khoản Owner (họ tên, tên đăng nhập, mật khẩu) → app hiển thị **Admin PIN mới** (đổi từ PIN mặc định) → vào **Onboarding**.
4. Onboarding: nhập thông tin công trình + logo → chọn nguồn dữ liệu:
   - **Seed Sơn La** (504 thiết bị có sẵn mã QR cố định),
   - **Trắng** (tự nhập/thêm vị trí),
   - **Import Excel** (theo mẫu 5 sổ: BCH (OK), HCH, EXIT, CSSC, Trang thiet bi Ca nhan).
5. Bước cuối Onboarding tạo **QR/link kết nối** để chia sẻ cho NVVH khác quét khi mở app.
6. Vào **Quản trị → In tem QR** để in tem (PDF A4 3 cột × 8 hàng, tem 63×34 mm; hoặc PNG lẻ).
7. Tạo tài khoản NVVH tại **Cài đặt → Quản lý nhân sự** (vai trò `OPERATOR` / `CO_ADMIN` / `OWNER_ADMIN`).

---

## 4. Lấy file APK

Workflow `.github/workflows/build-apk.yml` chạy mỗi khi push lên `main`/`master` (hoặc bấm **Run workflow** thủ công):

1. Mở repository → tab **Actions** → chọn **Build APK Android** → chọn lần chạy mới nhất.
2. Ở mục **Artifacts**, tải **`app-quan-ly-thiet-bi-pccc.apk`**.
3. Chép file vào điện thoại Android → cho phép **Cài đặt từ nguồn không xác định** → cài đặt. Ứng dụng tên **Quản lý PCCC** (`com.huunn.pccc`), xin quyền Camera, Đèn Flash, Internet, Lưu trữ, Rung khi dùng.

Build cục bộ (nếu máy có Android SDK + JDK 21):
```
cd app
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```
APK nằm ở `app/android/app/build/outputs/apk/debug/app-debug.apk`. (Bản APK từ workflow là **debug build**, dùng để cài thử/cài nội bộ; phát hành Google Play cần ký release bằng keystore riêng.)

---

## 5. Sinh lại dữ liệu seed (tùy chọn)

Từ thư mục gốc dự án:
```
npm install
npm run seed
```
Đọc 5 sổ Excel trong `seed_data/`, bỏ qua sheet `Bìa`, `trang đầu`, `nhật ký`, xuất `app/src/data/sonla_seed_data.json` và in bảng đối chiếu số lượng thiết bị theo khu vực/nhóm. Sinh lại icon PWA: `node scripts/generate-icons.mjs`.

---

## 6. Lưu ý vận hành

- **Kỳ kiểm tra** tính theo tháng lịch giờ Việt Nam tại thời điểm lưu trên máy; nếu đồng hồ máy lệch server quá ±60 phút, server ghi cảnh báo `CLOCK_SKEW_WARNING` trong Audit Log.
- **Offline-first**: khi mất mạng, dữ liệu kiểm tra/thay mới/ảnh được xếp hàng trên máy (IndexedDB riêng cho từng công trình) và tự gửi lại khi có mạng hoặc mỗi 30 giây. Không đăng xuất khi còn hàng đợi.
- **Sửa định danh gốc** (mã hiệu, vị trí, loại) cần Admin PIN và được ghi Audit Log; thay mới/nạp sạc giữ nguyên mã QR.
- **Xóa toàn bộ danh sách thiết bị (Reset)** (vùng nguy hiểm): chỉ OWNER_ADMIN, xác nhận 2 lớp (cụm từ `XOA TOAN BO THIET BI` + Admin PIN), giữ nguyên tài khoản/cấu hình/nhật ký. Nên bấm **Sao lưu ngay** trước khi dùng.
- Chân trang "Phát triển bởi huunn" có ở Đăng nhập, Cài đặt, Thẻ điện tử và file báo cáo xuất ra.

---

## 7. Chuyển nhà lưu trữ sang tài khoản Google Drive khác

Mỗi công trình gắn với đúng tài khoản Google đã tạo máy chủ Apps Script. Muốn đổi sang tài khoản Google khác (đã đăng nhập app bằng OWNER_ADMIN):

1. **Cài đặt → Chuyển nhà lưu trữ (đổi tài khoản Google Drive)** (hoặc `/#/migrate`).
2. **Bước 1:** Tạo máy chủ mới bằng tài khoản Google mới theo hướng dẫn ngay trong màn hình (dùng lại nút **Sao chép mã máy chủ** — 1 file).
3. **Bước 2:** Nhập URL Web App mới, `SETUP_CODE` của máy chủ mới, tên đăng nhập + mật khẩu **tạm** → **Bắt đầu di trú**.

App tự làm phần còn lại: xuất dữ liệu từ máy chủ cũ → nhập sang máy chủ mới theo lô (thiết bị → lượt kiểm tra + tải lại ảnh minh chứng → thay mới/nạp sạc) → chuyển tài khoản (giữ nguyên mật khẩu cũ), cấu hình, Admin PIN, `tenant_id` → bật **chuyển tiếp** từ máy chủ cũ sang máy chủ mới → chuyển thiết bị sang công trình mới → đăng nhập lại bằng tài khoản cũ.

- **Tem QR đã in và link kết nối cũ vẫn hoạt động**: máy chủ cũ chỉ còn vai trò chuyển tiếp mọi yêu cầu sang máy chủ mới (đừng xoá project Apps Script cũ). Có thể tắt chuyển tiếp bằng action `setForward` với `forward_api_url: ""` nếu cần.
- Nếu bị gián đoạn giữa chừng: mở lại màn hình, thông tin máy chủ mới + tài khoản tạm được nhớ sẵn, bấm **Tiếp tục di trú** — dữ liệu đã nhập sẽ được bỏ qua, không trùng.
- Dữ liệu cũ trên Drive cũ vẫn còn nguyên; kiểm tra xong có thể tự xoá thư mục `PCCC_System_*` cũ trên Drive.
- Giới hạn: ảnh minh chứng tải lại qua link xem công khai — ảnh nào lỗi sẽ giữ link Drive cũ và được báo trong phần tổng kết.
