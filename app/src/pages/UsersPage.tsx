import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp, isOwner } from '../state/AppContext';
import { callWorkspace, errorMessage } from '../lib/api';
import { ROLE_LABELS } from '../data/checklists';
import { cn, formatDateTime } from '../lib/utils';
import type { Role, User } from '../types';
import { AppShell } from '../components/Layout';
import { Alert, LoadingBlock, Modal, Spinner } from '../components/ui';
import { PasswordField } from '../components/PasswordField';

interface UserForm {
  id: string;
  username: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  password: string;
}

const EMPTY: UserForm = { id: '', username: '', full_name: '', role: 'OPERATOR', is_active: true, password: '' };

export default function UsersPage() {
  const nav = useNavigate();
  const { current, auth } = useApp();
  const token = auth?.token || '';
  const owner = isOwner(auth?.user.role);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState<UserForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetFor, setResetFor] = useState<User | null>(null);
  const [resetPw, setResetPw] = useState('');

  const load = useCallback(async () => {
    if (!current || !token) return;
    setLoading(true);
    try {
      const res = await callWorkspace<{ users: User[] }>(current, 'listUsers', {}, token);
      setUsers(res.users || []);
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  }, [current, token]);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!current || !form) return;
    setError(''); setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        username: form.username.trim(), full_name: form.full_name.trim(), role: form.role, is_active: form.is_active,
      };
      if (form.id) payload.id = form.id;
      if (form.password) payload.password = form.password;
      await callWorkspace(current, 'upsertUser', payload, token);
      setNotice(form.id ? `Đã cập nhật tài khoản ${form.username}.` : `Đã tạo tài khoản ${form.username}.`);
      setForm(null);
      await load();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  const doReset = async () => {
    if (!current || !resetFor) return;
    setError(''); setBusy(true);
    try {
      await callWorkspace(current, 'resetUserPassword', { user_id: resetFor.id, new_password: resetPw }, token);
      setNotice(`Đã đặt lại mật khẩu cho ${resetFor.username}. Người dùng cần đăng nhập lại.`);
      setResetFor(null); setResetPw('');
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  const toggleActive = async (u: User) => {
    if (!current) return;
    if (!window.confirm(u.is_active ? `Khóa tài khoản ${u.username}?` : `Mở khóa tài khoản ${u.username}?`)) return;
    setError('');
    try {
      await callWorkspace(current, 'upsertUser', { id: u.id, username: u.username, full_name: u.full_name, role: u.role, is_active: !u.is_active }, token);
      await load();
    } catch (e) { setError(errorMessage(e)); }
  };

  if (!owner) {
    return <AppShell title="Quản lý nhân sự" back={() => nav(-1)}><Alert tone="warn">Chỉ chủ công trình (OWNER_ADMIN) được quản lý tài khoản.</Alert></AppShell>;
  }

  return (
    <AppShell title="Quản lý nhân sự" subtitle="Cấp tài khoản NVVH, phân vai trò, đặt lại mật khẩu" back={() => nav(-1)}>
      {error ? <Alert className="mb-2">{error}</Alert> : null}
      {notice ? <Alert tone="success" className="mb-2">{notice}</Alert> : null}
      <button type="button" className="btn-primary mb-3 w-full" onClick={() => { setError(''); setForm({ ...EMPTY }); }}>+ Thêm tài khoản</button>

      {loading ? <LoadingBlock /> : (
        <div className="space-y-2">
          {users.map((u) => (
            <div key={u.id} className="panel p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-bold text-pccc-ink">{u.full_name}</span>
                    {!u.is_active ? <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-bold text-slate-600">Đã khóa</span> : null}
                  </div>
                  <div className="mono text-xs text-slate-600">@{u.username}</div>
                  <div className="mt-0.5 text-xs text-slate-600">{ROLE_LABELS[u.role]} • Đăng nhập gần nhất: {u.last_login_at ? formatDateTime(u.last_login_at) : 'chưa'}</div>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                <button type="button" className="btn-ghost min-h-[44px] px-2 text-xs" onClick={() => { setError(''); setForm({ id: u.id, username: u.username, full_name: u.full_name, role: u.role, is_active: u.is_active, password: '' }); }}>Sửa</button>
                <button type="button" className="btn-ghost min-h-[44px] px-2 text-xs" onClick={() => { setError(''); setResetPw(''); setResetFor(u); }}>Đặt lại MK</button>
                <button type="button" className="btn-ghost min-h-[44px] px-2 text-xs" onClick={() => toggleActive(u)}>{u.is_active ? 'Khóa' : 'Mở khóa'}</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? 'Sửa tài khoản' : 'Thêm tài khoản'}>
        {form ? (
          <div className="space-y-3">
            {error ? <Alert>{error}</Alert> : null}
            <div>
              <label className="label" htmlFor="u-username">Tên đăng nhập (chữ thường không dấu, 3–32 ký tự)</label>
              <input id="u-username" className="field font-mono" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/\s+/g, '') })} autoCapitalize="none" autoCorrect="off" />
            </div>
            <div>
              <label className="label" htmlFor="u-name">Họ và tên</label>
              <input id="u-name" className="field" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="u-role">Vai trò</label>
              <select id="u-role" className="field" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                <option value="OPERATOR">{ROLE_LABELS.OPERATOR}</option>
                <option value="CO_ADMIN">{ROLE_LABELS.CO_ADMIN}</option>
                <option value="OWNER_ADMIN">{ROLE_LABELS.OWNER_ADMIN}</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="u-pw">{form.id ? 'Mật khẩu mới (để trống nếu không đổi)' : 'Mật khẩu ban đầu (≥ 6 ký tự)'}</label>
              <PasswordField id="u-pw" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
            </div>
            <label className="flex items-center gap-2 text-sm font-medium text-pccc-ink2">
              <input type="checkbox" className="h-5 w-5" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
              Tài khoản đang hoạt động
            </label>
            <button type="button" className="btn-primary w-full" disabled={busy} onClick={save}>{busy ? <Spinner /> : null} Lưu tài khoản</button>
          </div>
        ) : null}
      </Modal>

      <Modal open={!!resetFor} onClose={() => setResetFor(null)} title={`Đặt lại mật khẩu — ${resetFor?.username || ''}`}>
        <div className="space-y-3">
          {error ? <Alert>{error}</Alert> : null}
          <p className="text-sm text-pccc-ink2">Mật khẩu cũ sẽ mất hiệu lực và các phiên đăng nhập hiện tại của tài khoản này bị đăng xuất.</p>
          <div>
            <label className="label" htmlFor="u-reset">Mật khẩu mới (≥ 6 ký tự)</label>
            <PasswordField id="u-reset" value={resetPw} onChange={(e) => setResetPw(e.target.value)} autoComplete="new-password" />
          </div>
          <button type="button" className={cn('btn-primary w-full')} disabled={busy || resetPw.length < 6} onClick={doReset}>{busy ? <Spinner /> : null} Đặt lại mật khẩu</button>
        </div>
      </Modal>
    </AppShell>
  );
}
