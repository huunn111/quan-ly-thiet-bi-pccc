import React, { useEffect, useRef } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { backAction } from './lib/backNav';
import { useApp } from './state/AppContext';
import ConnectPage from './pages/ConnectPage';
import LoginPage from './pages/LoginPage';
import OnboardingPage from './pages/OnboardingPage';
import DashboardPage from './pages/DashboardPage';
import DevicesPage from './pages/DevicesPage';
import DeviceDetailPage from './pages/DeviceDetailPage';
import ScanPage from './pages/ScanPage';
import InspectionPage from './pages/InspectionPage';
import ReplacePage from './pages/ReplacePage';
import CardPage from './pages/CardPage';
import AdminDevicesPage, { EditDevicePage } from './pages/AdminDevicesPage';
import UsersPage from './pages/UsersPage';
import ConfigPage from './pages/ConfigPage';
import SettingsPage from './pages/SettingsPage';
import MigratePage from './pages/MigratePage';

function RequireWorkspace({ children }: { children: React.ReactNode }) {
  const { current, ready } = useApp();
  const loc = useLocation();
  if (!ready) return null;
  if (!current) return <Navigate to="/connect" replace state={{ from: loc.pathname + loc.search }} />;
  return <>{children}</>;
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { auth } = useApp();
  const loc = useLocation();
  if (!auth) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  return <>{children}</>;
}

/** Cầu nối cho MainActivity (APK): phím Back Android gọi window.__pcccBack() → 'handled' (app đã xử lý) | 'exit' (thoát app). */
function HardwareBackBridge() {
  const nav = useNavigate();
  const loc = useLocation();
  const stateRef = useRef({ path: loc.pathname, nav });
  stateRef.current = { path: loc.pathname, nav };
  useEffect(() => {
    const w = window as unknown as { __pcccBack?: () => 'handled' | 'exit' };
    w.__pcccBack = () => {
      const { path, nav: go } = stateRef.current;
      // HashRouter của react-router lưu vị trí hiện tại trong history.state.idx (0 = trang đầu tiên của app)
      const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
      const action = backAction(path, idx);
      if (action === 'exit') return 'exit';
      if (action === 'back') go(-1);
      else go('/', { replace: true });
      return 'handled';
    };
    return () => { delete w.__pcccBack; };
  }, []);
  return null;
}

export default function App() {
  return (
    <>
      <HardwareBackBridge />
      <Routes>
      <Route path="/connect" element={<ConnectPage />} />
      <Route path="/card" element={<CardPage />} />
      <Route path="/login" element={<RequireWorkspace><LoginPage /></RequireWorkspace>} />
      <Route path="/onboarding" element={<RequireWorkspace><RequireAuth><OnboardingPage /></RequireAuth></RequireWorkspace>} />
      <Route path="/" element={<RequireWorkspace><RequireAuth><DashboardPage /></RequireAuth></RequireWorkspace>} />
      <Route path="/devices" element={<RequireWorkspace><RequireAuth><DevicesPage /></RequireAuth></RequireWorkspace>} />
      <Route path="/device/:qr" element={<RequireWorkspace><RequireAuth><DeviceDetailPage /></RequireAuth></RequireWorkspace>} />
      <Route path="/device/:qr/edit" element={<RequireWorkspace><RequireAuth><EditDevicePage /></RequireAuth></RequireWorkspace>} />
      <Route path="/scan" element={<RequireWorkspace><RequireAuth><ScanPage /></RequireAuth></RequireWorkspace>} />
      <Route path="/inspect/:deviceId" element={<RequireWorkspace><RequireAuth><InspectionPage /></RequireAuth></RequireWorkspace>} />
      <Route path="/replace/:deviceId" element={<RequireWorkspace><RequireAuth><ReplacePage /></RequireAuth></RequireWorkspace>} />
      <Route path="/admin" element={<RequireWorkspace><RequireAuth><AdminDevicesPage /></RequireAuth></RequireWorkspace>} />
      <Route path="/users" element={<RequireWorkspace><RequireAuth><UsersPage /></RequireAuth></RequireWorkspace>} />
      <Route path="/config" element={<RequireWorkspace><RequireAuth><ConfigPage /></RequireAuth></RequireWorkspace>} />
      <Route path="/settings" element={<RequireWorkspace><RequireAuth><SettingsPage /></RequireAuth></RequireWorkspace>} />
      <Route path="/migrate" element={<RequireWorkspace><RequireAuth><MigratePage /></RequireAuth></RequireWorkspace>} />
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
