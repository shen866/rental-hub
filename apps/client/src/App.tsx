import { bindAccount } from '@rental-hub/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Platform, { platformRoutes } from './pages/access/Platform';
import Profile from './pages/access/Profile';
import Assistant from './pages/dashboard/Assistant';
import Migration from './pages/imports/Migration';
import LoginPage from './auth/LoginPage';
import Directory from './layout/Directory';
import ManagementShell from './layout/ManagementShell';
import GroupsPage from './pages/groups/GroupsPage';
import ApartmentsPage from './pages/apartments/ApartmentsPage';
import BillsPage from './pages/bills/BillsPage';
import DashboardPage from './pages/dashboard/DashboardPage';
import LeasesPage from './pages/leases/LeasesPage';
import RecruitPage from './pages/leases/RecruitPage';
import OperationsPage from './pages/operations/OperationsPage';
import { operations } from './pages/operations/routes';
import RoomsPage from './pages/rooms/RoomsPage';
import TeamPage from './pages/team/TeamPage';

/** 账号切换先清理内存查询，受保护页面只在绑定新凭证后挂载。 */
export default function App() {
  const location = useLocation();
  const client = useQueryClient();
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  function changeAccount(next: string | null) {
    client.clear();
    if (!next)
      Object.keys(sessionStorage)
        .filter((k) => k.startsWith('assistant:'))
        .forEach((k) => sessionStorage.removeItem(k));
    if (next) localStorage.setItem('token', next);
    else localStorage.removeItem('token');
    localStorage.removeItem('user');
    bindAccount(next);
    setToken(next);
  }
  if (!token)
    return ['/login', '/register', '/setup'].includes(location.pathname) ? (
      <LoginPage
        register={location.pathname === '/register'}
        onLogin={changeAccount}
      />
    ) : (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  const state = location.state as { from?: string } | null;
  return (
    <Routes>
      <Route element={<ManagementShell onLogout={() => changeAccount(null)} />}>
        {operations.map(([path]) => (
          <Route key={path} path={path} element={<OperationsPage />} />
        ))}
        <Route
          path="profile/:section?"
          element={<Profile logout={() => changeAccount(null)} />}
        />
        <Route
          path="system/:section?"
          element={<Platform logout={() => changeAccount(null)} />}
        />
        <Route
          path="profile/security"
          element={<Navigate replace to="/profile" />}
        />
        <Route
          path="profile/system"
          element={<Navigate replace to="/system" />}
        />
        {platformRoutes.map((section) => (
          <Route
            key={section}
            path={'profile/' + section}
            element={<Navigate replace to={'/system/' + section} />}
          />
        ))}
        <Route path="assistant" element={<Assistant />} />
        <Route path="imports" element={<Migration />} />
        <Route index element={<DashboardPage />} />
        <Route path="bills" element={<BillsPage />} />
        <Route path="recruit" element={<RecruitPage />} />
        <Route path="leases" element={<LeasesPage />} />
        <Route path="all" element={<Directory />} />
        <Route path="apartment-groups" element={<GroupsPage />} />
        <Route
          path="apartments"
          element={<ApartmentsPage key={location.search} />}
        />
        <Route path="apartments/:apartmentId/team" element={<TeamPage />} />
        <Route
          path="team"
          element={
            <Navigate
              replace
              to={{ pathname: '/apartments', search: location.search }}
            />
          }
        />
        <Route
          path="meters"
          element={
            <Navigate
              replace
              to={{ pathname: '/rooms', search: location.search }}
            />
          }
        />
        <Route path="rooms" element={<RoomsPage key={location.key} />} />
      </Route>
      <Route
        path="*"
        element={
          <Navigate
            replace
            to={
              state?.from?.startsWith('/') &&
              !state.from.startsWith('//') &&
              !state.from.includes('\\') &&
              location.pathname === '/login'
                ? state.from
                : '/'
            }
          />
        }
      />
    </Routes>
  );
}
