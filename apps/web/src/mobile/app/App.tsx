import {
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toast } from 'antd-mobile';
import type { ReactNode } from 'react';
import { ApiError } from '@rental-hub/api-client';
import { AuthProvider, RequireAuth } from '../auth/AuthContext';
import { SetupGate } from '../auth/AuthPages';
import { PermissionGate, PERMISSIONS } from '../auth/permissions';
import LoginPage from '../auth/LoginPage';
import SetupPage from '../auth/SetupPage';
import { errorMessage } from '../lib/format';
import { RentalDataProvider } from '../data/RentalDataContext';
import AppShell from '../components/AppShell';
import AppErrorBoundary from '../components/AppErrorBoundary';
import HomePage from '../features/home/HomePage';
import ApartmentsPage from '../features/apartments/ApartmentsPage';
import ApartmentDetailPage from '../features/apartments/ApartmentDetailPage';
import AddApartmentPage from '../features/apartments/AddApartmentPage';
import RoomsPage from '../features/apartments/RoomsPage';
import RoomDetailPage from '../features/apartments/RoomDetailPage';
import LeasesPage from '../features/leases/LeasesPage';
import LeaseCreatePage from '../features/leases/LeaseCreatePage';
import LeaseDetailPage from '../features/leases/LeaseDetailPage';
import BillsPage from '../features/bills/BillsPage';
import BillDetailPage from '../features/bills/BillDetailPage';
import TasksPage from '../features/tasks/TasksPage';
import MinePage from '../features/mine/MinePage';
import ExpensesPage from '../features/expenses/ExpensesPage';
import InvestmentFormPage from '../features/investments/InvestmentFormPage';
import InvestmentDetailPage from '../features/investments/InvestmentDetailPage';
import InvestmentComparePage from '../features/investments/InvestmentComparePage';
import ImportBatchPage from '../features/imports/ImportBatchPage';
import {
  CheckoutsPage,
  CheckoutDetailPage,
  ContactsPage,
  FinancePage,
  ImportsPage,
  InvestmentsPage,
  MasterLeaseDetailPage,
  MasterLeasesPage,
  MeterReadingsPage,
  SettingsPage,
  TeamPage,
  WorkOrdersPage,
} from '../features/modules/ModulePages';
import '../styles.css';
import '../design.css';

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError(error) {
      if (!(error instanceof ApiError && error.status === 401))
        Toast.show(errorMessage(error));
    },
  }),
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});
const routerBasename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';
const guarded = (permission: string | string[], element: ReactNode) => (
  <PermissionGate permission={permission}>{element}</PermissionGate>
);

/** 应用路由与各领域访问权限，保留改造前深链的兼容入口。 */
export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={routerBasename}>
        <AuthProvider>
          <SetupGate>
            <AppErrorBoundary>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/setup" element={<SetupPage />} />
                <Route element={<RequireAuth />}>
                  <Route
                    element={
                      <RentalDataProvider>
                        <AppShell />
                      </RentalDataProvider>
                    }
                  >
                    <Route path="/" element={<HomePage />} />
                    <Route
                      path="/apartments"
                      element={guarded(
                        PERMISSIONS.apartmentView,
                        <ApartmentsPage />,
                      )}
                    />
                    <Route
                      path="/apartments/new"
                      element={guarded(
                        PERMISSIONS.apartmentManage,
                        <AddApartmentPage />,
                      )}
                    />
                    <Route
                      path="/apartments/:apartmentId/rooms"
                      element={guarded(
                        PERMISSIONS.apartmentView,
                        <RoomsPage />,
                      )}
                    />
                    <Route
                      path="/rooms/:id"
                      element={guarded(
                        PERMISSIONS.roomView,
                        <RoomDetailPage />,
                      )}
                    />
                    <Route
                      path="/apartments/:id"
                      element={guarded(
                        PERMISSIONS.apartmentView,
                        <ApartmentDetailPage />,
                      )}
                    />
                    <Route
                      path="/leases"
                      element={guarded(PERMISSIONS.leaseView, <LeasesPage />)}
                    />
                    <Route
                      path="/leases/new"
                      element={guarded(
                        PERMISSIONS.leaseManage,
                        <LeaseCreatePage />,
                      )}
                    />
                    <Route
                      path="/leases/:id"
                      element={guarded(
                        PERMISSIONS.leaseView,
                        <LeaseDetailPage />,
                      )}
                    />
                    <Route
                      path="/bills"
                      element={guarded(PERMISSIONS.billView, <BillsPage />)}
                    />
                    <Route
                      path="/bills/:id"
                      element={guarded(
                        PERMISSIONS.billView,
                        <BillDetailPage />,
                      )}
                    />
                    <Route path="/tasks" element={<TasksPage />} />
                    <Route path="/mine" element={<MinePage />} />
                    <Route
                      path="/meter-readings"
                      element={guarded(
                        PERMISSIONS.billView,
                        <MeterReadingsPage />,
                      )}
                    />
                    <Route
                      path="/work-orders"
                      element={guarded(
                        PERMISSIONS.workOrderView,
                        <WorkOrdersPage />,
                      )}
                    />
                    <Route
                      path="/checkouts"
                      element={guarded(
                        PERMISSIONS.leaseView,
                        <CheckoutsPage />,
                      )}
                    />
                    <Route
                      path="/checkouts/:id"
                      element={guarded(
                        PERMISSIONS.leaseView,
                        <CheckoutDetailPage />,
                      )}
                    />
                    <Route
                      path="/master-leases"
                      element={guarded(
                        PERMISSIONS.masterLeaseView,
                        <MasterLeasesPage />,
                      )}
                    />
                    <Route
                      path="/master-leases/:id"
                      element={guarded(
                        PERMISSIONS.masterLeaseView,
                        <MasterLeaseDetailPage />,
                      )}
                    />
                    <Route
                      path="/contacts"
                      element={guarded(
                        [PERMISSIONS.leaseView, PERMISSIONS.landlordView],
                        <ContactsPage />,
                      )}
                    />
                    <Route
                      path="/finance"
                      element={guarded(PERMISSIONS.ledgerView, <FinancePage />)}
                    />
                    <Route
                      path="/payments"
                      element={<Navigate to="/finance" replace />}
                    />
                    <Route
                      path="/disbursements"
                      element={<Navigate to="/finance" replace />}
                    />
                    <Route
                      path="/expenses"
                      element={guarded(
                        PERMISSIONS.expenseView,
                        <ExpensesPage />,
                      )}
                    />
                    <Route
                      path="/investments"
                      element={guarded(
                        PERMISSIONS.investmentView,
                        <InvestmentsPage />,
                      )}
                    />
                    <Route
                      path="/investments/new"
                      element={guarded(
                        PERMISSIONS.investmentManage,
                        <InvestmentFormPage />,
                      )}
                    />
                    <Route
                      path="/investments/compare"
                      element={guarded(
                        PERMISSIONS.investmentView,
                        <InvestmentComparePage />,
                      )}
                    />
                    <Route
                      path="/investments/:id"
                      element={guarded(
                        PERMISSIONS.investmentView,
                        <InvestmentDetailPage />,
                      )}
                    />
                    <Route
                      path="/investments/:id/edit"
                      element={guarded(
                        PERMISSIONS.investmentManage,
                        <InvestmentFormPage />,
                      )}
                    />
                    <Route
                      path="/imports"
                      element={guarded(
                        PERMISSIONS.importManage,
                        <ImportsPage />,
                      )}
                    />
                    <Route
                      path="/imports/migration"
                      element={<Navigate to="/imports" replace />}
                    />
                    <Route
                      path="/imports/migration/batches/:batchId"
                      element={guarded(
                        PERMISSIONS.importManage,
                        <ImportBatchPage />,
                      )}
                    />
                    <Route
                      path="/imports/batches/:batchId"
                      element={guarded(
                        PERMISSIONS.importManage,
                        <ImportBatchPage />,
                      )}
                    />
                    <Route
                      path="/team"
                      element={guarded(
                        [PERMISSIONS.userManage, PERMISSIONS.roleManage],
                        <TeamPage />,
                      )}
                    />
                    <Route
                      path="/organization"
                      element={<Navigate to="/team" replace />}
                    />
                    <Route
                      path="/settings"
                      element={guarded(
                        [PERMISSIONS.depositView, PERMISSIONS.leaseView],
                        <SettingsPage />,
                      )}
                    />
                    <Route
                      path="/deposits"
                      element={<Navigate to="/settings" replace />}
                    />
                  </Route>
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AppErrorBoundary>
          </SetupGate>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
