import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { App as AntdApp, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import {
  AuthProvider,
  RequireAuth,
  RequireSystemRole,
} from './auth/AuthContext';
import AdminLayout from './layouts/AdminLayout';
import SystemLayout from './layouts/SystemLayout';
import LoginPage from './pages/LoginPage';
import OrgSelectPage from './pages/OrgSelectPage';
import DashboardPage from './pages/DashboardPage';
import ApartmentListPage from './pages/apartments/ApartmentListPage';
import ApartmentDetailPage from './pages/apartments/ApartmentDetailPage';
import LandlordListPage from './pages/landlords/LandlordListPage';
import MasterLeaseListPage from './pages/master-leases/MasterLeaseListPage';
import MasterLeaseDetailPage from './pages/master-leases/MasterLeaseDetailPage';
import TenantListPage from './pages/tenants/TenantListPage';
import LeaseListPage from './pages/leases/LeaseListPage';
import LeaseDetailPage from './pages/leases/LeaseDetailPage';
import BillListPage from './pages/bills/BillListPage';
import MeterReadingPage from './pages/meter-readings/MeterReadingPage';
import ExpenseListPage from './pages/expenses/ExpenseListPage';
import PaymentListPage from './pages/payments/PaymentListPage';
import DisbursementListPage from './pages/disbursements/DisbursementListPage';
import OrganizationPage from './pages/organization/OrganizationPage';
import MasterMeterReadingPage from './pages/master-meter-readings/MasterMeterReadingPage';
import DepositLedgerPage from './pages/deposits/DepositLedgerPage';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import OrganizationsPage from './pages/admin/OrganizationsPage';
import OrganizationDetailPage from './pages/admin/OrganizationDetailPage';
import UsersPage from './pages/admin/UsersPage';
import PresetRolesPage from './pages/admin/PresetRolesPage';
import PlansPage from './pages/admin/PlansPage';
import ConfigsPage from './pages/admin/ConfigsPage';

dayjs.locale('zh-cn');

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <BrowserRouter>
            <AuthProvider>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/select-org" element={<OrgSelectPage />} />
                <Route element={<RequireAuth />}>
                  <Route element={<RequireSystemRole />}>
                    <Route element={<SystemLayout />}>
                      <Route path="/admin" element={<AdminDashboardPage />} />
                      <Route
                        path="/admin/organizations"
                        element={<OrganizationsPage />}
                      />
                      <Route
                        path="/admin/organizations/:id"
                        element={<OrganizationDetailPage />}
                      />
                      <Route path="/admin/users" element={<UsersPage />} />
                      <Route
                        path="/admin/preset-roles"
                        element={<PresetRolesPage />}
                      />
                      <Route path="/admin/plans" element={<PlansPage />} />
                      <Route path="/admin/configs" element={<ConfigsPage />} />
                    </Route>
                  </Route>
                  <Route element={<AdminLayout />}>
                    <Route path="/" element={<DashboardPage />} />
                    <Route path="/apartments" element={<ApartmentListPage />} />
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
                    <Route path="/leases/:id" element={<LeaseDetailPage />} />
                    <Route path="/bills" element={<BillListPage />} />
                    <Route path="/payments" element={<PaymentListPage />} />
                    <Route
                      path="/meter-readings"
                      element={<MeterReadingPage />}
                    />
                    <Route path="/expenses" element={<ExpenseListPage />} />
                    <Route
                      path="/disbursements"
                      element={<DisbursementListPage />}
                    />
                    <Route
                      path="/master-meter-readings"
                      element={<MasterMeterReadingPage />}
                    />
                    <Route path="/deposits" element={<DepositLedgerPage />} />
                    <Route
                      path="/organization"
                      element={<OrganizationPage />}
                    />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Route>
                </Route>
              </Routes>
            </AuthProvider>
          </BrowserRouter>
        </AntdApp>
      </ConfigProvider>
    </QueryClientProvider>
  );
}
