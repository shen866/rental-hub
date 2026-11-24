import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, RequireAuth } from './auth/AuthContext';
import LoginPage from './auth/LoginPage';
import AppShell from './components/AppShell';
import DashboardPage from './pages/DashboardPage';
import ApartmentOperationsPage from './pages/ApartmentOperationsPage';
import ApartmentsPage from './pages/apartments/ApartmentsPage';
import ApartmentDetailPage from './pages/apartments/ApartmentDetailPage';
import LeaseCreatePage from './pages/rooms/LeaseCreatePage';
import RoomDetailPage from './pages/rooms/RoomDetailPage';
import RoomOverviewPage from './pages/rooms/RoomOverviewPage';
import BookingsPage from './pages/bookings/BookingsPage';
import BillsPage from './pages/bills/BillsPage';
import BillReminderRedirect from './pages/bills/BillReminderRedirect';
import LeasesPage from './pages/leases/LeasesPage';
import LeaseDetailPage from './pages/leases/LeaseDetailPage';
import CheckoutRedirect from './pages/checkouts/CheckoutRedirect';
import TeamPage from './pages/settings/TeamPage';
import SystemSettingsPage from './pages/settings/SystemSettingsPage';
import ChangePasswordPage from './pages/settings/ChangePasswordPage';
import PeopleDirectoryPage from './pages/PeopleDirectoryPage';
import SetupGate from './auth/SetupGate';
import SetupPage from './auth/SetupPage';
import WorkOrdersPage from './pages/WorkOrdersPage';
import FlowsPage from './pages/FlowsPage';
import ExpensesPage from './pages/ExpensesPage';
import MeterReadingsPage from './pages/MeterReadingsPage';
import RemindersPage from './pages/RemindersPage';
import MigrationImportPage from './pages/MigrationImportPage';
import MasterLeaseRedirect from './pages/apartments/MasterLeaseRedirect';
import InvestmentDetailPage from './pages/investments/InvestmentDetailPage';
import InvestmentEditPage from './pages/investments/InvestmentEditPage';
import InvestmentsPage from './pages/InvestmentsPage';
import MyPage from './pages/MyPage';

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
          <SetupGate>
            <Routes>
              <Route path="/setup" element={<SetupPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route element={<RequireAuth />}>
                <Route element={<AppShell />}>
                  <Route index element={<DashboardPage />} />
                  <Route path="/more" element={<MyPage />} />
                  <Route path="/apartments" element={<ApartmentsPage />} />
                  <Route path="/bills" element={<BillsPage />} />
                  <Route path="/bookings" element={<BookingsPage />} />
                  <Route path="/leases" element={<LeasesPage />} />
                  <Route
                    path="/leases/new"
                    element={<Navigate to="/rooms" replace />}
                  />
                  <Route
                    path="/checkouts"
                    element={
                      <Navigate to="/leases?status=PENDING_CHECKOUT" replace />
                    }
                  />
                  <Route
                    path="/master-leases"
                    element={<Navigate to="/apartments" replace />}
                  />
                  <Route path="/investments" element={<InvestmentsPage />} />
                  <Route
                    path="/landlords"
                    element={<PeopleDirectoryPage kind="landlords" />}
                  />
                  <Route
                    path="/tenants"
                    element={<PeopleDirectoryPage kind="tenants" />}
                  />
                  <Route path="/work-orders" element={<WorkOrdersPage />} />
                  <Route
                    path="/deposits"
                    element={<Navigate to="/bills" replace />}
                  />
                  <Route path="/payments" element={<FlowsPage />} />
                  <Route path="/expenses" element={<ExpensesPage />} />
                  <Route
                    path="/meter-readings"
                    element={<MeterReadingsPage />}
                  />
                </Route>
                <Route element={<AppShell hideBottomNav />}>
                  <Route
                    path="/imports/migration"
                    element={<MigrationImportPage />}
                  />
                  <Route path="/reminders" element={<RemindersPage />} />
                  <Route
                    path="/apartment-operations"
                    element={<ApartmentOperationsPage />}
                  />
                  <Route
                    path="/bills/:billId"
                    element={<BillReminderRedirect />}
                  />
                  <Route
                    path="/master-leases/:id"
                    element={<MasterLeaseRedirect />}
                  />
                  <Route
                    path="/imports/migration/:batchId"
                    element={<MigrationImportPage />}
                  />
                  <Route
                    path="/apartments/:id"
                    element={<ApartmentDetailPage />}
                  />
                  <Route
                    path="/apartments/:id/rooms/batch"
                    element={<ApartmentDetailPage workflow="batchRooms" />}
                  />
                  <Route
                    path="/apartments/:id/contracts/new"
                    element={<ApartmentDetailPage workflow="signContract" />}
                  />
                  <Route
                    path="/investments/new"
                    element={<InvestmentEditPage />}
                  />
                  <Route
                    path="/investments/:id"
                    element={<InvestmentDetailPage />}
                  />
                  <Route
                    path="/investments/:id/edit"
                    element={<InvestmentEditPage />}
                  />
                  <Route path="/rooms" element={<RoomOverviewPage />} />
                  <Route
                    path="/rooms/:id/lease/new"
                    element={<LeaseCreatePage />}
                  />
                  <Route path="/rooms/:id" element={<RoomDetailPage />} />
                  <Route path="/leases/:id" element={<LeaseDetailPage />} />
                  <Route path="/checkouts/:id" element={<CheckoutRedirect />} />
                  <Route
                    path="/settings"
                    element={<Navigate to="/more" replace />}
                  />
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
          </SetupGate>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
