import type { Category, ComputedStatus, Role } from '../types';

export interface ChecklistItem {
  code: string;
  label: string;
}

export const CATEGORY_LABELS: Record<Category, string> = {
  BINH_CHUA_CHAY: 'Bình chữa cháy',
  HOP_CUU_HOA: 'Hộp cứu hỏa',
  DEN_EXIT: 'Đèn thoát hiểm EXIT',
  CHIEU_SANG_SU_CO: 'Chiếu sáng sự cố',
  TRANG_THIET_BI_CA_NHAN: 'Trang thiết bị cá nhân',
};

export const CATEGORY_ABBR: Record<Category, string> = {
  BINH_CHUA_CHAY: 'BCH',
  HOP_CUU_HOA: 'HCH',
  DEN_EXIT: 'EXIT',
  CHIEU_SANG_SU_CO: 'CSSC',
  TRANG_THIET_BI_CA_NHAN: 'TTB',
};

export const CATEGORY_ORDER: Category[] = [
  'BINH_CHUA_CHAY',
  'HOP_CUU_HOA',
  'DEN_EXIT',
  'CHIEU_SANG_SU_CO',
  'TRANG_THIET_BI_CA_NHAN',
];

/** Checklist cố định theo §5.4 đặc tả v5.0 — khớp backend/Checklists.gs */
export const CHECKLISTS: Record<Category, ChecklistItem[]> = {
  BINH_CHUA_CHAY: [
    { code: 'BCH-01', label: 'Vị trí & Niêm phong (đúng vị trí, chốt hãm & kẹp chì nguyên vẹn)' },
    { code: 'BCH-02', label: 'Vỏ bình & Tem nhãn (không rỉ sét, móp méo, tem kiểm định rõ)' },
    { code: 'BCH-03', label: 'Áp suất / Trọng lượng (bình bột: kim xanh/vàng = Đạt, đỏ = Không đạt; bình CO2: cân ≥ ngưỡng)' },
    { code: 'BCH-04', label: 'Vòi phun & Loa phun (không nứt gãy, tắc nghẽn)' },
    { code: 'BCH-05', label: 'Thời hạn sử dụng / Nạp sạc (nếu đã nhập hạn)' },
  ],
  HOP_CUU_HOA: [
    { code: 'HCH-01', label: 'Vỏ tủ & Cửa tủ' },
    { code: 'HCH-02', label: 'Cuộn vòi chữa cháy' },
    { code: 'HCH-03', label: 'Lăng phun & Van góc (đủ số lượng theo thành phần trong tủ)' },
    { code: 'HCH-04', label: 'Vệ sinh bên trong tủ' },
  ],
  DEN_EXIT: [
    { code: 'EXIT-01', label: 'Nguồn điện lưới & mặt đèn EXIT' },
    { code: 'EXIT-02', label: 'Chế độ dự phòng (bấm TEST / cắt ATM)' },
    { code: 'EXIT-03', label: 'Vỏ & lắp đặt chắc chắn, không che khuất' },
  ],
  CHIEU_SANG_SU_CO: [
    { code: 'CSSC-01', label: 'Tủ nguồn & mạch ATS hoạt động bình thường (Đạt/Không đạt)' },
    { code: 'CSSC-02', label: 'Số bóng đèn sáng (nhập tổng số bóng và số bóng đạt; không đạt = tổng - đạt)' },
  ],
  TRANG_THIET_BI_CA_NHAN: [
    { code: 'TTB-01', label: 'Số lượng & Niêm phong (đủ số lượng theo lô/hộp/túi)' },
    { code: 'TTB-02', label: 'Tình trạng vật lý / Áp suất (bình dưỡng khí đủ áp suất, mặt nạ kín)' },
  ],
};

export const STATUS_META: Record<
  ComputedStatus,
  { label: string; short: string; icon: string; tone: 'green' | 'amber' | 'red' | 'slate' }
> = {
  ACTIVE: { label: 'Đang hoạt động', short: 'Hoạt động', icon: '●', tone: 'green' },
  EXPIRING_SOON: { label: 'Sắp hết hạn', short: 'Sắp hết hạn', icon: '◐', tone: 'amber' },
  EXPIRED: { label: 'Hết hạn', short: 'Hết hạn', icon: '▲', tone: 'amber' },
  DEFECTIVE: { label: 'Không đạt — cần thay thế / sửa chữa', short: 'Cần thay thế', icon: '✖', tone: 'red' },
  DECOMMISSIONED: { label: 'Đã thu hồi — ngừng sử dụng', short: 'Đã thu hồi', icon: '■', tone: 'slate' },
};

export const ROLE_LABELS: Record<Role, string> = {
  PUBLIC_CARD: 'Công khai',
  OPERATOR: 'Nhân viên vận hành',
  CO_ADMIN: 'Quản trị viên (Co-Admin)',
  OWNER_ADMIN: 'Chủ sở hữu (Owner)',
};

/** Ngưỡng cân tham khảo cho bình CO2 (§5.4) */
export const CO2_WEIGHT_HINTS: Array<{ match: RegExp; label: string; min: number }> = [
  { match: /MT5.*(VN|Việt Nam)|(VN|Việt Nam).*MT5/i, label: 'MT5 VN ≥ 14,8 kg', min: 14.8 },
  { match: /MT5.*(TQ|Trung Quốc)|(TQ|Trung Quốc).*MT5/i, label: 'MT5 TQ ≥ 16,1 kg', min: 16.1 },
  { match: /MT3.*(VN|Việt Nam)|(VN|Việt Nam).*MT3/i, label: 'MT3 VN ≥ 8,9 kg', min: 8.9 },
  { match: /MT3.*(TQ|Trung Quốc)|(TQ|Trung Quốc).*MT3/i, label: 'MT3 TQ ≥ 8,7 kg', min: 8.7 },
];
