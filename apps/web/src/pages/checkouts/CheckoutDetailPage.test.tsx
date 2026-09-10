import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import {
  useBillsControllerGetById,
  useCheckoutsControllerGetById,
} from '@rental-hub/api-client';
import { daysAgo, makeBill, makeLease } from '../../test/factories';
import {
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import CheckoutDetailPage from './CheckoutDetailPage';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return {
    ...actual,
    useCheckoutsControllerGetById: vi.fn(),
    useBillsControllerGetById: vi.fn(),
  };
});

/** 已结算、结算账单待补收（净额 > 0）且周期账单有未收的租客侧退房 fixture */
function makeSettledCheckout() {
  return {
    id: 'co-1',
    leaseId: 'lease-1',
    masterLeaseId: null,
    status: 'SETTLED',
    inspectionNote: null,
    damageDeduction: 0,
    terminateDate: daysAgo(3),
    finalWaterReading: 120,
    finalPowerReading: 340,
    settlementBillId: 'bill-settle',
    lease: makeLease(),
    masterLease: null,
    settlement: {
      status: 'SETTLED',
      unpaidAmount: 800,
      utilityAmount: 60,
      damageAmount: 0,
      depositAppliedAmount: 0,
      depositReturnedAmount: 2000,
      outstandingAmount: 0,
      isEarly: false,
      rentSettlementMode: 'MONTHLY',
      terminationReason: 'MUTUAL',
      createdAt: daysAgo(3),
    },
    createdAt: daysAgo(10),
    updatedAt: daysAgo(3),
  };
}

/** 跳转目标探测：展示当前路径与查询串 */
function LocationProbe() {
  const location = useLocation();
  return (
    <div data-testid="location-probe">{`${location.pathname}${location.search}`}</div>
  );
}

const checkoutQuery = createQueryMock<unknown>(null);
const billQuery = createQueryMock<unknown>(null);

function setupPage() {
  checkoutQuery.hook.mockImplementation(() => ({
    data: { data: makeSettledCheckout() },
    isLoading: false,
    isSuccess: true,
    refetch: checkoutQuery.refetch,
  }));
  billQuery.hook.mockImplementation(() => ({
    data: { data: makeBill({ id: 'bill-settle', totalAmount: 300 }) },
    isLoading: false,
    isSuccess: true,
    refetch: billQuery.refetch,
  }));
  renderWithProviders(
    <Routes>
      <Route path="/checkouts/:id" element={<CheckoutDetailPage />} />
      <Route path="/bills" element={<LocationProbe />} />
    </Routes>,
    { route: '/checkouts/co-1' },
  );
}

beforeEach(() => {
  mockHook(useCheckoutsControllerGetById, checkoutQuery.hook);
  mockHook(useBillsControllerGetById, billQuery.hook);
});

describe('CheckoutDetailPage 待补收跳转', () => {
  it('结算净额 > 0 时提示待补收并提供「去收款」，跳转到该租约的待收账单', async () => {
    setupPage();

    // 结算轧差单与周期未收两处都提供跳转
    expect(
      screen.getByText('结算账单待补收 300.00 元，可到账单列表收款'),
    ).toBeInTheDocument();
    const collectButtons = screen.getAllByRole('button', { name: '去收款' });
    expect(collectButtons).toHaveLength(2);

    await userEvent.click(collectButtons[0]);
    expect(screen.getByTestId('location-probe')).toHaveTextContent(
      '/bills?collect=1&leaseId=lease-1',
    );
  });
});
