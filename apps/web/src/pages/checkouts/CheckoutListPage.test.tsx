import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { useCheckoutsControllerList } from '@rental-hub/api-client';
import type { Checkout } from '@rental-hub/api-client';
import { daysAgo, daysFromNow, makeLease } from '../../test/factories';
import {
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import CheckoutListPage from './CheckoutListPage';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return { ...actual, useCheckoutsControllerList: vi.fn() };
});

/** 列表行：验收单 + 结算单快照 + 结算账单（运行时附带，openapi 未展开交叉类型） */
type CheckoutRow = Checkout & {
  settlement?: Record<string, unknown> | null;
  settlementBill?: Record<string, unknown> | null;
};

/** 租客侧退房 fixture */
function makeCheckout(overrides: Partial<CheckoutRow> = {}): CheckoutRow {
  return {
    id: 'co-1',
    leaseId: 'lease-1',
    masterLeaseId: null,
    status: 'INSPECTED',
    inspectionNote: null,
    damageDeduction: 0,
    terminateDate: daysFromNow(10),
    finalWaterReading: null,
    finalPowerReading: null,
    settlementBillId: null,
    lease: makeLease(),
    masterLease: null,
    settlement: null,
    settlementBill: null,
    createdAt: daysAgo(5),
    updatedAt: daysAgo(5),
    ...overrides,
  } as CheckoutRow;
}

/** 房东侧退房 fixture（masterLease 嵌套公寓与房东） */
function makeMasterCheckout(overrides: Partial<CheckoutRow> = {}): CheckoutRow {
  return {
    id: 'co-master-1',
    leaseId: null,
    masterLeaseId: 'ml-1',
    status: 'INSPECTED',
    inspectionNote: null,
    damageDeduction: 0,
    terminateDate: daysFromNow(5),
    finalWaterReading: null,
    finalPowerReading: null,
    settlementBillId: null,
    lease: null,
    masterLease: {
      id: 'ml-1',
      apartmentId: 'apt-9',
      landlordId: 'landlord-1',
      rentAmount: 5000,
      rentCycle: 'MONTHLY',
      depositAmount: 5000,
      waterUnitPrice: 4,
      powerUnitPrice: 1.2,
      utilityBillingMode: 'INCLUDED',
      freeRentDays: 0,
      escalations: [],
      startDate: daysAgo(300),
      endDate: daysFromNow(300),
      status: 'ACTIVE',
      apartment: { id: 'apt-9', name: '阳光公寓' } as never,
      landlord: { id: 'landlord-1', name: '王房东' } as never,
      createdAt: daysAgo(300),
      updatedAt: daysAgo(10),
    } as never,
    settlement: null,
    settlementBill: null,
    createdAt: daysAgo(3),
    updatedAt: daysAgo(3),
    ...overrides,
  } as CheckoutRow;
}

const checkoutsQuery = createQueryMock({ items: [], total: 0 });

function setupPage(
  items: CheckoutRow[],
  total = items.length,
  route = '/checkouts',
) {
  checkoutsQuery.hook.mockImplementation(() => ({
    data: { data: { items, total } },
    isLoading: false,
    isSuccess: true,
    refetch: checkoutsQuery.refetch,
  }));
  renderWithProviders(
    <Routes>
      <Route path="/checkouts" element={<CheckoutListPage />} />
      <Route path="/checkouts/:id" element={<div>验收详情探测</div>} />
    </Routes>,
    { route },
  );
}

beforeEach(() => {
  mockHook(useCheckoutsControllerList, checkoutsQuery.hook);
});

/** 表格主体行（按 DOM 顺序） */
function tableRows(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll('.ant-table-tbody tr.ant-table-row'),
  );
}

/** 点击 antd Segmented 选项（radio input 被 pointer-events:none 隐藏，需点击其 label） */
async function clickSegment(name: string | RegExp) {
  const radio = screen.getByRole('radio', { name });
  await userEvent.click(radio.closest('label') as HTMLElement);
}

describe('CheckoutListPage 列表渲染', () => {
  // 多行汇总渲染较重，jsdom 低性能环境下放宽超时（同 BillListPage 先例）
  it('展示各状态的收付进度与操作', { timeout: 30000 }, () => {
    setupPage([
      makeCheckout({
        id: 'co-void',
        status: 'VOID',
        terminateDate: daysAgo(10),
      }),
      makeCheckout({
        id: 'co-inspected',
        status: 'INSPECTED',
        damageDeduction: 200,
      }),
      makeCheckout({
        id: 'co-settled-unpaid',
        status: 'SETTLED',
        settlement: { settlementNetAmount: 1240.1 },
        settlementBill: {
          id: 'bill-1',
          status: 'UNPAID',
          totalAmount: 1240.1,
          paidAmount: 0,
        },
      }),
      makeCheckout({
        id: 'co-settled-paid',
        status: 'SETTLED',
        settlement: { settlementNetAmount: -2200 },
        settlementBill: {
          id: 'bill-2',
          status: 'PAID',
          totalAmount: -2200,
          paidAmount: -2200,
        },
      }),
    ]);

    const rows = tableRows();
    expect(rows).toHaveLength(4);

    // 已作废：仅「查看」
    expect(within(rows[0]).getByText('已作废')).toBeInTheDocument();
    expect(
      within(rows[0]).getByRole('button', { name: '查看' }),
    ).toBeInTheDocument();

    // 待结算（INSPECTED 为瞬态）：结算入口 + 损坏扣款
    expect(within(rows[1]).getByText('待结算')).toBeInTheDocument();
    expect(within(rows[1]).getByText('200.00')).toBeInTheDocument();
    expect(
      within(rows[1]).getByRole('button', { name: '结算' }),
    ).toBeInTheDocument();

    // 已结算 + 正净额未收：待补收，提供去收款
    expect(within(rows[2]).getByText('待补收')).toBeInTheDocument();
    expect(within(rows[2]).getByText(/1,240.10/)).toBeInTheDocument();
    expect(within(rows[2]).getByText('补收')).toBeInTheDocument();
    expect(
      within(rows[2]).getByRole('button', { name: '去收款' }),
    ).toBeInTheDocument();

    // 已结算 + 账单已付：已结清（退付完成）
    expect(within(rows[3]).getByText('已结清')).toBeInTheDocument();
    expect(within(rows[3]).getByText('退付')).toBeInTheDocument();
  });

  it('负净额未退付展示待退付，并提供登记退付入口', () => {
    setupPage([
      makeCheckout({
        status: 'SETTLED',
        settlement: { settlementNetAmount: -2200 },
        settlementBill: {
          id: 'bill-2',
          status: 'UNPAID',
          totalAmount: -2200,
          paidAmount: 0,
        },
      }),
    ]);

    const row = tableRows()[0];
    expect(within(row).getByText('待退付')).toBeInTheDocument();
    expect(
      within(row).getByRole('button', { name: '登记退付' }),
    ).toBeInTheDocument();
  });

  it('房东侧退房展示公寓与房东', () => {
    setupPage([makeMasterCheckout()]);

    const row = tableRows()[0];
    expect(within(row).getByText('阳光公寓')).toBeInTheDocument();
    expect(within(row).getByText(/房东：王房东/)).toBeInTheDocument();
    expect(within(row).getByText('房东退房')).toBeInTheDocument();
  });

  it('租客侧展示租客退租标记，提前退租附红色标记', () => {
    setupPage([
      makeCheckout({
        id: 'co-early',
        status: 'SETTLED',
        settlement: { settlementNetAmount: 0, isEarly: true },
      }),
      makeCheckout({
        id: 'co-normal',
        status: 'SETTLED',
        settlement: { settlementNetAmount: 0, isEarly: false },
      }),
    ]);

    const rows = tableRows();
    expect(within(rows[0]).getByText('租客退租')).toBeInTheDocument();
    expect(within(rows[0]).getByText('提前退租')).toBeInTheDocument();
    expect(within(rows[1]).queryByText('提前退租')).not.toBeInTheDocument();
  });
});

describe('CheckoutListPage 筛选与分段', () => {
  it('消费 URL 的 status 参数定位对应分段', () => {
    setupPage([makeCheckout()], 1, '/checkouts?status=INSPECTED');
    expect(useCheckoutsControllerList).toHaveBeenLastCalledWith({
      status: 'INSPECTED',
      page: 1,
      pageSize: 20,
    });
    expect(screen.getByRole('radio', { name: /^待结算/ })).toBeChecked();
  });

  it('忽略非法的 status 参数', () => {
    setupPage([makeCheckout()], 1, '/checkouts?status=BOGUS');
    expect(useCheckoutsControllerList).toHaveBeenLastCalledWith({
      status: undefined,
      page: 1,
      pageSize: 20,
    });
    expect(screen.getByRole('radio', { name: /^全部/ })).toBeChecked();
  });

  it('分段切换携带 status 参数重新请求', async () => {
    setupPage([makeCheckout()]);
    expect(useCheckoutsControllerList).toHaveBeenLastCalledWith({
      status: undefined,
      page: 1,
      pageSize: 20,
    });

    await clickSegment(/^待结算/);
    expect(useCheckoutsControllerList).toHaveBeenLastCalledWith({
      status: 'INSPECTED',
      page: 1,
      pageSize: 20,
    });
  });

  it('关键词过滤匹配房间号与租客', async () => {
    setupPage([
      makeCheckout({ id: 'co-1', lease: makeLease() }),
      makeCheckout({
        id: 'co-2',
        lease: makeLease({
          id: 'lease-2',
          room: {
            id: 'room-2',
            roomNo: '202',
            apartmentId: 'apt-1',
            status: 'OCCUPIED',
            apartment: { id: 'apt-1', name: '幸福公寓' },
          } as never,
          tenant: { id: 'tenant-2', name: '李四' } as never,
        }),
      }),
    ]);

    await userEvent.type(
      screen.getByPlaceholderText('请输入房间号、租客或房东'),
      '202',
    );
    const rows = tableRows();
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByText('202')).toBeInTheDocument();
    expect(within(rows[0]).getByText('李四')).toBeInTheDocument();
  });
});

describe('CheckoutListPage 跳转与空态', () => {
  it('点击结算跳转详情页', { timeout: 15000 }, async () => {
    setupPage([makeCheckout({ id: 'co-inspected', status: 'INSPECTED' })]);
    await userEvent.click(screen.getByRole('button', { name: '结算' }));
    expect(await screen.findByText('验收详情探测')).toBeInTheDocument();
  });

  it('无筛选时空态展示新手引导', () => {
    setupPage([], 0);
    expect(
      screen.getByText(
        '还没有退房记录；在租约详情页点「退租」即可发起退房结算',
      ),
    ).toBeInTheDocument();
  });

  it('有筛选时空态展示没有符合条件的退房', async () => {
    setupPage([], 0);
    await clickSegment(/^已作废/);
    expect(screen.getByText('没有符合条件的退房')).toBeInTheDocument();
  });
});
