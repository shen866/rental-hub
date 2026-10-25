import {
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toast } from 'antd-mobile';
import { ApiError } from '@rental-hub/api-client';
import { AuthProvider, RequireAuth } from '../auth/AuthContext';
import { SetupGate } from '../auth/AuthPages';
import LoginPage from '../auth/LoginPage';
import SetupPage from '../auth/SetupPage';
import { errorMessage } from '../lib/format';
import { RentalDataProvider } from '../data/RentalDataContext';
import AppShell from '../components/AppShell';
import HomePage from '../features/home/HomePage';
import ApartmentsPage from '../features/apartments/ApartmentsPage';
import ApartmentDetailPage from '../features/apartments/ApartmentDetailPage';
import LeasesPage from '../features/leases/LeasesPage';
import LeaseDetailPage from '../features/leases/LeaseDetailPage';
import BillsPage from '../features/bills/BillsPage';
import BillDetailPage from '../features/bills/BillDetailPage';
import MinePage from '../features/mine/MinePage';
import {
  CheckoutsPage,
  ContactsPage,
  FeatureMapPage,
  FinancePage,
  ImportsPage,
  InvestmentsPage,
  MasterLeasesPage,
  MeterReadingsPage,
  SettingsPage,
  TeamPage,
} from '../features/modules/ModulePages';

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError(error) {
      if (!(error instanceof ApiError && error.status === 401))
        Toast.show(errorMessage(error));
    },
  }),
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

// 路由基路径与 Vite base 保持一致：BASE_URL 形如 /rental-hub/，根路径时为 /
const routerBasename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={routerBasename}>
        <AuthProvider>
          <SetupGate>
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
                  <Route path="/apartments" element={<ApartmentsPage />} />
                  <Route
                    path="/apartments/:id"
                    element={<ApartmentDetailPage />}
                  />
                  <Route path="/leases" element={<LeasesPage />} />
                  <Route path="/leases/:id" element={<LeaseDetailPage />} />
                  <Route path="/bills" element={<BillsPage />} />
                  <Route path="/bills/:id" element={<BillDetailPage />} />
                  <Route path="/mine" element={<MinePage />} />
                  <Route
                    path="/meter-readings"
                    element={<MeterReadingsPage />}
                  />
                  <Route path="/checkouts" element={<CheckoutsPage />} />
                  <Route path="/master-leases" element={<MasterLeasesPage />} />
                  <Route path="/contacts" element={<ContactsPage />} />
                  <Route path="/finance" element={<FinancePage />} />
                  <Route path="/investments" element={<InvestmentsPage />} />
                  <Route path="/imports" element={<ImportsPage />} />
                  <Route path="/team" element={<TeamPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/features" element={<FeatureMapPage />} />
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
