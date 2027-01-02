import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Drawer, FeedbackProvider } from '@rental-hub/ui';
import { MemoryRouter } from 'react-router-dom';
import { scopeBinding } from '../../../packages/api-client/src/custom-instance';
import { TaskScope } from '../src/auth/useScope';
import { DeleteRecord } from '../src/components/business/DeleteRecord';
import { PaymentActions } from '../src/pages/bills/PaymentActions';
import { Paid } from '../src/pages/expenses/Paid';
import Collection from '../src/pages/bills/Collection';
import '../src/global.css';
localStorage.setItem('token', 'fixture');
const row = {
  apartmentId: 'a',
  roomNo: '302',
  dueDate: '2027-01-12',
  id: 'one',
  ref: '第一单',
  leaseId: 'lease',
  collectibleAmount: 60,
  paidAmount: 0,
  totalAmount: 60,
};
const scope = {
  apartments: [
    {
      apartmentId: 'a',
      name: '测试栋',
      permissions:
        location.search === '?viewer'
          ? []
          : ['data:purge', 'payment:refund', 'disbursement:correct'],
    },
  ],
  queryKey: ['test'],
  enter: async () => ({
    request: scopeBinding(() => true).request({
      apartmentId: 'a',
      token: 'fixture',
      membershipId: 'm',
      memberVersion: 1,
      accessVersion: 1,
    }),
  }),
};
createRoot(document.getElementById('root')).render(
  <MemoryRouter>
    <QueryClientProvider client={new QueryClient()}>
      <TaskScope value={scope}>
        <FeedbackProvider>
          <Drawer title="测试" onClose={() => {}}>
            {location.search === '?history' ? (
              <>
                <PaymentActions
                  id="a"
                  row={{ id: 'in', amount: 180, method: 'CASH' }}
                  readOnly
                />
                <Paid
                  id="a"
                  row={{
                    id: 'out',
                    amount: 120,
                    paidAt: '2027-01-01',
                    method: 'CASH',
                  }}
                  detail
                />
              </>
            ) : (
              <>
                <DeleteRecord
                  title="删除租约"
                  apartmentId="a"
                  subject="302"
                  target="lease"
                  impact="清除关联账务"
                  remove={async () => {
                    document.title = 'written';
                  }}
                />
                <Collection
                  row={row}
                  priorities={
                    location.search === '?multi'
                      ? [
                          row,
                          { id: 'two', ref: '第二单', collectibleAmount: 100 },
                        ]
                      : undefined
                  }
                />
              </>
            )}
          </Drawer>
        </FeedbackProvider>
      </TaskScope>
    </QueryClientProvider>
  </MemoryRouter>,
);
