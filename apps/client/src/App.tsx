import OperationsPage from './pages/operations/OperationsPage';
import { operations } from './pages/operations/routes';
import RecruitPage from './pages/leases/RecruitPage';
import Directory from './components/business/Directory';
import ApartmentsPage from './pages/apartments/ApartmentsPage';
import { lazy, Suspense, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { bindAccount } from '@rental-hub/api-client';
import LoginPage from './auth/LoginPage';
import ManagementShell from './components/business/ManagementShell';
import DashboardPage from './pages/dashboard/DashboardPage';
import RoomsPage from './pages/rooms/RoomsPage';
import BillsPage from './pages/bills/BillsPage';
import LeasesPage from './pages/leases/LeasesPage';
import TeamPage from './pages/team/TeamPage';
const Examples = import.meta.env.DEV
  ? lazy(() => import('./components/Examples'))
  : null;

/** 账号切换先清理内存查询，受保护页面只在绑定新凭证后挂载。 */
export default function App() {
  const location = useLocation();
  const client = useQueryClient();
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  function changeAccount(next: string | null) {
    client.clear();
    if (next) localStorage.setItem('token', next);
    else localStorage.removeItem('token');
    localStorage.removeItem('user');
    bindAccount(next);
    setToken(next);
  }
  if (Examples && location.pathname === '/examples')
    return (
      <Suspense fallback={null}>
        <Examples />
      </Suspense>
    );
  if (!token)
    return location.pathname === '/login' ? (
      <LoginPage onLogin={changeAccount} />
    ) : (
      <Navigate to="/login" replace state={{ from: location.pathname }} />
    );
  const state = location.state as { from?: string } | null;
  return (
    <Routes>
      <Route element={<ManagementShell onLogout={() => changeAccount(null)} />}>
        {operations.map(([path]) => (
          <Route key={path} path={path} element={<OperationsPage />} />
        ))}
        <Route index element={<DashboardPage />} />
        <Route path="bills" element={<BillsPage />} />
        <Route path="recruit" element={<RecruitPage />} />
        <Route path="leases" element={<LeasesPage />} />
        <Route path="all" element={<Directory />} />
        <Route path="apartments" element={<ApartmentsPage />} />
        <Route path="team" element={<TeamPage />} />
        <Route path="rooms" element={<RoomsPage />} />
      </Route>
      <Route
        path="*"
        element={
          <Navigate
            replace
            to={
              [
                ...operations.map(([path]) => path),
                '/rooms',
                '/bills',
                '/leases',
                '/recruit',
                '/team',
                '/all',
                '/apartments',
              ].find((path) => path === state?.from) ?? '/'
            }
          />
        }
      />
    </Routes>
  );
}
