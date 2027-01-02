# Lịch sử phiên bản app PCCC

Quy ước đánh phiên bản (semver `MAJOR.MINOR.PATCH`):

- **Thay đổi nhỏ** (sửa chữ, màu sắc, bố cục, sửa lỗi gọn): tăng số cuối — `1.1.0` → `1.1.1`.
- **Thay đổi lớn** (thêm tính năng, đổi quy tắc nghiệp vụ, thêm màn hình/cấu hình): tăng số giữa — `1.0.0` → `1.1.0`.
- **Thay đổi phá vỡ tương thích** (đổi cấu trúc dữ liệu/API, buộc cập nhật máy chủ và app cùng lúc): tăng số đầu — `1.x.x` → `2.0.0`.

Mỗi lần nâng phiên bản cập nhật đồng bộ:

- `backend/Code.gs` `APP_VERSION` (rồi chạy `npm run bundle:backend`).
- `app/package.json`, `package.json` gốc, `app/package-lock.json`.
- `app/android/app/build.gradle`: `versionName` + tăng `versionCode` thêm 1.
- `app/public/sw.js`: tăng cache (`pccc-shell-vN`) để PWA tải bản mới.
- File APK do GitHub Actions tạo có tên kèm phiên bản: `app-quan-ly-thiet-bi-pccc-v<version>.apk`.

## Các phiên bản

| Phiên bản | Ngày | Loại | Nội dung |
|---|---|---|---|
| 1.5.1 | 2027-01-02 | Nhỏ | Sửa quét QR chọn nhầm camera siêu rộng trên điện thoại nhiều ống kính (vd. Galaxy S10): app tự chọn camera sau chính (ống kính chính, không phải siêu rộng/tele) và thêm nút "Đổi camera" để chọn tay khi cần. |
| 1.5.0 | 2026-12-31 | Lớn | APK: phím Back phần cứng Android quay lại màn hình trước như mũi tên ← của app, chỉ thoát app khi đang ở Tổng quan; quét QR nhạy hơn (quét ~20 khung/giây, giải mã tối đa 640px); đổi mã công trình chỉ cần sửa trên app — tem QR đã in, QR Kết nối cũ, danh bạ công trình (tenants.json) vẫn dùng được, thiết bị khác tự cập nhật mã mới khi có mạng, không tạo công trình trùng trên máy. |
| 1.4.0 | 2026-12-29 | Lớn | Icon app chuyên nghiệp (bình chữa cháy cách điệu trên nền đỏ) cho APK (icon thường, icon tròn, adaptive icon, splash) và PWA; màn hình chi tiết thiết bị có nút "Sửa thông tin thiết bị" cho Admin / Co-Admin (mở form sửa, giữ nguyên mã QR, sửa định danh gốc vẫn cần Admin PIN); khối đổi Admin PIN trong Cấu hình thu gọn như mục Đổi mật khẩu. |
| 1.3.0 | 2026-12-28 | Lớn | Quét QR kiểm tra được khi không có mạng (app lưu danh sách thiết bị vào máy, kết quả vào hàng đợi tự đồng bộ); báo "Đã khôi phục kết nối" và tự tải lại dữ liệu khi có mạng lại; sửa ô chọn ngày/tháng tràn màn hình; Import Excel thêm tùy chọn "Tất cả khu vực" (tự nhận diện khu vực theo tiêu đề file); PDF tem QR căn giữa trang, chừa lề 4 góc, 21 tem/trang; tem QR phóng to mã QR (216px) không đè chữ vị trí đặt; thẻ theo dõi điện tử đồng bộ với tem (mã hiệu chữ to màu đỏ, mã QR chữ nhỏ màu đen ở dưới). |
| 1.2.0 | 2026-12-26 | Lớn | Sửa đồng hồ tiến độ ở Tổng quan hiển thị đủ 3 vùng đỏ/vàng/xanh (thuộc tính SVG `stroke-dasharray`/`stroke-dashoffset` trước đây bị bỏ qua nên cả cung bị tô xanh); thêm lựa chọn kiểu hiển thị đồng hồ tiến độ trong Cài đặt: đồng hồ áp lực, vòng tròn, thanh ngang, hoặc ẩn (lưu trên thiết bị). |
| 1.1.0 | 2026-12-26 | Lớn | Tổng quan: bỏ ngày đầu–cuối kỳ ở tiêu đề, nhãn "Tiến độ hoàn thành kỳ tháng MM/YYYY", đồng hồ 3 vùng đỏ 0–50% / vàng 50–80% / xanh 80–100%; Cài đặt: thêm mục Kỳ kiểm tra (Owner đổi ngày bắt đầu kỳ, backend tính kỳ theo cấu hình), gom Đổi mật khẩu thành nút mở gần Đăng xuất, bỏ mã QR trùng ở "Công trình hiện tại"; APK đặt tên kèm phiên bản. |
| 1.0.0 | 2026-12-24 | Lớn | Bản đặt lại phiên bản: kỳ 15/MM–14/MM+1, nạp/sạc bổ sung, kết nối bằng mã công trình + QR, quy tắc nghiệp vụ, tem QR, font Helvetica Black. |
