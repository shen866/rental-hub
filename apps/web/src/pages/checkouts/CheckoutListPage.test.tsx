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

/** 租客侧退房 fixture */
function makeCheckout(overrides: Partial<Checkout> = {}): Checkout {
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
    createdAt: daysAgo(5),
    updatedAt: daysAgo(5),
    ...overrides,
  };
}

/** 房东侧退房 fixture（masterLease 嵌套公寓与房东） */
function makeMasterCheckout(overrides: Partial<Checkout> = {}): Checkout {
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
    createdAt: daysAgo(3),
    updatedAt: daysAgo(3),
    ...overrides,
  };
}

const checkoutsQuery = createQueryMock({ items: [], total: 0 });

function setupPage(
  items: Checkout[],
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
  it('展示租客侧退房：房间租客、退租日期、流程进度与操作', () => {
    setupPage([
      makeCheckout({
        id: 'co-void',
        status: 'VOID',
        terminateDate: daysFromNow(10),
      }),
      makeCheckout({
        id: 'co-inspected',
        status: 'INSPECTED',
        terminateDate: daysFromNow(8),
        damageDeduction: 200,
      }),
      makeCheckout({
        id: 'co-settled',
        status: 'SETTLED',
        terminateDate: daysAgo(2),
      }),
    ]);

    const rows = tableRows();
    expect(rows).toHaveLength(3);

    // 已作废：同优先级按退租日期降序排在最前（流程进度与状态列同为"已作废"）
    expect(rows[0].textContent).toContain('101');
    expect(rows[0].textContent).toContain('已作废');
    expect(within(rows[0]).getByRole('button', { name: '查看' }));

    // 已验收：流程进度 + 损坏扣款 + 去结算
    expect(rows[1].textContent).toContain('101');
    expect(
      within(rows[1]).getByText('①②③ 已完成 · ④待结算'),
    ).toBeInTheDocument();
    expect(within(rows[1]).getByText('200.00')).toBeInTheDocument();
    expect(within(rows[1]).getByRole('button', { name: '去结算 →' }));

    // 已结算：绿色进度 + 查看结算单
    expect(rows[2].textContent).toContain('101');
    expect(within(rows[2]).getByText('✓ 已结算')).toBeInTheDocument();
    expect(within(rows[2]).getByRole('button', { name: '查看结算单' }));
  });

  it('房东侧退房展示公寓与房东', () => {
    setupPage([makeMasterCheckout()]);

    const row = tableRows()[0];
    expect(within(row).getByText('阳光公寓')).toBeInTheDocument();
    expect(within(row).getByText(/房东：王房东/)).toBeInTheDocument();
  });

  it('提前退租标记：退租日期早于租约结束日', () => {
    setupPage([
      makeCheckout({
        id: 'co-early',
        status: 'INSPECTED',
        terminateDate: daysFromNow(10),
        lease: makeLease({ endDate: daysFromNow(100) }),
      }),
      makeCheckout({
        id: 'co-normal',
        status: 'INSPECTED',
        terminateDate: daysFromNow(10),
        lease: makeLease({ endDate: daysFromNow(5) }),
      }),
    ]);

    const rows = tableRows();
    // 提前退租排在正常之后（rank 0 vs 1）
    expect(within(rows[0]).getByText('提前退租')).toBeInTheDocument();
    expect(within(rows[1]).getByText('—')).toBeInTheDocument();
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
    expect(screen.getByRole('radio', { name: /^已验收/ })).toBeChecked();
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

  it('忽略已不可筛选的 PENDING 参数', () => {
    setupPage([makeCheckout()], 1, '/checkouts?status=PENDING');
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

    await clickSegment(/已验收/);
    expect(useCheckoutsControllerList).toHaveBeenLastCalledWith({
      status: 'INSPECTED',
      page: 1,
      pageSize: 20,
    });
  });

  it('仅看提前退租过滤非提前记录', async () => {
    setupPage([
      makeCheckout({
        id: 'co-early',
        status: 'INSPECTED',
        terminateDate: daysFromNow(10),
        lease: makeLease({ endDate: daysFromNow(100) }),
      }),
      makeCheckout({
        id: 'co-normal',
        status: 'INSPECTED',
        terminateDate: daysFromNow(10),
        lease: makeLease({ endDate: daysFromNow(5) }),
      }),
    ]);

    await userEvent.click(screen.getByLabelText('仅看提前退租'));
    const rows = tableRows();
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByText('提前退租')).toBeInTheDocument();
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
  it('点击去结算跳转详情页', async () => {
    setupPage([makeCheckout({ id: 'co-inspected', status: 'INSPECTED' })]);
    await userEvent.click(screen.getByRole('button', { name: '去结算 →' }));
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
    await clickSegment(/已验收/);
    expect(screen.getByText('没有符合条件的退房')).toBeInTheDocument();
  });
});
