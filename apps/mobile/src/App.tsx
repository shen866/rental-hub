import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, RequireAuth } from './auth/AuthContext';
import LoginPage from './auth/LoginPage';
import AppShell from './components/AppShell';
import ScrollIndicator from './components/ScrollIndicator';
import DashboardPage from './pages/dashboard/DashboardPage';
import ApartmentOperationsPage from './pages/ledger/ApartmentOperationsPage';
import ApartmentsPage from './pages/apartments/ApartmentsPage';
import ApartmentDetailPage from './pages/apartments/ApartmentDetailPage';
import LeaseCreatePage from './pages/leases/LeaseCreatePage';
import RoomDetailPage from './pages/rooms/RoomDetailPage';
import RoomOverviewPage from './pages/rooms/RoomOverviewPage';
import BookingsPage from './pages/bookings/BookingsPage';
import BillsPage from './pages/bills/BillsPage';
import BillReminderRedirect from './pages/bills/BillReminderRedirect';
import LeasesPage from './pages/leases/LeasesPage';
import LeaseDetailPage from './pages/leases/LeaseDetailPage';
import TeamPage from './pages/settings/TeamPage';
import SystemSettingsPage from './pages/settings/SystemSettingsPage';
import ChangePasswordPage from './pages/settings/ChangePasswordPage';
import PeopleDirectoryPage from './pages/people/PeopleDirectoryPage';
import SetupGate from './auth/SetupGate';
import SetupPage from './auth/SetupPage';
import WorkOrdersPage from './pages/work-orders/WorkOrdersPage';
import FlowsPage from './pages/flows/FlowsPage';
import ExpensesPage from './pages/expenses/ExpensesPage';
import MeterReadingsPage from './pages/meter-readings/MeterReadingsPage';
import RemindersPage from './pages/reminders/RemindersPage';
import MigrationImportPage from './pages/imports/MigrationImportPage';
import MasterLeaseRedirect from './pages/master-leases/MasterLeaseRedirect';
import MyPage from './pages/settings/MyPage';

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
        <ScrollIndicator />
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
                    path="/master-leases"
                    element={<Navigate to="/apartments" replace />}
                  />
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
                  <Route path="/rooms" element={<RoomOverviewPage />} />
                  <Route
                    path="/rooms/:id/lease/new"
                    element={<LeaseCreatePage />}
                  />
                  <Route path="/rooms/:id" element={<RoomDetailPage />} />
                  <Route path="/leases/:id" element={<LeaseDetailPage />} />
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
