import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AppConfig, AuthState, User, Workspace } from '../types';
import { callWorkspace, ApiError, isNetworkError, errorMessage } from '../lib/api';
import { workspaceIdOf, normalizeApiUrl } from '../lib/utils';
import { queueCounts as getQueueCounts, requestPersistentStorage } from '../lib/db';
import { processQueue } from '../lib/sync';

const LS_WS = 'pccc_workspaces_v1';
const LS_CUR = 'pccc_current_ws_v1';
const authKey = (id: string) => `pccc_auth_${id}`;
const cfgKey = (id: string) => `pccc_config_${id}`;

export interface SyncState {
  inspections: number;
  images: number;
  replacements: number;
  errors: number;
  syncing: boolean;
  lastSyncAt: string;
  lastError: string;
}

interface AppContextValue {
  workspaces: Workspace[];
  current: Workspace | null;
  auth: AuthState | null;
  config: AppConfig | null;
  sync: SyncState;
  ready: boolean;
  online: boolean;
  addWorkspace: (p: { api_url: string; tenant_id: string; org_name?: string; app_base_url?: string }) => Workspace;
  removeWorkspace: (workspaceId: string) => void;
  switchWorkspace: (workspaceId: string) => void;
  setAuthFor: (ws: Workspace, auth: AuthState | null) => void;
  updateWorkspaceTenant: (workspaceId: string, tenantId: string) => void;
  setUser: (u: User) => void;
  updateConfigCache: (cfg: AppConfig) => void;
  refreshMe: () => Promise<void>;
  logout: () => Promise<void>;
  refreshSync: () => Promise<void>;
  runSync: (silent?: boolean) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>(() => readJson<Workspace[]>(LS_WS, []));
  const [currentId, setCurrentId] = useState<string>(() => localStorage.getItem(LS_CUR) || '');
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState<boolean>(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [sync, setSync] = useState<SyncState>({ inspections: 0, images: 0, replacements: 0, errors: 0, syncing: false, lastSyncAt: '', lastError: '' });
  const syncingRef = useRef(false);
  const currentRef = useRef<Workspace | null>(null);
  const authRef = useRef<AuthState | null>(null);

  const current = useMemo(() => workspaces.find((w) => w.workspace_id === currentId) || null, [workspaces, currentId]);
  currentRef.current = current;
  authRef.current = auth;

  // Lần đầu: nạp auth + config cache của workspace hiện tại, xin quyền lưu trữ bền
  useEffect(() => {
    requestPersistentStorage().catch(() => undefined);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!current) {
      setAuth(null);
      setConfig(null);
      return;
    }
    setAuth(readJson<AuthState | null>(authKey(current.workspace_id), null));
    setConfig(readJson<AppConfig | null>(cfgKey(current.workspace_id), null));
    setSync({ inspections: 0, images: 0, replacements: 0, errors: 0, syncing: false, lastSyncAt: '', lastError: '' });
    getQueueCounts(current.workspace_id).then((c) => setSync((s) => ({ ...s, ...c }))).catch(() => undefined);
  }, [current?.workspace_id]);

  const persistWorkspaces = useCallback((list: Workspace[]) => {
    setWorkspaces(list);
    try { localStorage.setItem(LS_WS, JSON.stringify(list)); } catch { /* bỏ qua */ }
  }, []);

  const addWorkspace = useCallback((p: { api_url: string; tenant_id: string; org_name?: string; app_base_url?: string }): Workspace => {
    const api_url = normalizeApiUrl(p.api_url);
    const workspace_id = workspaceIdOf(api_url, p.tenant_id);
    const existing = readJson<Workspace[]>(LS_WS, []).find((w) => w.workspace_id === workspace_id);
    const ws: Workspace = {
      workspace_id,
      api_url,
      tenant_id: p.tenant_id,
      org_name: p.org_name || existing?.org_name || '',
      app_base_url: p.app_base_url || existing?.app_base_url || '',
      added_at: existing?.added_at || new Date().toISOString(),
    };
    const rest = readJson<Workspace[]>(LS_WS, []).filter((w) => w.workspace_id !== workspace_id);
    const list = [...rest, ws];
    persistWorkspaces(list);
    return ws;
  }, [persistWorkspaces]);

  const removeWorkspace = useCallback((workspaceId: string) => {
    const list = readJson<Workspace[]>(LS_WS, []).filter((w) => w.workspace_id !== workspaceId);
    persistWorkspaces(list);
    try { localStorage.removeItem(authKey(workspaceId)); localStorage.removeItem(cfgKey(workspaceId)); } catch { /* bỏ qua */ }
    if (workspaceId === localStorage.getItem(LS_CUR)) {
      localStorage.removeItem(LS_CUR);
      setCurrentId('');
    }
  }, [persistWorkspaces]);

  const switchWorkspace = useCallback((workspaceId: string) => {
    localStorage.setItem(LS_CUR, workspaceId);
    setCurrentId(workspaceId);
  }, []);

  const setAuthFor = useCallback((ws: Workspace, next: AuthState | null) => {
    try {
      if (next) localStorage.setItem(authKey(ws.workspace_id), JSON.stringify(next));
      else localStorage.removeItem(authKey(ws.workspace_id));
    } catch { /* bỏ qua */ }
    if (currentRef.current && currentRef.current.workspace_id === ws.workspace_id) setAuth(next);
  }, []);

  const updateWorkspaceTenant = useCallback((workspaceId: string, tenantId: string) => {
    const list = readJson<Workspace[]>(LS_WS, []).map((w) => (w.workspace_id === workspaceId ? { ...w, tenant_id: tenantId } : w));
    persistWorkspaces(list);
  }, [persistWorkspaces]);

  const setUser = useCallback((u: User) => {
    setAuth((prev) => {
      if (!prev || !currentRef.current) return prev;
      const next = { ...prev, user: u };
      try { localStorage.setItem(authKey(currentRef.current.workspace_id), JSON.stringify(next)); } catch { /* bỏ qua */ }
      return next;
    });
  }, []);

  const updateConfigCache = useCallback((cfg: AppConfig) => {
    setConfig(cfg);
    if (currentRef.current) {
      try { localStorage.setItem(cfgKey(currentRef.current.workspace_id), JSON.stringify(cfg)); } catch { /* bỏ qua */ }
    }
  }, []);

  const refreshMe = useCallback(async () => {
    const ws = currentRef.current;
    const a = authRef.current;
    if (!ws || !a) return;
    try {
      const res = await callWorkspace<{ user: User; config: AppConfig }>(ws, 'getMe', {}, a.token);
      setAuth((prev) => {
        if (!prev || !currentRef.current || currentRef.current.workspace_id !== ws.workspace_id) return prev;
        const next = { ...prev, user: res.user };
        try { localStorage.setItem(authKey(ws.workspace_id), JSON.stringify(next)); } catch { /* bỏ qua */ }
        return next;
      });
      setConfig(res.config);
      try { localStorage.setItem(cfgKey(ws.workspace_id), JSON.stringify(res.config)); } catch { /* bỏ qua */ }
    } catch (e) {
      if (e instanceof ApiError && e.code === 'UNAUTHENTICATED') {
        setAuthFor(ws, null);
      }
      // lỗi mạng: giữ nguyên phiên + config đã cache để làm việc offline
    }
  }, [setAuthFor]);

  const refreshSync = useCallback(async () => {
    const ws = currentRef.current;
    if (!ws) return;
    try {
      const c = await getQueueCounts(ws.workspace_id);
      setSync((s) => ({ ...s, ...c }));
    } catch { /* bỏ qua */ }
  }, []);

  // silent: đồng bộ nền (định kỳ) — không đổi trạng thái hiển thị để thanh "Đã đồng bộ" không nhấp nháy
  const runSync = useCallback(async (silent = false) => {
    const ws = currentRef.current;
    const a = authRef.current;
    if (!ws || !a || syncingRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    syncingRef.current = true;
    if (!silent) setSync((s) => ({ ...s, syncing: true, lastError: '' }));
    try {
      const res = await processQueue(ws, a.token);
      const c = await getQueueCounts(ws.workspace_id);
      const nextLastError = res.errors > 0 ? 'Có bản ghi lỗi cần xử lý' : '';
      setSync((s) => ({
        ...s, ...c, syncing: false,
        lastSyncAt: silent ? s.lastSyncAt : new Date().toISOString(),
        lastError: silent && !nextLastError ? s.lastError : nextLastError,
      }));
      if (res.submittedInspections > 0 || res.submittedReplacements > 0) {
        refreshMe().catch(() => undefined);
      }
    } catch (e) {
      if (!silent) setSync((s) => ({ ...s, syncing: false, lastError: errorMessage(e) }));
    } finally {
      syncingRef.current = false;
    }
  }, [refreshMe]);

  const logout = useCallback(async () => {
    const ws = currentRef.current;
    const a = authRef.current;
    if (ws && a) {
      try { await callWorkspace(ws, 'logout', {}, a.token); } catch { /* bỏ qua */ }
      setAuthFor(ws, null);
    }
  }, [setAuthFor]);

  // Theo dõi mạng
  useEffect(() => {
    const on = () => { setOnline(true); runSync(true); };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, [runSync]);

  // Khi có workspace + phiên: lấy getMe, đồng bộ hàng đợi; retry mỗi 30 giây
  useEffect(() => {
    if (!current || !auth) return;
    refreshMe().catch(() => undefined);
    runSync(true).catch(() => undefined);
    const timer = window.setInterval(() => {
      if (navigator.onLine) runSync(true).catch(() => undefined);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [current?.workspace_id, auth?.token, refreshMe, runSync]);

  const value: AppContextValue = {
    workspaces, current, auth, config, sync, ready, online,
    addWorkspace, removeWorkspace, switchWorkspace, setAuthFor, updateWorkspaceTenant, setUser, updateConfigCache, refreshMe, logout, refreshSync, runSync,
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp phải dùng trong AppProvider');
  return ctx;
}

export function canManage(role?: string): boolean {
  return role === 'CO_ADMIN' || role === 'OWNER_ADMIN';
}
export function isOwner(role?: string): boolean {
  return role === 'OWNER_ADMIN';
}

/** Có phiên đăng nhập còn hiệu lực đã lưu trên thiết bị cho công trình này không */
export function hasValidAuthFor(workspaceId: string): boolean {
  try {
    const raw = localStorage.getItem(`pccc_auth_${workspaceId}`);
    if (!raw) return false;
    const a = JSON.parse(raw) as { token?: string; expires_at?: string };
    return !!a.token && !!a.expires_at && new Date(a.expires_at).getTime() > Date.now();
  } catch {
    return false;
  }
}

export { isNetworkError };
