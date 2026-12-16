import '../src/global.css';
import '../src/mobile-renderer';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, RequireAuth } from '../src/auth/AuthContext';
import BillRefundPopup from '../src/pages/bills/detail/BillRefundPopup';
import CheckoutPaymentForm from '../src/pages/checkouts/settlement/CheckoutPaymentForm';
import LeaseTransferForm from '../src/pages/leases/transfer/LeaseTransferForm';
import LeaseRentChange from '../src/pages/leases/detail/info/LeaseRentChange';
import LeaseTermsForm from '../src/pages/leases/detail/info/LeaseTermsForm';

const bill = {
  id: 'bill',
  source: 'RENT',
  totalAmount: 100,
  refundAvailable: 80,
  payments: [
    {
      id: 'reversed',
      amount: 100,
      reversedAt: '2026-01-01',
      refundableAmount: 100,
    },
    { id: 'original', amount: 100, refundableAmount: 45 },
  ],
};
const close = () => {};
const net = Number(new URLSearchParams(location.search).get('net'));
createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={new QueryClient()}>
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<RequireAuth />}>
            <Route
              path="/a/:scopeId/*"
              element={
                <>
                  {location.pathname.slice('/a/fixture'.length) ===
                    '/transfer' && (
                    <LeaseTransferForm
                      newStartDate="2026-06-15"
                      selectedRoomId="target"
                      lease={{
                        id: 'lease',
                        endDate: '2026-12-31',
                        autoRenew: true,
                        rentCycle: 'MONTHLY',
                        rentAmount: 1100,
                        waterUnitPrice: 3,
                        powerUnitPrice: 1,
                        paymentDay: 1,
                        depositAmount: 1000,
                        fees: [],
                      }}
                    />
                  )}
                  {location.pathname.slice('/a/fixture'.length) === '/fees' && (
                    <LeaseRentChange
                      lease={{
                        id: 'lease',
                        billingDates: ['2030-02-01', '2030-03-01'],
                        fees: [],
                      }}
                      transition={{ visible: true }}
                      onClose={close}
                    />
                  )}
                  {location.pathname.slice('/a/fixture'.length) ===
                    '/refund' && (
                    <BillRefundPopup bill={bill} visible onClose={close} />
                  )}
                  {location.pathname.slice('/a/fixture'.length) ===
                    '/settle' && (
                    <CheckoutPaymentForm
                      leaseId="lease"
                      net={net}
                      data={{}}
                      onBack={close}
                      onComplete={close}
                    />
                  )}
                  {['/edit', '/term', '/deposit'].includes(
                    location.pathname.slice(10),
                  ) && (
                    <LeaseTermsForm
                      mode={location.pathname.slice(11)}
                      lease={{
                        id: 'lease',
                        updatedAt: '2026-01-01T00:00:00.000Z',
                        startDate: '2030-01-01',
                        endDate: '2030-12-31',
                        fees: [],
                        deposits: [{ type: 'ROOM', paidAmount: 800 }],
                        autoRenew: true,
                        rentAmount: 1100,
                        depositAmount: 1000,
                        paymentDay: 1,
                        waterUnitPrice: 3,
                        powerUnitPrice: 1,
                      }}
                      transition={{ visible: true }}
                      onClose={close}
                    />
                  )}
                </>
              }
            />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  </QueryClientProvider>,
);
