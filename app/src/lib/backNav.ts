export type BackAction = 'exit' | 'back' | 'home';

/**
 * Quyết định khi nhấn phím Back phần cứng Android (MainActivity gọi window.__pcccBack):
 * - Đang ở Tổng quan ('/'): 'exit' — thoát app.
 * - Còn trang trước trong lịch sử điều hướng: 'back' — lùi lại như mũi tên ← của app.
 * - Màn hình gốc khi chưa vào app (/login, /connect) và không có trang trước: 'exit'.
 * - Còn lại (mở thẳng trang sâu, không có trang trước): 'home' — về Tổng quan.
 */
export function backAction(pathname: string, historyIdx: number): BackAction {
  if (pathname === '/') return 'exit';
  if (historyIdx > 0) return 'back';
  if (pathname === '/login' || pathname === '/connect') return 'exit';
  return 'home';
}
