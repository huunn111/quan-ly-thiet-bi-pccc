# ĐẶC TẢ KỸ THUẬT HỆ THỐNG QUẢN LÝ & KIỂM TRA THIẾT BỊ PCCC (SRS)

**Phiên bản:** v5.0 — Kiến trúc **Google Drive First** (thay thế v4.0 dùng Firebase)\
**Mục tiêu tài liệu:** Mô tả đầy đủ, nhất quán và không còn điểm mơ hồ về kiến trúc, dữ liệu trên Google Drive, API Apps Script, phân quyền, luồng nghiệp vụ, giao diện và quy tắc xuất báo cáo để AI Coding Agent (Claude Code) trực tiếp khởi tạo và phát triển ứng dụng hoàn chỉnh.

---

## 0. TÓM TẮT QUYẾT ĐỊNH ĐÃ CHỐT

| Hạng mục | Quyết định |
|---|---|
| **Lưu trữ** | **Toàn bộ dữ liệu trên Google Drive của Owner Admin** (1 thư mục `PCCC_System_[tenant_id]/`): 1 Google Sheet chứa bảng dữ liệu + thư mục ảnh minh chứng + thư mục báo cáo + thư mục sao lưu. **Không dùng Firebase, không dùng máy chủ riêng.** |
| **Backend** | **Google Apps Script Web App** (miễn phí, chạy dưới tài khoản Google của Owner Admin, không cần Cloud Functions). |
| **Ứng dụng** | **React + TypeScript + TailwindCSS + Vite (PWA)** + đóng gói **Capacitor (Android APK)**. |
| **Đăng nhập** | **Tên đăng nhập + mật khẩu do Admin cấp** cho tất cả vai trò (Owner khởi tạo bằng Mã kích hoạt in ra khi chạy script; Co-Admin & NVVH do Owner tạo trong app). NVVH không cần Gmail. |
| **Định dạng dữ liệu** | **Google Sheets** (cấu trúc cột cố định, xem §3), xuất ra **Excel (.xlsx)** 1 file sổ theo dõi (bộ lọc, phân tách theo vị trí trực) khi cần. |
| **Mức bảo mật** | **Tiêu chuẩn**: phân quyền kiểm tra phía server (Apps Script), mật khẩu băm + muối, nhật ký thao tác. Chấp nhận rủi ro: người sở hữu Google Sheet (Owner) có thể sửa trực tiếp trong Sheet — đây là app theo dõi, không chứa dữ liệu nhạy cảm. |
| **Giữ nguyên từ v4.0** | 5 nhóm thiết bị, checklist, quy tắc kỳ kiểm tra (nay cấu hình được), thẻ theo dõi điện tử công khai, định dạng xuất sổ, phụ lục pháp lý. |

---

## 1. KIẾN TRÚC TỔNG QUAN

### 1.1. Sơ đồ

```
┌──────────────────────────────┐        HTTPS (JSON)        ┌───────────────────────────────┐
│  APP (PWA / APK Android)     │ ─────────────────────────▶ │  Google Apps Script Web App   │
│  React + TS + Tailwind +     │ ◀───────────────────────── │  (chạy dưới tài khoản Owner)  │
│  IndexedDB (hàng đợi offline)│                            │  - Xác thực + phân quyền      │
└──────────────────────────────┘                            │  - Đọc/ghi dữ liệu            │
                                                            └───────────────┬───────────────┘
                                                                            │ SpreadsheetApp / DriveApp
                                                            ┌───────────────▼───────────────┐
                                                            │  Google Drive của Owner Admin │
                                                            │  /PCCC_System_[tenant_id]/    │
                                                            │    ├─ PCCC_Database (Sheet)   │
                                                            │    ├─ Anh_Minh_Chung/         │
                                                            │    ├─ BaoCao/                 │
                                                            │    └─ SaoLuu/                 │
                                                            └───────────────────────────────┘
```

### 1.2. Nguyên tắc vận hành (đơn giản cho người dùng cuối)

* **1 công trình = 1 thư mục Drive + 1 bản triển khai Apps Script** của Owner Admin công trình đó. Các công trình độc lập hoàn toàn (BYOD — Bring Your Own Drive).
* Owner Admin chỉ cần làm **1 lần**: mở Google Apps Script → dán mã nguồn `backend/` (do AI Coding Agent tạo) → chạy hàm `setup()` → Deploy dạng **Web App** → nhận **URL kết nối công trình** và **Mã kích hoạt** (in trong Execution log). Hướng dẫn từng bước ở §9.
* App **không lưu Firebase config, không có API key bí mật**. Kết nối công trình bằng **QR Kết nối Công trình** hoặc dán URL kết nối (§6.1).
* Mọi thao tác ghi đều đi qua Apps Script (không ghi trực tiếp vào Sheet từ app) → phân quyền, nhật ký, tính tuần tự và tính toàn vẹn bản ghi được đảm bảo **ở server**.
* **Ảnh minh chứng** do NVVH/Co-Admin chụp được nén `< 300KB`, gửi lên Apps Script và lưu vào `Anh_Minh_Chung/YYYY-MM/`. **Báo cáo** xuất ra lưu vào `BaoCao/YYYY-MM/`. **Sao lưu** tự động vào `SaoLuu/`.
* Thẻ theo dõi điện tử công khai vẫn hoạt động **không cần đăng nhập** (đoàn kiểm tra quét bằng Zalo/Camera thường). Apps Script trả về **chỉ các trường được phép công khai** (§4.4).

### 1.3. Các thành phần mã nguồn cần tạo

```
/app                          -> Ứng dụng React + TS + Tailwind + Vite (PWA), mã nguồn Capacitor Android
/app-dist                     -> bản build PWA đưa lên GitHub Pages (domain cố định https://<owner>.github.io/<repo>/)
/backend                      -> mã nguồn Google Apps Script (Code.gs + các file .gs + appsscript.json)
/seed_data                    -> 5 sổ Excel gốc + file Tờ trình mẫu (đã có)
/scripts/generate-seed.mjs    -> script đọc /seed_data tạo src/data/sonla_seed_data.json
/docs/huong_dan_cai_dat.md    -> hướng dẫn cài đặt cho Owner Admin (bản in ngắn gọn §9)
```

> **Nơi đặt app (đã chốt):** PWA deploy trên **GitHub Pages** (miễn phí, địa chỉ cố định, không đổi). `app-domain` trong §1.2, §6.1 và QR thẻ là `https://<owner>.github.io/<repo>`; cần cố định tên repo/tài khoản vì tem QR đã dán phụ thuộc địa chỉ này.

### 1.4. Cấu trúc thư mục trên Google Drive (do Apps Script tự tạo)

```
/PCCC_System_[tenant_id]/
  ├─ PCCC_Database              (Google Sheet — các tab dữ liệu, xem §3)
  ├─ Anh_Minh_Chung/
  │     └─ YYYY-MM/[qr_code_id]_[record_id]_[n].jpg
  ├─ BaoCao/
  │     └─ YYYY-MM/[ten_bao_cao].xlsx
  └─ SaoLuu/
        └─ PCCC_Database_backup_YYYYMMDD.xlsx   (sao lưu hằng tuần, giữ 8 bản gần nhất — tự động qua trigger)
```

---

## 2. VAI TRÒ & MA TRẬN PHÂN QUYỀN

### 2.1. Bốn vai trò

| Vai trò | Cách có được tài khoản | Phạm vi |
|---|---|---|
| `PUBLIC_CARD` | Không cần tài khoản | Chỉ xem Thẻ theo dõi điện tử công khai qua QR. |
| `OPERATOR` (NVVH) | Owner tạo trong app (tên đăng nhập + mật khẩu) | Xem dashboard/thiết bị, quét QR kiểm tra định kỳ ở **mọi vị trí trực**, tự đổi mật khẩu. |
| `CO_ADMIN` | Owner tạo trong app | Như NVVH + thêm/sửa/thu hồi thiết bị, thay mới/nạp sạc, nhập Excel, xuất báo cáo, xem nhật ký. |
| `OWNER_ADMIN` | Người chạy `setup()` và kích hoạt bằng Mã kích hoạt đầu tiên | Toàn quyền, gồm quản lý tài khoản, đổi PIN quản trị, đặt lại mật khẩu, đính chính bản ghi, xóa toàn bộ thiết bị. |

### 2.2. Ma trận phân quyền

| Chức năng / Thao tác | PUBLIC_CARD | OPERATOR | CO_ADMIN | OWNER_ADMIN |
|---|:---:|:---:|:---:|:---:|
| Xem Thẻ theo dõi điện tử (read-only) | ✅ | ✅ | ✅ | ✅ |
| Xem Dashboard tổng hợp & tiến độ kiểm tra | ❌ | ✅ | ✅ | ✅ |
| Quét QR kiểm tra định kỳ hàng tháng (mọi vị trí trực) | ❌ | ✅ | ✅ | ✅ |
| Tự đổi mật khẩu của mình | ❌ | ✅ | ✅ | ✅ |
| Thay mới / Cập nhật nạp sạc thiết bị (giữ nguyên QR) | ❌ | ❌ | ✅ | ✅ |
| Thêm mới thiết bị / Import Excel cập nhật | ❌ | ❌ | ✅ | ✅ |
| Sửa thông tin định danh gốc (cần nhập Admin PIN) | ❌ | ❌ | ✅ | ✅ |
| Thu hồi / Xóa mềm thiết bị (`DECOMMISSIONED`) / Khôi phục | ❌ | ❌ | ✅ | ✅ |
| Xuất báo cáo Excel / Đề xuất cấp vật tư | ❌ | ❌ | ✅ | ✅ |
| Xem Nhật ký hệ thống (`AuditLogs`) | ❌ | ❌ | ✅ | ✅ |
| Đính chính (vô hiệu) bản ghi kiểm tra (`voided`) | ❌ | ❌ | ❌ | ✅ |
| Tạo / khóa / đặt lại mật khẩu tài khoản (Co-Admin, NVVH) | ❌ | ❌ | ❌ | ✅ |
| Đổi Admin PIN | ❌ | ❌ | ❌ | ✅ |
| Sửa cấu hình công trình (tên, logo, vị trí trực, ngưỡng cảnh báo) | ❌ | ❌ | ❌ | ✅ |
| Xóa Toàn Bộ Danh Sách Thiết Bị (Factory Reset) | ❌ | ❌ | ❌ | ✅ (2 lớp xác nhận) |

**Ghi chú:** Dữ liệu đây là dữ liệu theo dõi, không nhạy cảm. Owner Admin sở hữu Google Drive nên về nguyên tắc vẫn mở Sheet sửa trực tiếp được; vì vậy đặc tả chỉ yêu cầu mọi thao tác qua app đều có `AuditLogs`, không cố bảo vệ chống chính Owner sửa Sheet ngoài app.

---

## 3. DỮ LIỆU TRÊN GOOGLE SHEET (PCCC_Database)

Một Spreadsheet gồm các tab sau. Dòng 1 là tiêu đề cột **đúng như bảng**; không đổi tên cột. Các trường JSON được lưu dạng chuỗi JSON trong 1 ô.

### 3.1. Tab `Config` (khóa – giá trị)

| key | Kiểu | Mô tả / Mặc định |
|---|---|---|
| `tenant_id` | string | Mã công trình, tạo khi `setup()` (VD `SLHPP-2026` hoặc tự sinh `T-` + 6 ký tự). |
| `organization_name` | string | Tên đơn vị/công trình (hiển thị trên app, thẻ, báo cáo). |
| `department_name` | string | Phân xưởng/phòng ban. |
| `logo_base64` | string | Logo (data URL, tùy chọn, ≤ 200KB). |
| `admin_pin_hash`, `admin_pin_salt` | string | Băm SHA-256 của Mã PIN Quản trị. PIN ban đầu do `setup()` sinh ngẫu nhiên 6 số và in trong log; Owner đổi ngay trong app. |
| `expiry_warning_days` | number | Ngưỡng cảnh báo sắp hết hạn (mặc định **90** ngày). |
| `recharge_cycle_months` | JSON string | Chu kỳ nạp sạc mặc định theo loại (xem §5.7): `{"bột":12,"CO2":60}` — cấu hình được. |
| `require_paper_card_sign` | boolean | Nhắc ký thẻ giấy song song (`TRUE`/`FALSE`). |
| `duty_positions` | JSON string | Danh mục vị trí trực động: `[{code,name,sub_zones:[{code,name}]}]`. Mẫu Sơn La: `DKTT` (sub `DKTT`), `GM` (sub `GM1,GM2,GM3`), `TPP` (sub `TPP`). |
| `schema_version` | string | `"5.0"`. |
| `drive_folder_id`, `spreadsheet_id` | string | ID thư mục và Spreadsheet (để script tra cứu). |
| `last_backup_at` | string | ISO timestamp lần sao lưu gần nhất. |
| `created_at`, `updated_at` | string | ISO timestamp. |

### 3.2. Tab `Users`

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | string | UUID |
| `tenant_id` | string | |
| `username` | string | Viết thường, không dấu, không khoảng trắng (VD `nvvh_01`), **duy nhất** trong công trình. |
| `full_name` | string | Họ tên hiển thị trên thẻ/báo cáo. |
| `role` | string | `OWNER_ADMIN` \| `CO_ADMIN` \| `OPERATOR` |
| `password_hash`, `password_salt` | string | `SHA-256(salt + ":" + password)` dạng hex; salt 16 byte ngẫu nhiên (đủ cho app theo dõi, không dữ liệu nhạy cảm). |
| `is_active` | boolean | `FALSE` = bị khóa, không đăng nhập được. |
| `last_login_at` | string | ISO timestamp. |
| `created_by`, `created_at`, `updated_at` | string | |

### 3.3. Tab `Devices` (thiết bị — 1 dòng = 1 thiết bị/tủ/lô)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | string | UUID, không đổi. |
| `tenant_id` | string | |
| `qr_code_id` | string | **Bất biến, gắn theo vị trí đặt tem (không gắn theo chiếc thiết bị)** — xem §5.6. Sinh một lần cho vị trí mới: `[sub_zone]-[viết tắt nhóm]-[3 số thứ tự]` (VD `DKTT-BCH-001`, `GM1-HCH-003`, `TPP-CSSC-002`, `GM1-TTB-001`). Thay thiết bị tại vị trí đó **dùng lại mã này**, không in lại tem. |
| `stt_excel` | number | STT dòng trong file Excel gốc (để đối chiếu). |
| `duty_position` | string | `DKTT` \| `GM` \| `TPP` (hoặc mã vị trí trực Admin tự thêm). |
| `sub_zone` | string | `DKTT` \| `GM1` \| `GM2` \| `GM3` \| `TPP` (hoặc mã khu vực con Admin tự thêm). |
| `category` | string | `BINH_CHUA_CHAY` \| `HOP_CUU_HOA` \| `DEN_EXIT` \| `CHIEU_SANG_SU_CO` \| `TRANG_THIET_BI_CA_NHAN`. |
| `elevation_section` | string | Dòng phân nhóm cao trình trong Excel gốc (VD `"I. Cao trình từ 122,90 đến 126,05m - Khu vực Nhà máy"`). |
| `room_corridor` | string | Cột "VT đặt (phòng, hành lang)". |
| `location_detail` | string | Cột "Vị trí đặt" / "Vị trí đặt tủ". |
| `device_code` | string | Mã hiệu trong sổ (VD `VH.BB.124.126`, `FB129.38`, `EXIT.124.073`, `20SLA00GH110`, `VH.BD.118.001`). |
| `device_name` | string | Loại bình / loại tủ / loại đèn / tên trang thiết bị cá nhân. |
| `specifications` | string | Quy cách/ký hiệu kỹ thuật thêm (tùy chọn). |
| `origin_country` | string | Cột "Nước SX". |
| `commissioned_date` | string | `YYYY-MM-DD` (cột "Ngày đưa vào sử dụng"). |
| `inspection_stamp_no` | string | Số tem kiểm định PCCC (chưa có trong Excel gốc — để trống, nhập bổ sung). |
| `cabinet_components` | JSON string | Chỉ `HOP_CUU_HOA`: `[{"name":"Van tay trên","quantity":1,"note":""}, ...]`. |
| `total_bulbs` | number | Chỉ `CHIEU_SANG_SU_CO`: tổng số bóng của tủ. |
| `coordination_note` | string | Ghi chú phối hợp (VD "TPP kiểm tra", "ATS do TGM2 kiểm tra"). |
| `quantity` | number | Số lượng (mặc định 1; lô `VH.CC.118.001÷010` → 10). |
| `last_recharge_date` | string | `YYYY-MM-DD` (nullable). |
| `expiry_date` | string | `YYYY-MM-DD` (nullable) — hạn sử dụng/nạp sạc/hạn pin. |
| `decommissioned_reason`, `decommissioned_at` | string | Khi thu hồi/xóa mềm. |
| `last_inspected_at` | string | ISO timestamp (cache từ bản ghi kiểm tra chính thức gần nhất). |
| `last_inspected_by` | string | Tên NVVH. |
| `last_inspection_month` | string | `YYYY-MM`. |
| `last_inspection_result` | string | `PASS` \| `FAIL` \| `UNCHECKED`. |
| `last_note` | string | VD "Vàng - Đạt", "Hỏng 02 bóng tại hành lang...". |
| `created_at`, `updated_at` | string | ISO timestamp. |

> **Không lưu cột trạng thái** — trạng thái được server tính lại mỗi lần đọc theo §5.2 (tránh dữ liệu lệch theo thời gian).

### 3.4. Tab `Inspections` (bản ghi kiểm tra — mỗi lần quét lưu 1 dòng; nội dung không sửa)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | string | UUID do **app sinh trước** khi gửi (gửi lại không tạo trùng). |
| `tenant_id`, `device_id`, `qr_code_id`, `duty_position`, `sub_zone`, `category` | string | Snapshot tại thời điểm kiểm tra. |
| `inspection_month` | string | Kỳ báo cáo `YYYY-MM` (§5.1). |
| `captured_at_device` | string | ISO — giờ trên thiết bị NVVH khi bấm xác nhận. |
| `synced_at_server` | string | ISO — giờ server (Apps Script) khi nhận bản ghi; server tự điền. |
| `inspector_id`, `inspector_name` | string | Lấy từ tài khoản đăng nhập trên server. |
| `result` | string | `PASS` \| `FAIL` |
| `checklist_details` | JSON string | `[{"item_code":"BCH-01","item_label":"Vị trí & niêm phong","status":"PASS"}, ...]` |
| `measured_weight_kg` | number | Cân nặng thực tế bình CO2 (tùy chọn). |
| `yellow_gauge_note` | boolean | `TRUE` nếu bình bột kim áp suất ở vạch vàng (vẫn Đạt, ghi chú "Vàng - Đạt"). |
| `cssc_total_bulbs`, `cssc_passed_bulbs`, `cssc_failed_bulbs` | number | Chỉ `CHIEU_SANG_SU_CO`. |
| `note` | string | Ghi chú / mô tả lỗi. |
| `evidence_images` | JSON string | `[{"id":"img1","drive_file_id":"...","url":"https://drive.google.com/uc?id=...","uploaded":true}]`. Bắt buộc ≥1 ảnh khi `FAIL`. |
| `paper_card_signed` | boolean | Chỉ dùng khi `require_paper_card_sign = TRUE`. |
| `voided` | boolean | `TRUE` nếu Owner đính chính (vô hiệu). |
| `void_reason`, `voided_by`, `voided_at` | string | |

### 3.5. Tab `Replacements` (lịch sử thay mới / nạp sạc)

Cột: `id`, `tenant_id`, `device_id`, `qr_code_id`, `replaced_at`, `confirmed_by_id`, `confirmed_by_name`, `action_type` (`NEW_REPLACEMENT` \| `RECHARGE_MAINTENANCE`), `old_specs_snapshot` (JSON), `new_specs_snapshot` (JSON), `reason`, `evidence_images` (JSON, tùy chọn), `synced_at_server`.

### 3.6. Tab `AuditLogs`

Cột: `id`, `tenant_id`, `created_at`, `entity_type` (`DEVICE` \| `USER` \| `CONFIG` \| `INSPECTION` \| `IMPORT_EXPORT` \| `AUTH` \| `FACTORY_RESET`), `entity_id`, `action` (VD `EDIT_MASTER_INFO`, `DECOMMISSION`, `RESET_PASSWORD`, `VOID_INSPECTION`, `UPDATE_CONFIG`, `FACTORY_RESET`, `LOGIN_FAILED`), `actor_id`, `actor_name`, `actor_role`, `reason`, `changes_summary` (JSON chuỗi `{field: {old, new}}`).

### 3.7. Tab `ImportLogs`

Cột: `id`, `created_at`, `actor_id`, `actor_name`, `file_name`, `total_rows`, `created_count`, `updated_count`, `skipped_count`, `error_count`, `error_summary` (JSON, tối đa 100 lỗi đầu), `status` (`SUCCESS` \| `PARTIAL` \| `FAILED`).

### 3.8. Tab `Sessions`

Cột: `token` (chuỗi ngẫu nhiên ≥ 32 ký tự), `user_id`, `role`, `created_at`, `expires_at` (mặc định 30 ngày; cấu hình được), `device_info`. Server xóa dòng hết hạn khi gặp.

### 3.9. Ghi chú dữ liệu mẫu Sơn La

* Seed chỉ nạp **danh mục thiết bị** (5 nhóm) từ 5 sổ Excel trong `/seed_data/` — **không** nạp lịch sử kiểm tra (các cột T1–T12 trong file gốc để trống).
* Bỏ qua file khóa `~$05. TPP- PCCC.xlsx`, sheet `Bìa`, `trang đầu`, `nhật ký`.
* `HOP_CUU_HOA`: gom các dòng ô gộp thuộc cùng 1 tủ thành 1 thiết bị + mảng `cabinet_components` (từ cột "Thiết bị trong tủ").
* `CHIEU_SANG_SU_CO`: đọc khối 4 dòng/tủ (mã tủ + Tổng số bóng/Số bóng đạt/Số bóng không đạt) → 1 thiết bị với `total_bulbs`; `GM3` không có sheet `CSSC` → không tạo tủ nào cho GM3. Ghi chú trách nhiệm chéo lưu vào `coordination_note`.
* `TRANG_THIET_BI_CA_NHAN`: chỉ ở `TGM1`, thuộc `sub_zone = GM1`, `duty_position = GM`; dòng gom lô (`VH.CC.118.001÷010`) đặt `quantity` (10 chăn, 23 bộ đồng phục), mỗi dòng là 1 thiết bị đại diện cho lô.
* Tổng số thiết bị seed (để đối chiếu khi kiểm thử): DKTT 30 BCH / 1 HCH / 21 EXIT / 2 CSSC; TGM1 32 BCH / 11 HCH / 12 EXIT / 1 CSSC (+ 13 trang thiết bị cá nhân); TGM2 18 BCH / 11 HCH / 6 EXIT / 3 CSSC; TGM3 18 BCH / 9 HCH / 7 EXIT / 0 CSSC; TPP 206 BCH / 14 HCH / 81 EXIT / 8 CSSC. **Tổng: 504 thiết bị.**
  * *Hiệu chỉnh so với bản nháp:* dòng đánh số cột `(1)(2)(3)…` nằm ngay dưới tiêu đề của sheet `BCH (OK)` (cột A, B, C đều là số 1, 2, 3) **không phải thiết bị** — script `scripts/generate-seed.mjs` tự động bỏ qua dòng này (nếu không sẽ bị thừa 1 "thiết bị" cho mỗi sổ BCH).

---

## 4. BACKEND — GOOGLE APPS SCRIPT WEB APP

### 4.1. Tệp và lập trình

* `backend/Code.gs` — `doGet`/`doPost` định tuyến, `setup()`, `onOpen()` (menu tiện ích), helpers.
* `backend/SheetDb.gs` — đọc/ghi theo tab, chuyển dòng ↔ object, `LockService` khi ghi.
* `backend/Auth.gs` — băm mật khẩu, đăng nhập/đăng xuất, kiểm tra token & vai trò.
* `backend/Devices.gs` — CRUD thiết bị, thu hồi/khôi phục, thay mới/nạp sạc.
* `backend/Inspections.gs` — lưu bản ghi kiểm tra (idempotent), đính chính.
* `backend/Imports.gs` — import dữ liệu, ghi `ImportLogs`.
* `backend/Reports.gs` — xuất Excel (.xlsx) theo mẫu 5 sổ + báo cáo tổng hợp + bảng đề xuất; lưu `BaoCao/`.
* `backend/Config.gs` — cấu hình công trình, tài khoản, PIN.
* `backend/Public.gs` — dữ liệu thẻ công khai (`getPublicCard`).
* `backend/appsscript.json` — timezone `Asia/Ho_Chi_Minh`, web app setting.
* Ngôn ngữ: Apps Script (V8). **Không cần** thư viện ngoài, không cần OAuth client.

**Quy ước API:**
* Web App triển khai: **Execute as: Me (Owner Admin)**, **Who has access: Anyone**.
* App gọi `POST {api_url}` với body JSON: `{"action": "...", "token": "...", "payload": {...}}` gửi dạng `Content-Type: text/plain` (tránh preflight CORS — Apps Script không hỗ trợ CORS preflight tùy ý), hoặc `doGet` `?action=...&data=<URL-encoded JSON>` cho lệnh đọc nhỏ. Trả về JSON: `{"ok": true, "data": ...}` hoặc `{"ok": false, "error": {"code": "...", "message": "..."}}`.
* Mọi thao tác ghi dùng `LockService.getScriptLock().waitLock(30000)`; đọc thì không cần lock.

### 4.2. Danh sách action

| Action | Quyền | Payload chính | Trả về |
|---|---|---|---|
| `ping` | công khai | — | `{app_version, tenant_id, schema_version}` |
| `getPublicCard` | công khai | `{qr_code_id}` | Các trường được phép công khai (§4.4). |
| `activateOwner` | công khai + SetupCode | `{setup_code, username, password, full_name}` | Tạo tài khoản `OWNER_ADMIN` (chỉ 1 lần), đổi PIN mặc định (trả PIN mới 1 lần). |
| `login` | công khai | `{username, password}` | `{token, user:{id, username, full_name, role}, expires_at}`. Sai mật khẩu ≥5 lần liên tiếp cùng username → khóa tạm 5 phút (CacheService). |
| `logout` | đã đăng nhập | — | Xóa session. |
| `getMe` | đã đăng nhập | — | Thông tin tài khoản + `config` (tên đơn vị, logo, vị trí trực, `expiry_warning_days`, `require_paper_card_sign`). |
| `changeOwnPassword` | đã đăng nhập | `{old_password, new_password}` | Đổi mật khẩu của chính mình. |
| `getDashboard` | OPERATOR+ | `{period}` | Số liệu §5.3. |
| `listDevices` | OPERATOR+ | `{filters: {duty_position?, sub_zone?, category?, status?, period?}}` | Danh sách thiết bị kèm `computed_status`, `inspected_in_period`. |
| `getDevice` | OPERATOR+ | `{qr_code_id}` hoặc `{device_id}` | Thiết bị + 12 bản ghi kiểm tra gần nhất. |
| `getInspectionHistory` | OPERATOR+ | `{device_id, limit?}` | Toàn bộ bản ghi (kèm cờ `voided`). |
| `submitInspection` | OPERATOR+ | Bản ghi kiểm tra (trừ `inspector_*`, `synced_at_server`) | `{id, duplicate?: true}`. Nếu `id` đã tồn tại → `duplicate: true` (idempotent). Cập nhật `last_*` trên `Devices`. |
| `uploadEvidenceImage` | OPERATOR+ | `{record_id, filename, base64_jpeg}` | `{drive_file_id, url}`; lưu `Anh_Minh_Chung/YYYY-MM/`. |
| `replaceDevice` | CO_ADMIN+ | `{device_id, action_type, new_fields, reason, confirmed_by_name, evidence_images?}` | Tạo `Replacements`, cập nhật `Devices`, ghi `AuditLogs`. |
| `upsertDevice` | CO_ADMIN+ | `{device (mới hoặc có id), admin_pin?}` | Thêm/sửa thiết bị; nếu sửa thông tin định danh gốc (mã hiệu, vị trí, loại) → **bắt buộc `admin_pin`** + ghi `AuditLogs`. |
| `decommissionDevice` / `restoreDevice` | CO_ADMIN+ | `{device_id, reason}` | Đặt/xóa `decommissioned_at`; ghi `AuditLogs`. |
| `importDevices` | CO_ADMIN+ | `{rows: [...], mode: "UPSERT_BY_CODE", file_name}` | Import theo lô; ghi `ImportLogs`; trả kết quả từng dòng. |
| `exportReport` | CO_ADMIN+ | `{report_type, period, scope}` | Sinh `.xlsx` trong `BaoCao/YYYY-MM/`, trả `{file_id, url, name}`. |
| `listAuditLogs` | CO_ADMIN+ | `{from?, to?, limit?}` | Danh sách log. |
| `voidInspection` | OWNER | `{record_id, reason}` | Đặt `voided=TRUE` (chỉ trường này), ghi `AuditLogs`. |
| `listUsers` | OWNER | — | Danh sách tài khoản (không trả hash/salt). |
| `upsertUser` | OWNER | `{id?, username, full_name, role, is_active, password?}` | Tạo/sửa tài khoản; mật khẩu chỉ ghi khi có (tạo mới hoặc đặt lại). Không thể khóa/đổi vai trò tài khoản OWNER duy nhất. |
| `resetUserPassword` | OWNER | `{user_id, new_password}` | Đặt lại mật khẩu; ghi `AuditLogs`. |
| `updateConfig` | OWNER | `{patch: {...}, admin_pin?}` | Sửa cấu hình; đổi `admin_pin` cần PIN cũ. |
| `factoryResetDevices` | OWNER | `{admin_pin, confirm_phrase}` | Xóa dữ liệu 3 bảng (§6.5). |
| `backupNow` | OWNER | — | Tạo bản sao lưu `.xlsx` vào `SaoLuu/`. |

### 4.3. Quy tắc server bắt buộc

1. Mọi action (trừ nhóm công khai `ping`, `getPublicCard`, `activateOwner`, `login`) phải kiểm `token` trong `Sessions` còn hạn, lấy `role` từ `Users` (không tin `role` gửi từ app), kiểm quyền theo §2.2.
2. `submitInspection`: tự điền `inspector_id`, `inspector_name` từ token; tự điền `synced_at_server`; kiểm `result` khớp checklist (có bất kỳ item `FAIL` hoặc `cssc_failed_bulbs > 0` → phải `FAIL`; ngược lại `PASS`); nếu `FAIL` phải có ≥1 ảnh trong `evidence_images`; server **tự đặt** `inspection_month` = tháng lịch (giờ VN) của `captured_at_device` — không tin giá trị app gửi, không có quy tắc cắt ngày.
3. `upsertDevice` (khi sửa định danh gốc), `updateConfig` (khi đổi PIN), `factoryResetDevices`, `resetUserPassword`: kiểm `admin_pin` bằng băm và so `admin_pin_hash`.
4. Ghi `AuditLogs` cho: tài khoản, cấu hình, thiết bị (tạo/sửa/xóa mềm/khôi phục), thay mới/nạp sạc, import, export, đính chính, factory reset, đổi mật khẩu, đăng nhập thất bại.
5. `id` (UUID) do app sinh cho mọi bản ghi mới (`Devices`, `Inspections`, `Replacements`); server kiểm trùng trước khi ghi → gửi lại an toàn.
6. Không trả `password_hash`, `password_salt`, `admin_pin_hash`, `admin_pin_salt` trong bất kỳ API nào.
7. Lỗi có mã ổn định: `UNAUTHENTICATED`, `FORBIDDEN`, `VALIDATION`, `NOT_FOUND`, `DUPLICATE`, `LOCKED`, `RATE_LIMITED`, `SERVER_ERROR`.

### 4.4. Dữ liệu được phép công khai của Thẻ theo dõi điện tử (`getPublicCard`)

Chỉ trả về: `organization_name`, `department_name`, `logo_base64`, `qr_code_id`, `device_code`, `device_name`, `category` (tên tiếng Việt), `duty_position` (tên), `sub_zone` (tên), `location_detail`, `room_corridor`, `elevation_section`, `specifications`, `origin_country`, `commissioned_date`, `inspection_stamp_no`, `last_recharge_date`, `expiry_date`, `computed_status`, `last_inspected_at`, `last_inspected_by`, `last_inspection_result`, và **12 bản ghi gần nhất không bị voided** gồm `{inspection_month, captured_at_device, result, inspector_name, note}`.

**Không trả về:** ảnh minh chứng, `void_reason`, `decommissioned_reason`, thông tin tài khoản, `AuditLogs`, danh sách thiết bị khác.

### 4.5. Mã `setup()` và cài đặt lần đầu

Khi Owner chạy `setup()` trong trình soạn Apps Script:
1. Tạo thư mục `/PCCC_System_[tenant_id]/` và các thư mục con (§1.4).
2. Tạo Spreadsheet `PCCC_Database` với đủ 8 tab + tiêu đề cột (§3).
3. Ghi `Config` mặc định: `tenant_id` sinh ngẫu nhiên (hoặc tham số truyền vào), `admin_pin` ngẫu nhiên 6 số (lưu hash), `setup_code` ngẫu nhiên 8 ký tự.
4. **In ra Execution log**: `TENANT_ID`, `SETUP_CODE` (dùng 1 lần để kích hoạt Owner trong app), `PIN_QUẢN_TRỊ_MẶC_ĐỊNH`.
5. Tạo trigger hằng tuần gọi `weeklyBackup()` (nếu quyền cho phép).

`setup()` chạy lại an toàn (idempotent): nếu đã có DB thì chỉ in lại `tenant_id`, không ghi đè dữ liệu.

---

## 5. QUY TẮC NGHIỆP VỤ

### 5.1. Kỳ kiểm tra (`inspection_month`)

* **Quy tắc đơn giản:** mỗi tháng kiểm tra 1 lần; **kỳ kiểm tra = tháng lịch** của lúc xác nhận kiểm tra theo giờ Việt Nam (`Asia/Ho_Chi_Minh`, UTC+7). Không có quy tắc cắt ngày, không có bộ chọn kỳ phức tạp.
  * `inspection_month` = `"YYYY-MM"` của `captured_at_device` (quy đổi sang UTC+7); VD kiểm tra ngày 05/01 → kỳ `2026-01`.
  * Server **tự đặt** `inspection_month` từ `captured_at_device`; app chỉ hiển thị dự kiến để NVVH thấy.
* **Nhiều lần quét trong cùng tháng:** được phép (lần 1 FAIL → khắc phục → quét lại PASS; hoặc quét nhầm). Tất cả lưu thành các dòng trong `Inspections`; không khóa quét lại.
* **Bản ghi chính thức của kỳ:** bản ghi **không bị `voided`** có `captured_at_device` mới nhất trong tháng `YYYY-MM` của thiết bị. Chỉ bản ghi này dùng để tính KPI, điền ô kết quả tháng của sổ Excel và cập nhật `last_*` trên `Devices`.
* **Một tháng nhiều lần / thiếu tháng:** Dashboard hiển thị "% hoàn thành tháng hiện tại"; các tháng thiếu vẫn hiển thị trống trên thẻ điện tử và báo cáo chưa kiểm tra.
* **Lệch đồng hồ khi offline:** lưu cả `captured_at_device` và `synced_at_server`. Nếu `captured_at_device` lệch quá ±60 phút so với giờ server → server vẫn lưu nhưng ghi `AuditLogs` (`action: "CLOCK_SKEW_WARNING"`) và trả cờ `clock_warning: true` để app nhắc NVVH bật tự động ngày giờ.

### 5.2. Trạng thái thiết bị (`computed_status`)

Server tính theo thứ tự ưu tiên (dừng ở điều kiện đầu tiên đúng):

| # | Trạng thái | Điều kiện | Hiển thị trên KPI |
|---|---|---|---|
| 1 | `DECOMMISSIONED` | Có `decommissioned_at` | Không tính vào tổng thiết bị hoạt động. |
| 2 | `DEFECTIVE` | Bản ghi kiểm tra **chính thức gần nhất** (mọi kỳ, không voided) có `result = FAIL` | 🔴 Cần thay thế / Sửa chữa; tính vào "đã kiểm tra (Không đạt)" của kỳ chứa bản ghi đó. |
| 3 | `EXPIRED` | Có `expiry_date` và `expiry_date <= hôm nay` | 🟡 Cần nạp sạc (nếu `BINH_CHUA_CHAY`) hoặc 🔴 Cần thay thế (các nhóm khác). |
| 4 | `EXPIRING_SOON` | Có `expiry_date` và `0 < expiry_date - hôm nay <= expiry_warning_days` | 🟡 Cần nạp sạc bổ sung (sắp hết hạn). |
| 5 | `ACTIVE` | Còn lại (kể cả chưa có `expiry_date`) | 🔵 Tổng số thiết bị PCCC. |

### 5.3. Định nghĩa KPI Dashboard cho kỳ `P` (mặc định kỳ hiện tại theo §5.1)

| KPI | Công thức |
|---|---|
| Tổng số thiết bị PCCC | Số thiết bị `computed_status != DECOMMISSIONED` (mỗi dòng Devices = 1 đơn vị; tủ CSSC tính 1 tủ; lô trang thiết bị cá nhân tính 1 dòng). |
| Đã kiểm tra (kỳ P) | Thiết bị không `DECOMMISSIONED` có bản ghi chính thức trong kỳ `P`; tách **Đạt** / **Không đạt** theo `result`. |
| Chưa kiểm tra (kỳ P) | Thiết bị không `DECOMMISSIONED` chưa có bản ghi chính thức trong kỳ `P`. |
| Cần nạp sạc bổ sung | Thiết bị `BINH_CHUA_CHAY` có trạng thái `EXPIRED` hoặc `EXPIRING_SOON`. |
| Cần thay thế / Sửa chữa | Thiết bị có trạng thái `DEFECTIVE`, hoặc `EXPIRED` thuộc nhóm khác `BINH_CHUA_CHAY`. |

Thiết bị thêm mới giữa tháng vẫn tính vào mẫu số của tháng; thiết bị `DECOMMISSIONED` bị loại khỏi mẫu số ngay khi thu hồi.

### 5.4. Checklist chuẩn (cố định trong mã nguồn — `src/data/checklists.ts` và `backend/Checklists.gs`)

**Nguyên tắc:** mỗi hạng mục chỉ có `PASS`/`FAIL`; phải chọn đủ tất cả hạng mục mới kích hoạt nút xác nhận. Kết quả tổng: `FAIL` nếu có ít nhất 1 hạng mục `FAIL` hoặc (với CSSC) `failed_bulbs > 0`; ngược lại `PASS`.

| Nhóm | Mã mục | Tên hạng mục |
|---|---|---|
| `BINH_CHUA_CHAY` | `BCH-01` | Vị trí & Niêm phong (đúng vị trí, chốt hãm & kẹp chì nguyên vẹn) |
| | `BCH-02` | Vỏ bình & Tem nhãn (không rỉ sét, móp méo, tem kiểm định rõ) |
| | `BCH-03` | Áp suất / Trọng lượng (bình bột: kim xanh/vàng = Đạt, đỏ = Không đạt; bình CO2: cân ≥ ngưỡng) |
| | `BCH-04` | Vòi phun & Loa phun (không nứt gãy, tắc nghẽn) |
| | `BCH-05` | Thời hạn sử dụng / Nạp sạc (nếu đã nhập hạn) |
| `HOP_CUU_HOA` | `HCH-01` | Vỏ tủ & Cửa tủ |
| | `HCH-02` | Cuộn vòi chữa cháy |
| | `HCH-03` | Lăng phun & Van góc (đủ số lượng theo `cabinet_components`) |
| | `HCH-04` | Vệ sinh bên trong tủ |
| `DEN_EXIT` | `EXIT-01` | Nguồn điện lưới & mặt đèn EXIT |
| | `EXIT-02` | Chế độ dự phòng (bấm TEST / cắt ATM) |
| | `EXIT-03` | Vỏ & lắp đặt chắc chắn, không che khuất |
| `CHIEU_SANG_SU_CO` | `CSSC-01` | Tủ nguồn & mạch ATS hoạt động bình thường (Đạt/Không đạt) |
| | `CSSC-02` | Số bóng đèn sáng (nhập `total_bulbs`, `passed_bulbs`; `failed_bulbs = total - passed`; `failed = 0` → Đạt) |
| `TRANG_THIET_BI_CA_NHAN` | `TTB-01` | Số lượng & Niêm phong (đủ số lượng theo lô/hộp/túi) |
| | `TTB-02` | Tình trạng vật lý / Áp suất (bình dưỡng khí đủ áp suất, mặt nạ kín) |

* Bình bột kim áp suất chỉ **vạch vàng**: chọn `BCH-03 = Đạt` và tích `yellow_gauge_note = true` → hiển thị "Vàng – Đạt (Cần theo dõi)".
* Bình CO2: có thể nhập `measured_weight_kg` (tùy chọn) — ngưỡng tham khảo để NVVH tự đánh giá: MT5 VN ≥ 14,8 kg; MT5 TQ ≥ 16,1 kg; MT3 VN ≥ 8,9 kg; MT3 TQ ≥ 8,7 kg.
* `CHIEU_SANG_SU_CO`: `CSSC-01` chọn Đạt/Không đạt; `CSSC-02` là ô nhập số (`total_bulbs` mặc định lấy `Devices.total_bulbs`, cho phép cập nhật; nếu đổi thì server cập nhật `Devices.total_bulbs`).

### 5.5. Quy tắc khi lưu kết quả

* `result = FAIL`: bắt buộc ≥ 1 ảnh minh chứng; nút Lưu bị khóa mờ đến khi có ảnh. Ảnh nén `maxWidth 1024px, quality 0.7, JPEG`, `< 300KB`.
* `result = PASS`: ảnh không bắt buộc.
* Sau khi lưu: hiển thị màn hình xác nhận tại chỗ (mã thiết bị, ngày giờ, kết quả, tên NVVH); nếu `require_paper_card_sign = TRUE` hiện ô tích "Đã ghi & ký vào thẻ kiểm tra giấy" (chỉ nhắc, không chặn tiếp tục). Camera chỉ mở lại khi NVVH bấm "TIẾP TỤC QUÉT QR THIẾT BỊ KẾ TIẾP"; có nút "KẾT THÚC PHIÊN KIỂM TRA".

### 5.6. Tem QR cố định theo vị trí (không phải theo chiếc thiết bị)

* **Nguyên tắc:** `qr_code_id` định danh **vị trí đặt tem** (điểm treo/đặt phương tiện PCCC), sinh **1 lần duy nhất** và không bao giờ đổi; tem đã dán là **vĩnh viễn**. **1 vị trí tem = 1 dòng trong `Devices`** (không có 2 dòng dùng chung một `qr_code_id`).
* **Thay thiết bị tại cùng vị trí** (`replaceDevice` với `NEW_REPLACEMENT`) → giữ nguyên `device_id` và `qr_code_id`; ghi `old_specs_snapshot` vào `Replacements`, ghi đè thông số thiết bị mới vào dòng `Devices` đó (`new_specs_snapshot`), không cần in lại tem. Lịch sử `Inspections` gắn với `device_id` nên liền mạch.
* **Thêm vị trí mới** → tạo dòng `Devices` mới, sinh `qr_code_id` mới và in tem 1 lần. Nếu vị trí đã có tem (cùng `sub_zone` + `room_corridor` + `location_detail` + `category`) → không tạo dòng mới, dùng thao tác *Thay mới* ở trên.
* **Thu hồi vị trí** (`DECOMMISSIONED`) → mã QR cũ không dùng nữa (quét báo "Vị trí đã ngừng sử dụng"); **không cấp lại mã cũ cho vị trí khác**.
* **Đổi vị trí vật lý** (chuyển bình sang chỗ khác): không cần đổi QR; cập nhật `location_detail`/`room_corridor` (có Admin PIN, ghi `AuditLogs`) — hoặc nếu tem cũ để lại tại chỗ thì tạo vị trí mới + thu hồi vị trí cũ.
* **Factory Reset:** không tạo lại `qr_code_id` mới cho các vị trí đã có; nếu nạp lại dữ liệu mẫu Sơn La thì dùng **đúng bộ mã đã sinh lần đầu** (lưu trong `SaoLuu/` để đối chiếu) — nếu muốn giữ tem đang dán thì không đổi mã. Xem ghi chú §6.5.
* **In lại tem** chỉ khi tem hỏng/mất/bong: màn hình *In tem* cho chọn thiết bị → xuất tem cùng `qr_code_id` cũ (không sinh mã mới).

### 5.7. Hạn sử dụng / Nạp sạc — mặc định và nhập bổ sung

* 5 sổ gốc hiện có: mã hiệu, loại, vị trí, ngày đưa vào sử dụng. **Chưa có** ngày nạp sạc gần nhất, hạn nạp sạc, số tem kiểm định — các trường này được **Admin nhập sau** (nhập tay hoặc upload file cập nhật; xem §6.4). Trước khi nhập, `expiry_date = null` → thiết bị coi là `ACTIVE`, KPI "Cần nạp sạc" = 0.
* **Chu kỳ nạp sạc mặc định (tham chiếu TCVN 7435-2:2004 và khuyến nghị nhà sản xuất — cấu hình được trong `Config.recharge_cycle_months`, đơn vị tháng):**
  * Bình bột (`BINH_CHUA_CHAY` loại bột): **12 tháng**.
  * Bình khí CO2 (`BINH_CHUA_CHAY` loại CO2): **60 tháng**.
  * Các nhóm khác (Hộp cứu hỏa, Đèn Exit, CSSC, Trang thiết bị cá nhân): không có chu kỳ nạp sạc mặc định; hạn do Admin nhập theo hạn pin/kiểm định thủy lực của đơn vị.
* **Cách tính nhanh trong app:** nếu Admin chưa nhập `expiry_date` nhưng đã có `last_recharge_date` (hoặc `commissioned_date` khi chưa nạp lần nào) → app gợi ý `expiry_date = ngày đó + chu kỳ mặc định`; Admin xác nhận hoặc sửa tay. Không tự ghi đè giá trị Admin đã nhập.
* `expiry_warning_days` (mặc định 90) quyết định mốc `EXPIRING_SOON` (§5.2).
* **Màn hình nhập bổ sung hàng loạt (Co-Admin/Owner):** chọn danh sách thiết bị → nhập cùng lúc `last_recharge_date`, `expiry_date`, `inspection_stamp_no` (hoặc upload file Excel cập nhật theo cột mã hiệu) → server ghi từng dòng + `AuditLogs`.

---

## 6. LUỒNG NGHIỆP VỤ & MÀN HÌNH

### 6.1. Lần đầu mở app & kết nối công trình

1. **Chưa có workspace** → màn hình **Kết nối Công trình** với 2 nút:
   * **"Quét QR Kết nối / Dán link kết nối"** (Co-Admin, NVVH): quét QR hoặc dán URL kết nối. Nội dung QR/URL: `https://[app-domain]/connect?d=[Base64URL(JSON{api_url, tenant_id, org_name})]`. App lưu vào `saved_workspaces[]` và chuyển sang màn hình Đăng nhập.
   * **"Thiết lập Công trình mới"** (Owner): dán **URL Web App** Apps Script → app gọi `ping` kiểm tra kết nối → nhập **Mã kích hoạt (setup_code)** + tạo tài khoản Owner (username/password) + đặt PIN mới → gọi `activateOwner` → mở **Onboarding Wizard**: (a) nhập tên đơn vị/phòng ban, logo; (b) chọn nguồn dữ liệu: **Mẫu Thủy điện Sơn La** / **Trắng** / **Import Excel**; (c) app gọi `ping` lấy `tenant_id`, hiển thị **QR Kết nối Công trình** và link để chia sẻ.
2. **Một Owner nhiều công trình:** mục *Chuyển đổi Công trình* ở header (hoặc Cài đặt). Mỗi workspace lưu riêng trong IndexedDB `pccc_offline_db_${workspace_id}` với `workspace_id = sha1(api_url + "|" + tenant_id).slice(0,16)`. Khi chuyển workspace: chặn nếu còn hàng đợi chưa đồng bộ (hoặc giữ hàng đợi theo từng workspace), xóa state bộ nhớ tạm.
3. **Đăng nhập:** màn hình nhập `username` + `password` → `login`. Hiển thị lỗi rõ (sai mật khẩu, tài khoản bị khóa, mất kết nối). Sau đăng nhập gọi `getMe` lấy thông tin + cấu hình. Có nút *Quên mật khẩu?* → hướng dẫn liên hệ Owner Admin để đặt lại.
4. **Quên/đổi mật khẩu:** NVVH/Co-Admin tự đổi trong *Tài khoản → Đổi mật khẩu*. Owner vào *Quản lý Nhân sự* → *Đặt lại mật khẩu* (nhập mật khẩu mới; **không** xem lại mật khẩu cũ). Mọi thao tác ghi `AuditLogs`.
5. **Đăng xuất:** xóa token, xóa dữ liệu tạm trong bộ nhớ; hỏi xác nhận nếu còn hàng đợi chưa đồng bộ.

### 6.2. Hai chế độ quét QR

1. **Xem Thẻ theo dõi điện tử (`MODE_VIEW_INFO`)**: quét trong app → gọi `getDevice` (hiện thêm nút "Chuyển sang Kiểm tra thiết bị này" / "Thay mới – Nạp sạc" theo quyền). Quét bằng Camera thường/Zalo → mở URL thẻ công khai → app gọi `getPublicCard`.
   * Thẻ hiển thị: thông tin định danh & pháp lý, hạn nạp sạc/kiểm định kèm badge đếm ngược, bảng **12 kỳ kiểm tra gần nhất** (Kỳ, Ngày giờ, Kết quả ĐẠT/KHÔNG ĐẠT kèm ghi chú, Người kiểm tra), nút xem toàn bộ lịch sử, lịch sử thay mới/nạp sạc.
2. **Kiểm tra định kỳ (`MODE_INSPECTION`)**: quét QR → mở checklist theo `category` → hành vi theo §5.4–5.5.
   * **QR không đọc được:** cho phép tìm thiết bị theo mã hiệu / vị trí / chọn từ danh sách rồi mở checklist.
   * **Thiết bị đã thu hồi:** hiển thị "Đã thu hồi – ngừng sử dụng", không cho kiểm tra.
   * **QR không thuộc công trình:** báo "Mã QR không thuộc công trình này" (nếu là QR link kết nối → mở luồng kết nối).

### 6.3. Quản lý thiết bị (Co-Admin/Owner)

* **Thêm mới:** chỉ tạo cho vị trí chưa có tem → server sinh `qr_code_id`; app hiển thị tem QR (tên đơn vị, mã QR chứa URL thẻ công khai, mã hiệu). **In tem:** xem trước 1 tem hoặc in hàng loạt (PDF/PNG) theo danh sách chọn — chỉ in cho vị trí mới hoặc tem bị hỏng. Vị trí đã có tem thì dùng *Thay mới / Nạp sạc* (§5.6).
* **Sửa thông tin định danh gốc** (mã hiệu, vị trí, loại thiết bị): bắt buộc nhập Admin PIN; giữ nguyên `qr_code_id`; ghi `AuditLogs`.
* **Thu hồi / khôi phục:** xóa mềm (`decommissioned_at` ≠ rỗng); có màn hình danh sách đã thu hồi để khôi phục.
* **Thay mới / Nạp sạc:** quét QR → *Thay mới / Cập nhật nạp sạc* → chọn `NEW_REPLACEMENT` hoặc `RECHARGE_MAINTENANCE` → cập nhật thông số, `last_recharge_date`, `expiry_date` → nhập họ tên người xác nhận → gọi `replaceDevice`. **Giữ nguyên `qr_code_id` và `device_id`**, không in lại tem (§5.6).
* **Đính chính bản ghi (Owner):** chọn bản ghi nhầm → nhập lý do → `voidInspection`; bản ghi vẫn hiển thị kèm nhãn "Đã vô hiệu" và không tính KPI.

### 6.4. Nhập / Xuất Excel

**Import (Co-Admin/Owner):**
* App đọc file Excel theo mẫu (sheet `BCH (OK)`, `HCH`, `EXIT`, `CSSC`, `Trang thiet bi Ca nhan`), bỏ qua sheet không thuộc danh mục; chuyển thành mảng `rows` gửi `importDevices`.
* **Khóa đối chiếu:** `device_code` trong cùng `sub_zone`; chưa có → tạo mới (sinh `qr_code_id`). Thiết bị có trong hệ thống nhưng vắng trong file: **giữ nguyên** (không tự thu hồi).
* Mỗi dòng trả kết quả `CREATED` / `UPDATED` / `UNCHANGED` / `ERROR` kèm lý do; tổng hợp vào `ImportLogs`; app hiển thị bảng lỗi tải về.
* Import chỉ cập nhật thông tin mô tả/hạn dùng; **không** sửa `qr_code_id`, không ghi đè lịch sử kiểm tra; sửa định danh gốc phải qua màn hình sửa thiết bị (có PIN).

**Xuất (Co-Admin/Owner):** qua `exportReport` → tạo **1 file duy nhất** `.xlsx` trong Drive `BaoCao/YYYY-MM/`, trả link tải; app cũng tải về máy. File luôn **phân tách theo từng vị trí trực** (mỗi vị trí trực một sheet; GM có thể gộp hoặc tách GM1/GM2/GM3 theo bộ lọc).
1. **Sổ theo dõi PCCC (1 file):** có bộ lọc chọn vị trí trực / khu vực / nhóm thiết bị / kỳ-năm (theo mô tả mục này); giữ cấu trúc mẫu: tiêu đề đơn vị, các dòng tổng hợp tự tính, phân nhóm `elevation_section`, cột T1–T12 điền kết quả chính thức từng kỳ theo chuẩn ("Xanh - Đạt", "Vàng - Đạt", "Không đạt: …"; CSSC điền 3 số bóng).
2. **Báo cáo tổng hợp biến động & đề xuất vật tư:** (a) thiết bị Không đạt (kèm lỗi, link ảnh); (b) thiết bị Chưa kiểm tra; (c) thiết bị đã thay mới/nạp sạc/sửa thông tin trong kỳ; (d) Bảng đề xuất nạp sạc & thay thế bổ sung (gần mẫu `Tờ trình cấp vật tư thiết bị PCCC.docx`: STT, Tên vật tư, Thông số/Quy cách, ĐVT, Số lượng, Ghi chú).

### 6.5. Factory Reset (chỉ Owner)

* Yêu cầu đang online → cảnh báo đỏ + nút **Tải file Excel sao lưu** → nhập đúng **Admin PIN** và gõ chính xác **`XOA TOAN BO THIET BI`** → gọi `factoryResetDevices`.
* **Xóa:** toàn bộ dòng trong `Devices`, `Inspections`, `Replacements` và ảnh trong `Anh_Minh_Chung/` của công trình.
* **Giữ nguyên:** `Config`, `Users`, `AuditLogs` (ghi thêm 1 dòng `FACTORY_RESET`), báo cáo/sao lưu cũ.
* Sau reset: QR cũ trên thiết bị báo "Không tìm thấy thiết bị"; khi nạp lại dữ liệu, giữ nguyên `qr_code_id` theo bộ mã đã in (xem §5.6). Có nút `backupNow` để Owner tự sao lưu trước.

### 6.6. Đồng bộ offline-first (bắt buộc)

* App lưu hàng đợi trong IndexedDB (Dexie) theo workspace: `pending_inspections`, `pending_images`, `pending_replacements`.
* Khi bấm xác nhận kiểm tra: lưu ngay hàng đợi (UUID bản ghi sinh sẵn) → thử gọi API nếu có mạng → lỗi mạng thì giữ lại và **retry tự động** mỗi 30 giây khi app mở, và ngay khi có mạng (`online` event).
* **Thứ tự:** `uploadEvidenceImage` → cập nhật `evidence_images` → `submitInspection`. Ảnh upload lỗi thì giữ bản ghi ở hàng đợi (không gửi bản ghi thiếu ảnh khi FAIL).
* Server idempotent theo `id` → retry không tạo trùng.
* Xung đột: **Last-Write-Wins theo `synced_at_server`**; app lấy dữ liệu mới từ server khi mở danh sách/dashboard (không dùng cache quá 60 giây khi online).
* Hiển thị thanh trạng thái: "Đã đồng bộ" / "Đang chờ đồng bộ: N bản ghi, M ảnh" / "Đồng bộ lỗi — chạm để thử lại"; cảnh báo nếu đăng xuất khi còn hàng đợi.

### 6.7. Giao diện (tóm tắt yêu cầu)

* **Màu:** Đỏ PCCC `#DC2626`, Cam cảnh báo `#F59E0B`, Xanh an toàn `#16A34A`, nền tối `#0F172A` hoặc sáng tương phản cao.
* **Đăng nhập:** nút vuốt "GIẬT CHỐT BÌNH & ĐĂNG NHẬP" (hỗ trợ cả click/bàn phím), hiệu ứng dập lửa 1,2 giây có nút "Bỏ qua", tôn trọng `prefers-reduced-motion`.
* **Dashboard:** thanh tiến độ kỳ hiện tại (`đã kiểm tra / tổng - %`), bộ lọc vị trí trực, 5 thẻ KPI (bấm để lọc danh sách), nút quét QR nổi chính giữa bottom navigation.
* **Checklist:** mỗi hạng mục 2 nút `[Đạt]`/`[Không đạt]`, mặc định chưa chọn; nút xác nhận khóa khi chưa đủ; nút ĐẠT/KHÔNG ĐẠT sáng tùy kết quả hiện tại (§5.4). Nút hành động chính cao tối thiểu 48px.
* **Accessibility:** không chỉ dựa vào màu (có chữ + biểu tượng), hỗ trợ màn hình 320px, tiếng Việt có dấu đầy đủ.
* **Footer bản quyền:** chữ nhỏ `Phát triển bởi huunn` ở chân màn hình Đăng nhập, Cài đặt, Thẻ điện tử và báo cáo xuất ra.
* **Lưu ý PWA:** gọi `navigator.storage.persist()` để chống xoá dữ liệu offline.

---

## 7. KIỂM THỬ CHẤP NHẬN (TÓM TẮT)

1. Chạy `setup()` → dán URL vào app → kích hoạt Owner bằng `setup_code` → onboard với seed Sơn La → số thiết bị khớp §3.9 → sinh QR kết nối → thiết bị thứ 2 quét QR kết nối và đăng nhập bằng tài khoản NVVH do Owner tạo.
2. NVVH kiểm tra 1 bình: đủ 5 hạng mục mới mở nút; chọn "Vàng – Đạt" trên `BCH-03` → lưu PASS có ghi chú; kiểm tra 1 tủ CSSC: nhập tổng/số bóng đạt → failed > 0 → nút KHÔNG ĐẠT sáng, bắt buộc ảnh → lưu FAIL.
3. Ngắt mạng → kiểm tra 1 thiết bị FAIL + chụp ảnh → app lưu hàng đợi; bật mạng → tự đồng bộ, ảnh xuất hiện trong Drive `Anh_Minh_Chung/YYYY-MM/`, Sheet có dòng `Inspections`, Dashboard đổi số.
4. Quét QR thẻ bằng trình duyệt ẩn danh (không đăng nhập) → thấy thẻ công khai, không thấy ảnh/audit/tài khoản.
5. Kiểm tra ngày 05 tháng 01 → `inspection_month = "2026-01"` (tháng lịch, không có mặc định tháng trước); quét lại trong cùng tháng được lưu thêm dòng, bản ghi mới nhất là chính thức.
6. Co-Admin: không thấy mục quản lý tài khoản, sửa định danh gốc đòi PIN; Owner đặt lại mật khẩu NVVH → NVVH đăng nhập được bằng mật khẩu mới.
7. Xuất sổ theo dõi `.xlsx` (1 file, có bộ lọc) → mở được, phân tách đúng theo vị trí trực, đúng nhóm, đúng kết quả tháng; xuất báo cáo đề xuất → có danh sách FAIL + sắp hết hạn.
8. Factory Reset: nhập sai PIN/cụm từ bị chặn; đúng → `Devices/Inspections/Replacements` trống, `Users/Config/AuditLogs` còn.

---

## 8. NHỮNG ĐIỀU ĐÃ ĐƠN GIẢN HÓA SO VỚI v4.0

| v4.0 (Firebase) | v5.0 (Drive + Apps Script) |
|---|---|
| Firebase project + Storage Rules + Firestore Rules + Google OAuth từng công trình | Xóa hoàn toàn; chỉ 1 Apps Script Web App cho mỗi công trình |
| Thẻ công khai phụ thuộc Firebase config trong QR | URL thẻ dùng `api_url` (URL Web App) nhúng trong QR; `getPublicCard` chỉ trả trường công khai |
| Đăng nhập NVVH bằng anonymous + rules phức tạp | Tài khoản nội bộ (username + mật khẩu băm + muối), session token, phân quyền ở server |
| Xem mật khẩu NVVH được mã hóa AES | **Bỏ tính năng xem mật khẩu**; Owner chỉ **đặt lại** mật khẩu |
| Ảnh nằm Firebase Storage | Ảnh upload qua Apps Script lưu trong Drive `Anh_Minh_Chung/` |
| Xuất báo cáo + tự động upload Drive | Xuất báo cáo trực tiếp vào Drive `BaoCao/` |
| Checklist Admin tùy chỉnh (chưa có schema) | Checklist cố định trong mã nguồn (5 nhóm, mã hạng mục §5.4); lưu snapshot trong bản ghi |
| Trạng thái lưu cứng trong thiết bị, mâu thuẫn KPI | Trạng thái tính lại server (`computed_status`), KPI định nghĩa rõ §5.3 |
| Xóa trắng thiết bị | Factory Reset rõ phạm vi §6.5 (kèm ảnh + log) |

---

## 9. HƯỚNG DẪN CÀI ĐẶT CHO OWNER ADMIN (1 LẦN)

1. Trong app: **Kết nối Công trình → Thiết lập Công trình mới (Owner)** → mở **"Hướng dẫn tạo máy chủ Google"** → bấm **Sao chép mã máy chủ** (bộ cài nhanh 1 file `backend/PCCC_Backend.gs` gộp sẵn toàn bộ `backend/*.gs`; hoặc dán từng file trong `backend/` nếu muốn tách file, kèm `appsscript.json` timezone `Asia/Ho_Chi_Minh`).
2. Mở `script.google.com` → **New project** → dán mã vào `Code.gs` → Save.
3. Chọn hàm `setup` → **Run** (lần đầu Google hỏi quyền → **Allow**).
4. Mở **Execution log**: ghi lại `TENANT_ID`, `SETUP_CODE`, `PIN_QUẢN_TRỊ_MẶC_ĐỊNH`.
5. **Deploy → New deployment → Web app** → *Execute as*: **Me** → *Who has access*: **Anyone** → copy URL.
6. Trong app: dán URL → **Kiểm tra kết nối (ping)** → nhập `SETUP_CODE` → đặt tài khoản Owner + PIN mới → hoàn tất Onboarding → chia sẻ QR kết nối cho Co-Admin/NVVH.
7. **Nhiều công trình:** mỗi công trình là một máy chủ Apps Script (một thư mục Drive) riêng; Owner thêm từng công trình trong app (mục *Công trình đã lưu trên thiết bị này*) và chuyển qua lại ở header.
8. **Đổi tài khoản Google Drive lưu trữ (đã có dữ liệu):** Cài đặt → *Chuyển nhà lưu trữ* (`/#/migrate`) → tạo máy chủ mới bằng tài khoản Google mới (theo bước 1–5) → nhập URL + `SETUP_CODE` + tài khoản tạm → app tự di trú thiết bị, lượt kiểm tra, ảnh minh chứng, thay mới/nạp sạc, tài khoản, cấu hình, `tenant_id`; bật chuyển tiếp máy chủ cũ → mới để tem QR cũ và link kết nối cũ tiếp tục hoạt động; sau đó đăng nhập lại bằng tài khoản cũ.
9. Nhắc lại: không cần Firebase, không cần thẻ thanh toán; giới hạn Apps Script (quota) đủ dùng cho quy mô một nhà máy (số lệnh ghi/ngày vài trăm đến vài nghìn).
10. Giới hạn kỹ thuật của Google: không thể tạo project Apps Script/deploy thay người dùng từ app, và Web App luôn chạy dưới tài khoản đã deploy — vì vậy bước 2–5 (khoảng 2 phút) vẫn làm trong trình duyệt một lần cho mỗi tài khoản Google; mọi bước còn lại làm trong app.

---

## PHỤ LỤC: CĂN CỨ PHÁP LÝ & MẪU QUY ĐỊNH THẺ THEO DÕI PCCC ĐIỆN TỬ

### A. Căn cứ pháp lý & Tiêu chuẩn kỹ thuật hiện hành

* **Luật Phòng cháy, chữa cháy và cứu nạn, cứu hộ 2024** (có hiệu lực từ 01/7/2025), **Nghị định 105/2025/NĐ-CP** (cùng các quy định trước đó tại Nghị định 136/2020/NĐ-CP, Nghị định 50/2024/NĐ-CP) và **Thông tư 149/2020/TT-BCA** (sửa đổi bởi Thông tư 32/2024/TT-BCA): Quy định cơ sở phải lập và lưu trữ Hồ sơ quản lý, theo dõi hoạt động PCCC và CNCH, trong đó có sổ theo dõi phương tiện PCCC. Pháp luật không cấm việc lập, cập nhật hồ sơ này bằng phương tiện điện tử; theo **Luật Giao dịch điện tử 2023**, thông điệp dữ liệu điện tử có giá trị pháp lý như văn bản nếu đảm bảo tính toàn vẹn và truy xuất được khi cơ quan chức năng kiểm tra.
* **TCVN 7435-2:2004** (*Bình chữa cháy xách tay và xe đẩy chữa cháy - Phần 2: Kiểm tra và bảo dưỡng*):
  * **Mục 4.4 (Ghi chép kiểm tra):** Quy định mỗi bình chữa cháy phải có thẻ hoặc nhãn gắn chắc chắn vào bình, ghi rõ tháng/năm thực hiện kiểm tra và chữ ký hoặc ký hiệu nhận biết của người thực hiện. Tiêu chuẩn dùng khái niệm "thẻ hoặc nhãn" và không bắt buộc chất liệu phải là giấy viết tay, nên tem mã QR gắn cố định trên bình trỏ tới dữ liệu kiểm tra điện tử đáp ứng được yêu cầu này.
  * **Mục 5.5 (Nhãn bảo dưỡng):** Quy định sau mỗi lần nạp sạc hoặc bảo dưỡng định kỳ, bình phải có nhãn ghi rõ tháng/năm bảo dưỡng, trọng lượng/áp suất và đơn vị thực hiện.
* **TCVN 3890:2023** (*Phương tiện PCCC cho nhà và công trình - Trang bị, bố trí*): Quy định phương tiện PCCC phải được kiểm tra định kỳ hàng tháng và bảo dưỡng theo đúng quy định của nhà sản xuất và tiêu chuẩn kỹ thuật tương ứng.

### B. Mẫu Nội dung Bổ sung vào "Hướng dẫn kiểm tra thiết bị PCCC" của Đơn vị (Để chính thức bỏ thẻ giấy)

> **ĐỀ XUẤT BỔ SUNG QUY ĐỊNH QUẢN LÝ & THEO DÕI THIẾT BỊ PCCC BẰNG THẺ ĐIỆN TỬ (MÃ QR)** *(Trích dẫn đưa vào Hướng dẫn kiểm tra thiết bị PCCC của Phân xưởng / Nhà máy)*
>
> **1. Hình thức quản lý thẻ theo dõi tại thiết bị:**
>
> * Tại mỗi phương tiện chữa cháy (bình cứu hỏa, hộp cứu hỏa, đèn Exit, đèn chiếu sáng sự cố) được gắn cố định **01 tem mã QR định danh** thay thế cho thẻ kiểm tra bằng giấy treo trực tiếp trên thiết bị.
> * Thông tin trên Thẻ theo dõi điện tử khi quét mã QR bao gồm đầy đủ nội dung theo quy định tại Mục 4.4 TCVN 7435-2:2004: Mã định danh, chủng loại, vị trí lắp đặt, hạn kiểm định/nạp sạc và bảng nhật ký kiểm tra định kỳ hàng tháng (Ngày/tháng kiểm tra, kết quả kiểm tra Đạt/Không đạt, họ tên nhân viên vận hành xác nhận).
>
> **2. Trách nhiệm thực hiện của Nhân viên Vận hành (NVVH):**
>
> * Định kỳ hàng tháng (từ ngày 25 đến ngày ... cuối tháng), NVVH sử dụng phần mềm Quản lý thiết bị PCCC trên thiết bị di động quét mã QR tại từng thiết bị để thực hiện kiểm tra theo danh mục (Checklist) quy định.
> * Hệ thống tự động khóa cứng thời gian thực (Timestamp) và định danh tài khoản người kiểm tra ngay khi xác nhận, có giá trị pháp lý tương đương chữ ký xác nhận trên thẻ giấy.
> * Khi thiết bị không đạt yêu cầu, NVVH bắt buộc chụp ảnh hiện trạng đính kèm trên phần mềm và báo cáo Trưởng ca / Quản trị viên để lập phương án nạp sạc, thay thế kịp thời.
>
> **3. Lưu trữ hồ sơ phục vụ thanh tra, kiểm tra:**
>
> * Dữ liệu kiểm tra điện tử được đồng bộ lưu trữ tập trung trên hệ thống đám mây của đơn vị. Khi có yêu cầu của đoàn kiểm tra Cảnh sát PCCC hoặc cấp trên, bộ phận quản lý xuất báo cáo tổng hợp từ phần mềm ra bản in giấy có chữ ký xác nhận của lãnh đạo đơn vị theo đúng biểu mẫu quy định.
