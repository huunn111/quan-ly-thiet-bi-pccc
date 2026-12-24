/**
 * Checklists.gs — Danh mục kiểm tra CỐ ĐỊNH (5 nhóm) theo §5.4 đặc tả v5.0.
 * Mỗi hạng mục chỉ có PASS / FAIL. Không đọc từ Sheet.
 */
var CATEGORY_LABELS = {
  BINH_CHUA_CHAY: 'Bình chữa cháy',
  HOP_CUU_HOA: 'Hộp cứu hỏa',
  DEN_EXIT: 'Đèn thoát hiểm EXIT',
  CHIEU_SANG_SU_CO: 'Chiếu sáng sự cố',
  TRANG_THIET_BI_CA_NHAN: 'Trang thiết bị cá nhân'
};

var CATEGORY_ABBR = {
  BINH_CHUA_CHAY: 'BCH',
  HOP_CUU_HOA: 'HCH',
  DEN_EXIT: 'EXIT',
  CHIEU_SANG_SU_CO: 'CSSC',
  TRANG_THIET_BI_CA_NHAN: 'TTB'
};

var CATEGORY_ORDER = [
  'BINH_CHUA_CHAY',
  'HOP_CUU_HOA',
  'DEN_EXIT',
  'CHIEU_SANG_SU_CO',
  'TRANG_THIET_BI_CA_NHAN'
];

var CHECKLISTS = {
  BINH_CHUA_CHAY: [
    { code: 'BCH-01', label: 'Vị trí & Niêm phong (đúng vị trí, chốt hãm & kẹp chì nguyên vẹn)' },
    { code: 'BCH-02', label: 'Vỏ bình & Tem nhãn (không rỉ sét, móp méo, tem kiểm định rõ)' },
    { code: 'BCH-03', label: 'Áp suất / Trọng lượng (bình bột: kim xanh/vàng = Đạt, đỏ = Không đạt; bình CO2: cân ≥ ngưỡng)' },
    { code: 'BCH-04', label: 'Vòi phun & Loa phun (không nứt gãy, tắc nghẽn)' },
    { code: 'BCH-05', label: 'Thời hạn sử dụng / Nạp sạc (nếu đã nhập hạn)' }
  ],
  HOP_CUU_HOA: [
    { code: 'HCH-01', label: 'Vỏ tủ & Cửa tủ' },
    { code: 'HCH-02', label: 'Cuộn vòi chữa cháy' },
    { code: 'HCH-03', label: 'Lăng phun & Van góc (đủ số lượng theo thành phần trong tủ)' },
    { code: 'HCH-04', label: 'Vệ sinh bên trong tủ' }
  ],
  DEN_EXIT: [
    { code: 'EXIT-01', label: 'Nguồn điện lưới & mặt đèn EXIT' },
    { code: 'EXIT-02', label: 'Chế độ dự phòng (bấm TEST / cắt ATM)' },
    { code: 'EXIT-03', label: 'Vỏ & lắp đặt chắc chắn, không che khuất' }
  ],
  CHIEU_SANG_SU_CO: [
    { code: 'CSSC-01', label: 'Tủ nguồn & mạch ATS hoạt động bình thường (Đạt/Không đạt)' },
    { code: 'CSSC-02', label: 'Số bóng đèn sáng (nhập tổng số bóng và số bóng đạt; không đạt = tổng - đạt)' }
  ],
  TRANG_THIET_BI_CA_NHAN: [
    { code: 'TTB-01', label: 'Số lượng & Niêm phong (đủ số lượng theo lô/hộp/túi)' },
    { code: 'TTB-02', label: 'Tình trạng vật lý / Áp suất (bình dưỡng khí đủ áp suất, mặt nạ kín)' }
  ]
};

function getChecklist_(category) {
  return CHECKLISTS[category] || null;
}

function categoryLabel_(category) {
  return CATEGORY_LABELS[category] || category;
}
