import '../src/global.css';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../src/auth/AuthContext';
import BillRefundPopup from '../src/pages/bills/detail/BillRefundPopup';
import CheckoutPaymentForm from '../src/pages/checkouts/settlement/CheckoutPaymentForm';
import LeaseCorrectionPopup from '../src/pages/leases/detail/info/LeaseCorrectionPopup';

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
        {location.pathname === '/refund' && (
          <BillRefundPopup bill={bill} visible onClose={close} />
        )}
        {location.pathname === '/settle' && (
          <CheckoutPaymentForm
            leaseId="lease"
            net={net}
            data={{}}
            onBack={close}
            onComplete={close}
          />
        )}
        {location.pathname === '/correct' && (
          <LeaseCorrectionPopup
            id="lease"
            transition={{ visible: true }}
            onClose={close}
          />
        )}
      </AuthProvider>
    </BrowserRouter>
  </QueryClientProvider>,
);
