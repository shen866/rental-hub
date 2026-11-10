import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, RequireAuth } from './auth/AuthContext';
import LoginPage from './auth/LoginPage';
import AppShell from './components/AppShell';
import DashboardPage from './pages/DashboardPage';
import ApartmentsPage from './pages/apartments/ApartmentsPage';
import ApartmentDetailPage from './pages/apartments/ApartmentDetailPage';
import RoomDetailPage from './pages/rooms/RoomDetailPage';
import BillsPage from './pages/bills/BillsPage';
import LeasesPage from './pages/leases/LeasesPage';
import LeaseDetailPage from './pages/leases/LeaseDetailPage';
import CheckoutDetailPage from './pages/checkouts/CheckoutDetailPage';
import SettingsPage from './pages/settings/SettingsPage';
import TeamPage from './pages/settings/TeamPage';
import SystemSettingsPage from './pages/settings/SystemSettingsPage';
import ChangePasswordPage from './pages/settings/ChangePasswordPage';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

/** 独立移动端路由入口。 */
export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter
        basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}
      >
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<RequireAuth />}>
              <Route element={<AppShell />}>
                <Route index element={<DashboardPage />} />
                <Route path="/apartments" element={<ApartmentsPage />} />
                <Route path="/bills" element={<BillsPage />} />
                <Route path="/leases" element={<LeasesPage />} />
                <Route
                  path="/apartments/:id"
                  element={<ApartmentDetailPage />}
                />
                <Route path="/rooms/:id" element={<RoomDetailPage />} />
                <Route path="/leases/:id" element={<LeaseDetailPage />} />
                <Route path="/checkouts/:id" element={<CheckoutDetailPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/settings/team" element={<TeamPage />} />
                <Route
                  path="/settings/system"
                  element={<SystemSettingsPage />}
                />
                <Route
                  path="/settings/password"
                  element={<ChangePasswordPage />}
                />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
