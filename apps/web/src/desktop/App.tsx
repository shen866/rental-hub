import {
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { App as AntdApp, ConfigProvider } from 'antd';
import { useEffect } from 'react';
import zhCN from 'antd/locale/zh_CN';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import { AuthProvider, RequireAuth } from './auth/AuthContext';
import { SetupGate } from './auth/SetupGate';
import { notifyError, setMessageInstance } from './lib/http';
import AdminLayout from './layouts/AdminLayout';
import LoginPage from './pages/LoginPage';
import SetupPage from './pages/SetupPage';
import DashboardPage from './pages/dashboard/DashboardPage';
import ApartmentListPage from './pages/apartments/ApartmentListPage';
import ApartmentDetailPage from './pages/apartments/ApartmentDetailPage';
import LandlordListPage from './pages/landlords/LandlordListPage';
import BookingListPage from './pages/bookings/BookingListPage';
import MasterLeaseListPage from './pages/master-leases/MasterLeaseListPage';
import MasterLeaseDetailPage from './pages/master-leases/MasterLeaseDetailPage';
import TenantListPage from './pages/tenants/TenantListPage';
import LeaseListPage from './pages/leases/LeaseListPage';
import LeaseDetailPage from './pages/leases/LeaseDetailPage';
import CreateLeasePage from './pages/leases/CreateLeasePage';
import CheckoutListPage from './pages/checkouts/CheckoutListPage';
import CheckoutDetailPage from './pages/checkouts/CheckoutDetailPage';
import BillDetailPage from './pages/bills/BillDetailPage';
import BillingWorkspacePage from './pages/bills/BillingWorkspacePage';
import MeterReadingTasksPage from './pages/meter-readings/MeterReadingTasksPage';
import ExpenseListPage from './pages/expenses/ExpenseListPage';
import FlowListPage from './pages/flows/FlowListPage';
import OrganizationPage from './pages/organization/OrganizationPage';
import ImportMigrationPage from './pages/imports/ImportMigrationPage';
import ImportMigrationConfirmPage from './pages/imports/ImportMigrationConfirmPage';
import DepositLedgerPage from './pages/deposits/DepositLedgerPage';
import WorkOrderListPage from './pages/work-orders/WorkOrderListPage';
import InvestmentListPage from './pages/investments/InvestmentListPage';
import './index.css';

dayjs.locale('zh-cn');

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      if ((query.meta as { silentError?: boolean } | undefined)?.silentError) {
        return;
      }
      notifyError(error);
    },
  }),
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

/** 在 AntdApp 上下文内捕获 message 实例，注入 http 模块供 QueryClient 全局错误处理使用。 */
function GlobalMessageBridge() {
  const { message } = AntdApp.useApp();
  useEffect(() => {
    setMessageInstance(message);
  }, [message]);
  return null;
}

/** 桌面应用入口与业务路由。 */
export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider locale={zhCN} button={{ autoInsertSpace: false }}>
        <AntdApp>
          <GlobalMessageBridge />
          <BrowserRouter
            basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}
          >
            <AuthProvider>
              <SetupGate>
                <Routes>
                  <Route path="/setup" element={<SetupPage />} />
                  <Route path="/login" element={<LoginPage />} />
                  <Route element={<RequireAuth />}>
                    <Route element={<AdminLayout />}>
                      <Route path="/" element={<DashboardPage />} />
                      <Route
                        path="/apartments"
                        element={<ApartmentListPage />}
                      />
                      <Route
                        path="/apartments/:id"
                        element={<ApartmentDetailPage />}
                      />
                      <Route path="/landlords" element={<LandlordListPage />} />
                      <Route
                        path="/master-leases"
                        element={<MasterLeaseListPage />}
                      />
                      <Route
                        path="/master-leases/:id"
                        element={<MasterLeaseDetailPage />}
                      />
                      <Route path="/tenants" element={<TenantListPage />} />
                      <Route path="/leases" element={<LeaseListPage />} />
                      <Route path="/bookings" element={<BookingListPage />} />
                      <Route path="/leases/new" element={<CreateLeasePage />} />
                      <Route path="/leases/:id" element={<LeaseDetailPage />} />
                      <Route path="/checkouts" element={<CheckoutListPage />} />
                      <Route
                        path="/checkouts/:id"
                        element={<CheckoutDetailPage />}
                      />
                      <Route path="/bills" element={<BillingWorkspacePage />} />
                      <Route path="/bills/:id" element={<BillDetailPage />} />
                      <Route path="/payments" element={<FlowListPage />} />
                      <Route
                        path="/meter-readings"
                        element={<MeterReadingTasksPage />}
                      />
                      <Route path="/expenses" element={<ExpenseListPage />} />
                      <Route
                        path="/work-orders"
                        element={<WorkOrderListPage />}
                      />
                      <Route
                        path="/investments"
                        element={<InvestmentListPage />}
                      />
                      <Route
                        path="/disbursements"
                        element={
                          <Navigate to="/payments?tab=disbursements" replace />
                        }
                      />
                      <Route path="/deposits" element={<DepositLedgerPage />} />
                      <Route
                        path="/organization"
                        element={<OrganizationPage />}
                      />
                      <Route
                        path="/imports/migration"
                        element={<ImportMigrationPage />}
                      />
                      <Route
                        path="/imports/migration/batches/:batchId"
                        element={<ImportMigrationConfirmPage />}
                      />
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Route>
                  </Route>
                </Routes>
              </SetupGate>
            </AuthProvider>
          </BrowserRouter>
        </AntdApp>
      </ConfigProvider>
    </QueryClientProvider>
  );
}
