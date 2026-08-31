import {
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { App as AntdApp, ConfigProvider, theme } from 'antd';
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
import MasterLeaseListPage from './pages/master-leases/MasterLeaseListPage';
import MasterLeaseDetailPage from './pages/master-leases/MasterLeaseDetailPage';
import TenantListPage from './pages/tenants/TenantListPage';
import LeaseListPage from './pages/leases/LeaseListPage';
import LeaseDetailPage from './pages/leases/LeaseDetailPage';
import CheckoutListPage from './pages/checkouts/CheckoutListPage';
import CheckoutDetailPage from './pages/checkouts/CheckoutDetailPage';
import BillListPage from './pages/bills/BillListPage';
import MeterReadingPage from './pages/meter-readings/MeterReadingPage';
import ExpenseListPage from './pages/expenses/ExpenseListPage';
import PaymentListPage from './pages/payments/PaymentListPage';
import DisbursementListPage from './pages/disbursements/DisbursementListPage';
import OrganizationPage from './pages/organization/OrganizationPage';
import MasterMeterReadingPage from './pages/master-meter-readings/MasterMeterReadingPage';
import ImportHistoryPage from './pages/imports/ImportHistoryPage';
import DepositLedgerPage from './pages/deposits/DepositLedgerPage';

dayjs.locale('zh-cn');

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: notifyError }),
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

/** 原型设计令牌：作为 Ant Design 5.x 的 algorithm + token 基础（与 index.css 中的 :root 变量一致）。 */
const UX_TOKENS = {
  colorPrimary: '#4f46e5',
  colorInfo: '#4f46e5',
  colorSuccess: '#16a34a',
  colorWarning: '#d97706',
  colorError: '#dc2626',
  colorTextBase: '#111827',
  colorTextSecondary: '#4b5563',
  colorTextTertiary: '#9ca3af',
  colorBorder: '#e5e7eb',
  colorBorderSecondary: '#d1d5db',
  colorBgLayout: '#f4f5f7',
  colorBgContainer: '#ffffff',
  colorBgElevated: '#ffffff',
  colorPrimaryBg: '#eef2ff',
  colorPrimaryBorder: '#c7d2fe',
  colorSuccessBg: '#f0fdf4',
  colorSuccessBorder: '#bbf7d0',
  colorWarningBg: '#fffbeb',
  colorWarningBorder: '#fde68a',
  colorErrorBg: '#fef2f2',
  colorErrorBorder: '#fecaca',
  colorInfoBg: '#f0f9ff',
  colorInfoBorder: '#bae6fd',
  borderRadius: 10,
  borderRadiusLG: 10,
  borderRadiusSM: 8,
  borderRadiusXS: 6,
  controlHeight: 34,
  controlHeightLG: 40,
  controlHeightSM: 28,
  fontSize: 14,
  fontSizeSM: 12.5,
  fontSizeLG: 16,
  fontSizeXL: 20,
  fontFamily:
    "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Segoe UI', Roboto, sans-serif",
  boxShadow: '0 1px 2px rgba(16,24,40,.06),0 1px 3px rgba(16,24,40,.08)',
  boxShadowSecondary: '0 8px 24px rgba(16,24,40,.14)',
  boxShadowTertiary:
    '0 1px 2px rgba(16,24,40,.06),0 1px 3px rgba(16,24,40,.08)',
  motion: true,
  motionDurationMid: '0.15s',
  motionDurationFast: '0.15s',
  wireframe: false,
};

/** 在 AntdApp 上下文内捕获 message 实例，注入 http 模块供 QueryClient 全局错误处理使用。 */
function GlobalMessageBridge() {
  const { message } = AntdApp.useApp();
  useEffect(() => {
    setMessageInstance(message);
  }, [message]);
  return null;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider
        locale={zhCN}
        button={{ autoInsertSpace: false }}
        theme={{
          algorithm: theme.defaultAlgorithm,
          token: UX_TOKENS,
          components: {
            Button: {
              controlHeight: 34,
              controlHeightSM: 28,
              controlHeightLG: 40,
              fontWeight: 500,
              primaryShadow: 'none',
              defaultShadow: 'none',
              dangerShadow: 'none',
            },
            Card: {
              headerBg: '#fff',
              borderRadiusLG: 10,
              boxShadowTertiary: UX_TOKENS.boxShadow,
            },
            Table: {
              headerBg: '#fafafa',
              headerColor: '#9ca3af',
              headerSplitColor: '#e5e7eb',
              rowHoverBg: '#f9fafb',
              borderColor: '#e5e7eb',
              cellPaddingBlock: 12,
              cellPaddingInline: 12,
            },
            Tag: {
              borderRadiusSM: 6,
              defaultBg: '#f3f4f6',
              defaultColor: '#4b5563',
            },
            Segmented: {
              trackBg: '#f1f5f9',
              itemSelectedBg: '#ffffff',
              itemHoverBg: '#f8fafc',
            },
            Menu: {
              darkItemBg: '#0f172a',
              darkSubMenuItemBg: '#1e293b',
              darkItemSelectedBg: '#4f46e5',
              darkItemHoverBg: '#1e293b',
              darkItemColor: '#cbd5e1',
              darkItemSelectedColor: '#ffffff',
            },
            Layout: {
              headerBg: '#ffffff',
              siderBg: '#0f172a',
              headerHeight: 56,
              headerPadding: '0 24px',
              bodyBg: '#f4f5f7',
              triggerBg: '#1e293b',
            },
            Modal: {
              titleFontSize: 16,
              titleLineHeight: 1.3,
              contentBg: '#ffffff',
            },
            Input: {
              activeBorderColor: '#4f46e5',
              hoverBorderColor: '#c7d2fe',
              activeShadow: '0 0 0 3px #eef2ff',
              controlHeight: 34,
            },
            Select: {
              activeBorderColor: '#4f46e5',
              hoverBorderColor: '#c7d2fe',
              optionSelectedBg: '#eef2ff',
              controlHeight: 34,
            },
            DatePicker: {
              activeBorderColor: '#4f46e5',
              hoverBorderColor: '#c7d2fe',
              cellActiveWithRangeBg: '#eef2ff',
              controlHeight: 34,
            },
            Alert: {
              borderRadiusLG: 8,
            },
            Steps: {
              colorPrimary: '#4f46e5',
            },
            Badge: {
              colorBorder: 'transparent',
            },
          },
        }}
      >
        <AntdApp>
          <GlobalMessageBridge />
          <BrowserRouter>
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
                      <Route path="/leases/:id" element={<LeaseDetailPage />} />
                      <Route path="/checkouts" element={<CheckoutListPage />} />
                      <Route
                        path="/checkouts/:id"
                        element={<CheckoutDetailPage />}
                      />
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
                      <Route
                        path="/imports/history"
                        element={<ImportHistoryPage />}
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
