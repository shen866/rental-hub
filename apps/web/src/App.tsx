import RecordReadingPage from './pages/meter-readings/RecordReadingPage';
import WorkOrderCreatePage from './pages/work-orders/WorkOrderCreatePage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Result } from 'antd-mobile';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { AuthProvider, RequireAuth } from './auth/AuthContext';
import LoginPage from './auth/LoginPage';
import AppShell from './layout/AppShell';
import ScrollIndicator from './layout/ScrollIndicator';
import DashboardPage from './pages/dashboard/DashboardPage';
import ApartmentOperationsPage from './pages/ledger/ApartmentOperationsPage';
import ApartmentsPage from './pages/apartments/ApartmentsPage';
import ApartmentDetailPage from './pages/apartments/ApartmentDetailPage';
import LeaseCreatePage from './pages/leases/LeaseCreatePage';
import RoomDetailPage from './pages/rooms/RoomDetailPage';
import RoomOverviewPage from './pages/rooms/RoomOverviewPage';
import BookingsPage from './pages/bookings/BookingsPage';
import CollectionPage from './pages/bills/CollectionPage';
import BillsPage from './pages/bills/BillsPage';
import BillDetailPage from './pages/bills/BillDetailPage';
import LeasesPage from './pages/leases/LeasesPage';
import LeaseTransferPage from './pages/leases/LeaseTransferPage';
import LeaseDetailPage from './pages/leases/LeaseDetailPage';
import TeamPage from './pages/settings/TeamPage';
import FeeTypesPage from './pages/settings/FeeTypesPage';
import SystemSettingsPage from './pages/settings/SystemSettingsPage';
import ChangePasswordPage from './pages/settings/ChangePasswordPage';
import SetupGate from './auth/SetupGate';
import SetupPage from './auth/SetupPage';
import WorkOrdersPage from './pages/work-orders/WorkOrdersPage';
import FlowsPage from './pages/flows/FlowsPage';
import ExpensesPage from './pages/expenses/ExpensesPage';
import MeterReadingsPage from './pages/meter-readings/MeterReadingsPage';
import MigrationImportPage from './pages/imports/MigrationImportPage';
import MasterLeasePage from './pages/master-leases/MasterLeasePage';
import CheckoutsPage from './pages/checkouts/CheckoutsPage';
import CheckoutPage from './pages/checkouts/CheckoutPage';
import DepositsPage from './pages/deposits/DepositsPage';
import MigrationBatchPage from './pages/imports/MigrationBatchPage';
import BatchRoomsPage from './pages/apartments/BatchRoomsPage';
import MasterLeaseCreatePage from './pages/master-leases/MasterLeaseCreatePage';
import MyPage from './pages/settings/MyPage';
import layout from './styles/layout.module.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

/** 手机与桌面共用的业务路由入口。 */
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
                  <Route path="/leases" element={<LeasesPage />} />
                  <Route path="/bills" element={<BillsPage />} />
                </Route>
                <Route element={<AppShell hideBottomNav />}>
                  <Route
                    path="/leases/transfer"
                    element={<LeaseTransferPage />}
                  />
                  <Route
                    path="/leases/:id/collect"
                    element={<CollectionPage />}
                  />
                  <Route
                    path="/work-orders/new"
                    element={<WorkOrderCreatePage />}
                  />
                  <Route
                    path="/meter-readings/new"
                    element={<RecordReadingPage />}
                  />
                  <Route path="/expenses" element={<ExpensesPage />} />
                  <Route path="/payments" element={<FlowsPage />} />
                  <Route path="/deposits" element={<DepositsPage />} />
                  <Route
                    path="/meter-readings"
                    element={<MeterReadingsPage />}
                  />
                  <Route path="/checkouts" element={<CheckoutsPage />} />
                  <Route path="/bookings" element={<BookingsPage />} />
                  <Route path="/work-orders" element={<WorkOrdersPage />} />
                  <Route path="/checkouts/:id" element={<CheckoutPage />} />
                  <Route
                    path="/imports/migration"
                    element={<MigrationImportPage />}
                  />
                  <Route
                    path="/apartment-operations"
                    element={<ApartmentOperationsPage />}
                  />
                  <Route
                    path="/bills/:statementId"
                    element={<BillDetailPage />}
                  />
                  <Route
                    path="/master-leases/:id"
                    element={<MasterLeasePage />}
                  />
                  <Route
                    path="/imports/migration/:batchId"
                    element={<MigrationBatchPage />}
                  />
                  <Route
                    path="/apartments/:id"
                    element={<ApartmentDetailPage />}
                  />
                  <Route
                    path="/apartments/:id/rooms/batch"
                    element={<BatchRoomsPage />}
                  />
                  <Route
                    path="/apartments/:id/contracts/new"
                    element={<MasterLeaseCreatePage />}
                  />
                  <Route path="/rooms" element={<RoomOverviewPage />} />
                  <Route
                    path="/rooms/:id/lease/new"
                    element={<LeaseCreatePage />}
                  />
                  <Route path="/rooms/:id" element={<RoomDetailPage />} />
                  <Route path="/leases/:id" element={<LeaseDetailPage />} />
                  <Route
                    path="/settings/fee-types"
                    element={<FeeTypesPage />}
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
              <Route
                path="*"
                element={
                  <main className={layout.setupPage}>
                    <Result
                      status="info"
                      title={<h1>页面不存在</h1>}
                      description={
                        <Link className={layout.detailLink} to="/">
                          返回工作台
                        </Link>
                      }
                    />
                  </main>
                }
              />
            </Routes>
          </SetupGate>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
