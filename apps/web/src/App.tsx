import MasterLeasesPage from './pages/master-leases/MasterLeasesPage';
import PeoplePage from './pages/people/PeoplePage';
import RecordReadingPage from './pages/meter-readings/new/RecordReadingPage';
import WorkOrderCreatePage from './pages/work-orders/new/WorkOrderCreatePage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import NotFoundPage from './pages/NotFoundPage';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, RequireAuth } from './auth/AuthContext';
import RegisterPage from './auth/RegisterPage';
import AccountHome from './auth/AccountHome';
import PlatformDashboardPage from './pages/access/PlatformDashboardPage';
import LoginPage from './auth/LoginPage';
import ManagementShell from './components/ManagementShell/ManagementShell';
import MobileRouteOutlet from './components/MobileRouteOutlet/MobileRouteOutlet';
import MobileScrollIndicator from './components/MobileScrollIndicator';
import ScrollOnPush from './components/ScrollOnPush';
import DashboardPage from './pages/dashboard/DashboardPage';
import ApartmentOperationsPage from './pages/ledger/ApartmentOperationsPage';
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
import FeeTypesPage from './pages/settings/fee-types/FeeTypesPage';
import SmsSettingsPage from './pages/access/SmsSettingsPage';
import ImportModelPage from './pages/settings/system/ImportModelPage';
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
import PhoneBinding from './auth/PhoneBinding';
import { apartmentPath } from './lib/businessRoutes';
import ApartmentManagementPage from './pages/access/ApartmentManagementPage';
import CurrentRoomsPage from './pages/apartments/CurrentRoomsPage';
import InvitationsPage from './pages/access/InvitationsPage';
import ProvisionPage from './pages/access/ProvisionPage';
import AccountPage from './pages/access/AccountPage';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

/** 按公寓注册工作台和下钻页面，公寓身份由上层守卫校验。 */
function businessRoutes() {
  const path = (value: string) => apartmentPath(value, ':scopeId');
  return (
    <>
      <Route element={<ManagementShell />}>
        <Route path={path('/dashboard')} element={<DashboardPage />} />
        <Route path={path('/apartments')} element={<CurrentRoomsPage />} />
        <Route path={path('/leases')} element={<LeasesPage />} />
        <Route path={path('/bills')} element={<BillsPage />} />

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
          path={path('/apartments/:scopeId')}
          element={<ApartmentDetailPage />}
        />
        <Route
          path={path('/apartments/:scopeId/rooms/batch')}
          element={<BatchRoomsPage />}
        />
        <Route
          path={path('/apartments/:scopeId/contracts/new')}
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
          element={<ApartmentManagementPage section="team" />}
        />
        <Route
          path={path('/settings/system')}
          element={<ApartmentManagementPage section="settings" />}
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
        <ScrollOnPush />
        <AuthProvider>
          <SetupGate>
            <Routes>
              <Route path="/setup" element={<SetupPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />

              <Route element={<RequireAuth />}>
                <Route
                  element={
                    <MobileRouteOutlet
                      key="account"
                      primaryPaths={['/', '/my-apartments']}
                    />
                  }
                >
                  <Route index element={<AccountHome />} />
                  <Route
                    path="/my-apartments"
                    element={<ApartmentsAccessPage />}
                  />
                  <Route path="/account/phone" element={<PhoneBinding />} />
                  <Route path="/account" element={<AccountPage />} />
                  <Route
                    path="/my-apartments/new"
                    element={<ProvisionPage />}
                  />
                  <Route
                    path="/my-apartments/invitations"
                    element={<InvitationsPage />}
                  />
                  <Route
                    path="/account/password"
                    element={<ChangePasswordPage />}
                  />
                </Route>
                <Route
                  element={
                    <MobileRouteOutlet
                      key="platform"
                      primaryPaths={['/platform']}
                    />
                  }
                >
                  <Route path="/platform" element={<PlatformDashboardPage />} />
                  <Route
                    path="/platform/roles"
                    element={<PlatformPage section="roles" />}
                  />
                  <Route
                    path="/platform/quotas"
                    element={<PlatformPage section="quotas" />}
                  />
                  <Route path="/platform/sms" element={<SmsSettingsPage />} />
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
                </Route>

                {businessRoutes()}
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </SetupGate>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
