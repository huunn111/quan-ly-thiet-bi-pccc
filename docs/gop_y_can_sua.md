# Góp ý cần sửa — gom một lượt (ĐÃ SỬA 2026-12-24, bản 1.0.0)

Ghi nhận ngày 2026-12-24 từ trải nghiệm thực tế của Owner (công trình Sơn La, tenant `T-2R3P2X`). Trạng thái: **đã sửa xong** các mục 1–5 cùng các góp ý bổ sung (kỳ MM/YYYY, Gian máy, kim đồng hồ, tem QR, tab quản trị, chu kỳ bảo dưỡng) — đã push web (GitHub Pages) và tạo APK mới.

## 1. Mật khẩu khi kích hoạt Owner (và các ô mật khẩu khác)
- Màn hình **Kết nối Công trình → Thiết lập Công trình mới**: thêm ô **"Nhập lại mật khẩu"** (xác nhận) và/hoặc nút **hiện/ẩn mật khẩu** (biểu tượng con mắt), tránh nhập sai ký tự mà không biết mật khẩu là gì.
- Nên áp dụng cho mọi ô mật khẩu: Đăng nhập, Đổi mật khẩu (Cài đặt), Quản lý nhân sự (tạo/sửa/đặt lại mật khẩu), Chuyển nhà lưu trữ (mật khẩu tạm), Sửa cấu hình Admin PIN.

## 2. Ngôn ngữ giao diện: tiếng Việt là chính
- Toàn bộ nhãn, hướng dẫn, thông báo bằng **tiếng Việt**; nếu cần tiếng Anh thì đặt **trong ngoặc bên cạnh**, ví dụ: "Bất kỳ ai (Anyone)", "Mã kích hoạt (SETUP_CODE)".
- Rà soát các chỗ còn thuật ngữ tiếng Anh trần hoặc chưa đúng: "Onboarding", "Owner", "Admin PIN", "Factory Reset", "Audit Log", "Workspace", "ping", "Backup", "Deploy"… (giữ nguyên tên kỹ thuật bắt buộc như URL, Web app, Apps Script thì kèm giải thích ngắn).

## 3. Thiết kế giao diện — hiện trông "AI quá"
- Owner hỏi có dùng skill **ui-ux-pro-max** không (thực tế lượt trước chỉ dùng `anthropic-skills:frontend-design`).
- Lượt sửa tới: dùng **`ui-ux-pro-max:ui-ux-pro-max`** (+ `frontend-design`) để làm lại phong cách — bớt cảm giác template/AI (bớt card bo tròn đồng loạt, gradient, chữ mặc định…), gọn, chuyên nghiệp, đúng nhận diện ngành PCCC/EVN; vẫn giữ mobile-first, nút ≥48px, màu PCCC đúng đặc tả.

## 4. Font chữ: Helvetica Black (đặc trưng của EVN)
- Đổi font tiêu đề/nhãn chính sang **Helvetica Black**.
- Lưu ý bản quyền: Helvetica Black là font thương mại (Monotype) — **không đóng gói file font vào repo công khai** nếu chưa có giấy phép. Phương án khi sửa: kiểm tra font đã cài trên máy (`C:\Windows\Fonts`), dùng `@font-face` với `local("Helvetica Black")` cho máy có font, kèm font thay thế miễn phí gần nhất cho máy khác; giữ font mono (Roboto Mono) cho mã QR / mã thiết bị.

## 5. Phiên bản: đặt lại **1.0.0** (đang là 5.0.0)
- `backend/Code.gs`: `APP_VERSION` → `'1.0.0'`; cân nhắc `SCHEMA_VERSION` giữ `'5.0'` hay đổi theo.
- `app/package.json` `version`, `package.json` gốc `version`.
- `app/android/app/build.gradle`: `versionName "1.0.0"`, `versionCode` tăng.
- `dac_ta_he_thong_pccc.md`: tiêu đề/ghi chú phiên bản 5.0 (đổi hay giữ tên tài liệu — hỏi Owner khi sửa).
- Bản gộp `backend/PCCC_Backend.gs` và `app/src/data/backendBundle.ts` phải chạy lại `npm run bundle:backend` sau khi sửa `APP_VERSION`.

## Ghi chú thêm khi sửa
- Sau khi sửa: `npm run bundle:backend`, `cd app && npx tsc --noEmit && npm run build`, `npx cap sync android`, commit + push (Pages và APK tự build lại).
- Backend đã triển khai (project "THEO DOI THIET BI PCCC TDSL"): sửa `APP_VERSION` cần dán lại mã máy chủ mới (hoặc chỉ sửa 1 dòng trong Apps Script) rồi **Deploy → Manage deployments → New version** để URL `/exec` không đổi.
