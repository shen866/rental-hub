import RoomDirectoryPage from './pages/rooms/RoomDirectoryPage';
import MasterLeasesPage from './pages/master-leases/MasterLeasesPage';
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
import PropertyDashboardPage from './pages/dashboard/PropertyDashboardPage';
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
import ApartmentsAccessPage from './pages/access/ApartmentsAccessPage';
import PlatformPage from './pages/access/PlatformPage';
import ActivatePage from './pages/access/ActivatePage';
import { apartmentPath } from './lib/businessRoutes';
import ApartmentManagementPage from './pages/access/ApartmentManagementPage';
import CurrentRoomsPage from './pages/apartments/CurrentRoomsPage';
import InvitationsPage from './pages/access/InvitationsPage';
import ProvisionPage from './pages/access/ProvisionPage';
import AccountPage from './pages/access/AccountPage';
import MyPage from './pages/settings/MyPage';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

/** 按经营模式注册工作台和下钻页面，公寓身份由上层守卫校验。 */
function businessRoutes(scoped: boolean) {
  const path = (value: string) =>
    scoped ? apartmentPath(value, ':scopeId') : value;
  return (
    <>
      <Route element={<ManagementShell />}>
        <Route path={path('/dashboard')} element={<DashboardPage />} />
        <Route
          path={path('/apartments')}
          element={scoped ? <CurrentRoomsPage /> : <ApartmentsPage />}
        />
        <Route path={path('/leases')} element={<LeasesPage />} />
        <Route path={path('/bills')} element={<BillsPage />} />

        {scoped ? (
          <>
            <Route
              path="/a/:scopeId"
              element={<Navigate to="dashboard" replace />}
            />
            <Route
              path="/a/:scopeId/manage"
              element={<Navigate to="../dashboard" relative="path" replace />}
            />
            <Route
              path={path('/rooms/pricing')}
              element={<Navigate to="../batch" relative="path" replace />}
            />
          </>
        ) : (
          <>
            <Route path="/rooms/all" element={<RoomDirectoryPage />} />
            <Route path="/more" element={<MyPage />} />
            <Route
              path="/apartments/:propertyId/dashboard"
              element={<PropertyDashboardPage />}
            />
            <Route
              path="/apartments/:propertyId/rooms"
              element={<CurrentRoomsPage />}
            />
            <Route
              path="/apartments/:propertyId/leases"
              element={<LeasesPage />}
            />
            <Route
              path="/apartments/:propertyId/bills"
              element={<BillsPage />}
            />

            <Route
              path="/apartments/add/new"
              element={<ApartmentCreatePage />}
            />
            <Route
              path="/apartments/add/operating"
              element={<MigrationImportPage onboarding />}
            />
            <Route path="/settings/password" element={<ChangePasswordPage />} />
            <Route
              path="/settings/import-model"
              element={<ImportModelPage />}
            />
          </>
        )}
        <Route
          path={path('/leases/:id/checkout')}
          element={<CheckoutWorkflowPage />}
        />
        <Route
          path={path('/leases/transfer')}
          element={<LeaseTransferPage />}
        />
        <Route
          path={path('/leases/:id/collect')}
          element={<LeaseCollectionRoute />}
        />
        <Route
          path={path('/work-orders/new')}
          element={<WorkOrderCreatePage />}
        />
        <Route
          path={path('/meter-readings/new')}
          element={<RecordReadingPage />}
        />
        <Route path={path('/expenses')} element={<ExpensesPage />} />
        <Route path={path('/payments')} element={<FlowsPage />} />
        <Route path={path('/deposits')} element={<DepositsPage />} />
        <Route path={path('/meter-readings')} element={<MeterReadingsPage />} />
        <Route path={path('/checkouts')} element={<CheckoutsPage />} />
        <Route path={path('/bookings')} element={<BookingsPage />} />
        <Route
          path={path('/bookings/collect')}
          element={<BusinessCollectionPage purpose="booking" />}
        />
        <Route path={path('/work-orders')} element={<WorkOrdersPage />} />
        <Route path={path('/checkouts/:id')} element={<CheckoutPage />} />
        <Route
          path={path('/imports/migration')}
          element={<MigrationImportPage />}
        />
        <Route
          path={path('/apartment-operations')}
          element={<ApartmentOperationsPage />}
        />
        <Route
          path={path('/bills/:statementId')}
          element={<BillDetailPage />}
        />
        <Route path={path('/master-leases')} element={<MasterLeasesPage />} />
        <Route
          path={path('/master-leases/:id')}
          element={<MasterLeasePage />}
        />
        <Route
          path={path('/imports/migration/:batchId/:editSheet?/:editRow?')}
          element={<MigrationBatchPage />}
        />
        <Route
          path={path('/apartments/:propertyId')}
          element={<ApartmentDetailPage />}
        />
        <Route
          path={path('/apartments/:propertyId/rooms/batch')}
          element={<BatchRoomsPage />}
        />
        <Route
          path={path('/apartments/:propertyId/contracts/new')}
          element={<MasterLeaseCreatePage />}
        />
        <Route path={path('/rooms')} element={<RoomOverviewPage />} />
        <Route
          path={path('/rooms/:id/lease/new')}
          element={<LeaseCreatePage />}
        />
        <Route path={path('/rooms/:id')} element={<RoomDetailPage />} />
        <Route path={path('/leases/:id')} element={<LeaseDetailPage />} />
        <Route path={path('/settings/fee-types')} element={<FeeTypesPage />} />
        <Route path={path('/people')} element={<PeoplePage />} />
        <Route
          path={path('/settings/team')}
          element={
            scoped ? <ApartmentManagementPage section="team" /> : <TeamPage />
          }
        />
        <Route
          path={path('/settings/system')}
          element={
            scoped ? (
              <ApartmentManagementPage section="settings" />
            ) : (
              <SystemSettingsPage />
            )
          }
        />
      </Route>
    </>
  );
}

/** 手机与桌面共用的业务路由入口。 */
export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter
        useTransitions={false}
        basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}
      >
        <MobileScrollIndicator />
        <AuthProvider>
          <SetupGate>
            <DetailRouteTransitions>
              <Route path="/setup" element={<SetupPage />} />
              <Route index element={<Navigate to="/apartments" replace />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/activate" element={<ActivatePage />} />
              <Route element={<RequireAuth />}>
                <Route
                  path="/my-apartments"
                  element={<ApartmentsAccessPage />}
                />
                <Route path="/account" element={<AccountPage />} />
                <Route path="/platform" element={<PlatformPage />} />
                <Route path="/my-apartments/new" element={<ProvisionPage />} />
                <Route
                  path="/my-apartments/invitations"
                  element={<InvitationsPage />}
                />
                <Route
                  path="/account/password"
                  element={<ChangePasswordPage />}
                />
                <Route path="/platform/model" element={<ImportModelPage />} />
                <Route
                  path="/platform/accounts"
                  element={<PlatformPage section="accounts" />}
                />
                <Route
                  path="/platform/apartments"
                  element={<PlatformPage section="apartments" />}
                />
                <Route
                  path="/platform/audit"
                  element={<PlatformPage section="audit" />}
                />
                {businessRoutes(false)}
                {businessRoutes(true)}
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </DetailRouteTransitions>
          </SetupGate>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
