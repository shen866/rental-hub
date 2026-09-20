import { screen, within } from '@testing-library/react';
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
      id: 'st-1',
      status: 'SETTLED',
      settlementNetAmount: 300,
      unpaidAmount: 800,
      utilityAmount: 60,
      damageAmount: 0,
      depositAppliedAmount: 0,
      depositReturnedAmount: 2000,
      outstandingAmount: 0,
      isEarly: false,
      rentSettlementMode: 'MONTHLY',
      terminationReason: 'MUTUAL',
      createdAt: daysAgo(0),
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

describe('CheckoutDetailPage 结算概览', () => {
  it('结算净额 > 0 时展示待补收，并提供「去收款」，跳转到该租约的待收账单', async () => {
    setupPage();

    // 概览：净额大数字 + 收付进度
    const overview = screen
      .getByText('结算净额')
      .closest('.ant-card') as HTMLElement;
    expect(within(overview).getByText(/300\.00/)).toBeInTheDocument();
    expect(within(overview).getByText('待补收')).toBeInTheDocument();

    // 概览与周期账单未收两处都提供去收款
    const collectButtons = screen.getAllByRole('button', { name: '去收款' });
    expect(collectButtons).toHaveLength(2);

    // 正净额账单：状态为「未收」
    expect(screen.getByText('未收')).toBeInTheDocument();

    await userEvent.click(collectButtons[0]);
    expect(screen.getByTestId('location-probe')).toHaveTextContent(
      '/bills?collect=1&leaseId=lease-1',
    );
  });
});

describe('CheckoutDetailPage 未录入终表读数', () => {
  it('负结算账单（应退付）场景渲染不报错，并提供登记退付入口', () => {
    checkoutQuery.hook.mockImplementation(() => ({
      data: {
        data: {
          ...makeSettledCheckout(),
          finalWaterReading: null,
          finalPowerReading: null,
          settlement: {
            ...makeSettledCheckout().settlement,
            settlementNetAmount: -2200,
            utilityAmount: 0,
            depositReturnedAmount: 2200,
          },
        },
      },
      isLoading: false,
      isSuccess: true,
      refetch: checkoutQuery.refetch,
    }));
    billQuery.hook.mockImplementation(() => ({
      data: {
        data: makeBill({
          id: 'bill-settle',
          totalAmount: -2200,
          status: 'UNPAID',
        }),
      },
      isLoading: false,
      isSuccess: true,
      refetch: billQuery.refetch,
    }));

    renderWithProviders(<CheckoutDetailPage />, { route: '/checkouts/co-1' });

    // 水表 / 电表终表读数均未录入
    expect(screen.getAllByText('未录入')).toHaveLength(2);
    // 负结算账单展示退付入口
    expect(screen.getByText('登记退付')).toBeInTheDocument();
    expect(screen.getByText(/退付租客/)).toBeInTheDocument();
    // 负账单状态显示「未退付」而非「未收」
    expect(screen.getByText('未退付')).toBeInTheDocument();
    expect(screen.queryByText('未收')).not.toBeInTheDocument();
  });
});
