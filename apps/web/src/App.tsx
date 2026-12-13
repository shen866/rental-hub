import PeoplePage from './pages/people/PeoplePage';
import RecordReadingPage from './pages/meter-readings/new/RecordReadingPage';
import WorkOrderCreatePage from './pages/work-orders/new/WorkOrderCreatePage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import NotFoundPage from './pages/NotFoundPage';
import { BrowserRouter, Navigate, Route } from 'react-router-dom';
import { AuthProvider, RequireAuth } from './auth/AuthContext';
import LoginPage from './auth/LoginPage';
import ManagementShell from './components/ManagementShell/ManagementShell';
import DetailRouteTransitions from './components/DetailRouteTransitions/DetailRouteTransitions';
import MobileScrollIndicator from './components/MobileScrollIndicator';
import DashboardPage from './pages/dashboard/DashboardPage';
import ApartmentOperationsPage from './pages/ledger/ApartmentOperationsPage';
import ApartmentCreatePage from './pages/apartments/ApartmentCreatePage';
import ApartmentsPage from './pages/apartments/ApartmentsPage';
import ApartmentDetailPage from './pages/apartments/detail/ApartmentDetailPage';
import LeaseCreatePage from './pages/rooms/detail/lease/new/LeaseCreatePage';
import RoomDetailPage from './pages/rooms/detail/RoomDetailPage';
import RoomOverviewPage from './pages/rooms/RoomOverviewPage';
import BookingsPage from './pages/bookings/BookingsPage';
import CheckoutWorkflowPage from './pages/checkouts/settlement/CheckoutWorkflowPage';
import LeaseCollectionRoute from './pages/leases/detail/collect/LeaseCollectionRoute';
import BusinessCollectionPage from './pages/leases/detail/collect/BusinessCollectionPage';
import BillsPage from './pages/bills/BillsPage';
import BillDetailPage from './pages/bills/detail/BillDetailPage';
import LeasesPage from './pages/leases/LeasesPage';
import LeaseTransferPage from './pages/leases/transfer/LeaseTransferPage';
import LeaseDetailPage from './pages/leases/detail/LeaseDetailPage';
import TeamPage from './pages/settings/team/TeamPage';
import FeeTypesPage from './pages/settings/fee-types/FeeTypesPage';
import ImportModelPage from './pages/settings/system/ImportModelPage';
import SystemSettingsPage from './pages/settings/system/SystemSettingsPage';
import ChangePasswordPage from './pages/settings/password/ChangePasswordPage';
import SetupGate from './auth/SetupGate';
import SetupPage from './auth/SetupPage';
import WorkOrdersPage from './pages/work-orders/WorkOrdersPage';
import FlowsPage from './pages/flows/FlowsPage';
import ExpensesPage from './pages/expenses/ExpensesPage';
import MeterReadingsPage from './pages/meter-readings/MeterReadingsPage';
import MigrationImportPage from './pages/imports/migration/MigrationImportPage';
import MasterLeasePage from './pages/master-leases/detail/MasterLeasePage';
import CheckoutsPage from './pages/checkouts/CheckoutsPage';
import CheckoutPage from './pages/checkouts/detail/CheckoutPage';
import DepositsPage from './pages/deposits/DepositsPage';
import MigrationBatchPage from './pages/imports/migration/detail/MigrationBatchPage';
import BatchRoomsPage from './pages/apartments/detail/rooms/batch/BatchRoomsPage';
import MasterLeaseCreatePage from './pages/apartments/detail/contracts/new/MasterLeaseCreatePage';
import MyPage from './pages/settings/MyPage';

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
        <MobileScrollIndicator />
        <AuthProvider>
          <SetupGate>
            <DetailRouteTransitions>
              <Route path="/setup" element={<SetupPage />} />
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route path="/login" element={<LoginPage />} />
              <Route element={<RequireAuth />}>
                <Route element={<ManagementShell />}>
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/more" element={<MyPage />} />
                  <Route path="/apartments" element={<ApartmentsPage />} />
                  <Route path="/leases" element={<LeasesPage />} />
                  <Route path="/bills" element={<BillsPage />} />
                </Route>
                <Route element={<ManagementShell hideBottomNav />}>
                  <Route
                    path="/apartments/add/new"
                    element={<ApartmentCreatePage />}
                  />
                  <Route
                    path="/leases/:id/checkout"
                    element={<CheckoutWorkflowPage />}
                  />
                  <Route
                    path="/leases/transfer"
                    element={<LeaseTransferPage />}
                  />
                  <Route
                    path="/leases/:id/collect"
                    element={<LeaseCollectionRoute />}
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
                  <Route
                    path="/bookings/collect"
                    element={<BusinessCollectionPage purpose="booking" />}
                  />
                  <Route path="/work-orders" element={<WorkOrdersPage />} />
                  <Route path="/checkouts/:id" element={<CheckoutPage />} />
                  <Route
                    path="/apartments/add/operating"
                    element={<MigrationImportPage onboarding />}
                  />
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
                    path="/imports/migration/:batchId/:editSheet?/:editRow?"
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
                  <Route path="/people" element={<PeoplePage />} />
                  <Route
                    path="/settings/import-model"
                    element={<ImportModelPage />}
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
              <Route path="*" element={<NotFoundPage />} />
            </DetailRouteTransitions>
          </SetupGate>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
