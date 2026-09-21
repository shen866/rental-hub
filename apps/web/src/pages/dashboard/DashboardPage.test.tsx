import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useBillsControllerList,
  useBillsControllerOverdueSummary,
  useBillsControllerPendingSummary,
  useLedgerControllerApartmentPeriod,
  useLedgerControllerOverview,
  useMasterLeasesControllerExpiring,
  useMeterReadingsControllerListTasks,
  usePaymentsControllerList,
} from '@rental-hub/api-client';
import {
  daysAgo,
  daysFromNow,
  makeBill,
  makePayment,
  today,
} from '../../test/factories';
import {
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import DashboardPage from './DashboardPage';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return {
    ...actual,
    useLedgerControllerOverview: vi.fn(),
    useLedgerControllerApartmentPeriod: vi.fn(),
    useApartmentsControllerListOptions: vi.fn(),
    useBillsControllerOverdueSummary: vi.fn(),
    useBillsControllerPendingSummary: vi.fn(),
    useBillsControllerList: vi.fn(),
    useMasterLeasesControllerExpiring: vi.fn(),
    useMeterReadingsControllerListTasks: vi.fn(),
    usePaymentsControllerList: vi.fn(),
  };
});

function makeApartmentRow(overrides: Record<string, unknown> = {}) {
  return {
    apartmentId: 'apt-1',
    period: '2026-08',
    receivable: 2000,
    payable: 1500,
    grossProfit: 500,
    utilityDiff: 100,
    vacancyCost: 100,
    occupancy: 0.8,
    rentCoverage: 0.9,
    tenantDepositNet: 4000,
    landlordDepositNet: 1000,
    depositNetPosition: 3000,
    totalRoomCount: 5,
    occupiedRoomCount: 4,
    effectiveLeaseCount: 3,
    ...overrides,
  };
}

/** 默认台账概览：2 公寓 / 应收 5000 / 毛利 800 / 10 间出租 8 */
function makeOverview(overrides: Record<string, unknown> = {}) {
  return {
    period: '2026-08',
    apartmentCount: 2,
    receivable: 5000,
    payable: 3500,
    grossProfit: 800,
    utilityDiff: 200,
    vacancyCost: 300,
    depositNetPosition: 3000,
    totalRoomCount: 10,
    occupiedRoomCount: 8,
    rows: [
      makeApartmentRow(),
      makeApartmentRow({
        apartmentId: 'apt-2',
        receivable: 3000,
        payable: 2200,
        grossProfit: 800,
        occupancy: 0.75,
        vacancyCost: 150,
        effectiveLeaseCount: 2,
        occupiedRoomCount: 3,
        tenantReceivableRemaining: 500,
      }),
    ],
    ...overrides,
  };
}

/** 账单 fixture：逾期 1500 + 今日到期 800 + 已结清 600 */
function buildBills() {
  return [
    makeBill({
      id: 'bill-overdue',
      dueDate: daysAgo(5),
      totalAmount: 2000,
      paidAmount: 500,
    }),
    makeBill({ id: 'bill-today', dueDate: today(), totalAmount: 800 }),
    makeBill({
      id: 'bill-paid',
      status: 'PAID',
      dueDate: daysAgo(2),
      totalAmount: 600,
      paidAmount: 600,
    }),
  ];
}

function makeMeterTask(overrides: Record<string, unknown> = {}) {
  return {
    taskId: 'lease-1:2026-08',
    leaseId: 'lease-1',
    tenantId: 'tenant-1',
    roomId: 'room-1',
    roomNo: '101',
    apartmentId: 'apt-1',
    apartmentName: '幸福公寓',
    month: '2026-08',
    billingDate: daysFromNow(1),
    startDate: '2026-01-01',
    previousWaterMonth: null,
    previousWaterValue: null,
    previousPowerMonth: null,
    previousPowerValue: null,
    readingStatus: 'PENDING',
    ...overrides,
  };
}

const overviewQuery = createQueryMock(makeOverview());
const detailQuery = createQueryMock(makeApartmentRow({ receivable: 3210 }));
const apartmentsQuery = createQueryMock({
  items: [
    { id: 'apt-1', name: '幸福公寓' },
    { id: 'apt-2', name: '阳光公寓' },
  ],
  total: 2,
});
const overdueQuery = createQueryMock({
  totalCount: 3,
  totalAmount: 4500,
  byTenant: [],
  byApartment: [],
});
// 待收汇总（服务端聚合）：逾期 1500 + 今日到期 800 = 2300，今日到期 1 笔 800
const pendingSummaryQuery = createQueryMock({
  pendingCount: 2,
  pendingAmount: 2300,
  dueTodayCount: 1,
  dueTodayAmount: 800,
});
// 最早逾期账单（overdue=true&pageSize=1，列表按逾期在前+截止日升序）
const billsQuery = createQueryMock({ items: [], total: 0 });
// 拿房合同到期看板：1 份 30 天内到期 + 1 份已到期
const expiringMasterLeasesQuery = createQueryMock({
  expiringSoon: [{ id: 'ml-1' }],
  expired: [{ id: 'ml-2' }],
});
// 抄表任务：101 明日出账（未来，未到期）；202 两日后出账；303 十日后出账；
// 404 出账日已过仍缺读数（已逾期，计入待处理）
const meterTasksQuery = createQueryMock({
  items: [
    makeMeterTask(),
    makeMeterTask({
      taskId: 'lease-2:2026-08',
      roomNo: '202',
      billingDate: daysFromNow(2),
    }),
    makeMeterTask({
      taskId: 'lease-3:2026-08',
      roomNo: '303',
      billingDate: daysFromNow(10),
    }),
    makeMeterTask({
      taskId: 'lease-4:2026-08',
      roomNo: '404',
      readingStatus: 'OVERDUE',
      billingDate: daysAgo(1),
    }),
  ],
  total: 4,
});
const paymentsQuery = createQueryMock({ items: [], total: 0 });

/** 路由探测：渲染「探测:路径+查询串」验证待办跳转 */
function RouteProbe() {
  const location = useLocation();
  return <div>{`探测:${location.pathname}${location.search}`}</div>;
}

function setupDashboard() {
  billsQuery.hook.mockImplementation(() => ({
    data: { data: { items: [buildBills()[0]], total: 1 } },
    isLoading: false,
    isSuccess: true,
    refetch: billsQuery.refetch,
  }));
  paymentsQuery.hook.mockImplementation(() => ({
    data: {
      data: {
        items: [makePayment({ amount: 1500, paidAt: today() })],
        total: 1,
      },
    },
    isLoading: false,
    isSuccess: true,
    refetch: paymentsQuery.refetch,
  }));
  renderWithProviders(
    <Routes>
      <Route path="/" element={<DashboardPage />} />
      <Route path="/bills" element={<RouteProbe />} />
      <Route path="/master-leases" element={<RouteProbe />} />
      <Route path="/meter-readings" element={<RouteProbe />} />
    </Routes>,
  );
}

beforeEach(() => {
  mockHook(useLedgerControllerOverview, overviewQuery.hook);
  mockHook(useLedgerControllerApartmentPeriod, detailQuery.hook);
  mockHook(useApartmentsControllerListOptions, apartmentsQuery.hook);
  mockHook(useBillsControllerOverdueSummary, overdueQuery.hook);
  mockHook(useBillsControllerPendingSummary, pendingSummaryQuery.hook);
  mockHook(useBillsControllerList, billsQuery.hook);
  mockHook(useMasterLeasesControllerExpiring, expiringMasterLeasesQuery.hook);
  mockHook(useMeterReadingsControllerListTasks, meterTasksQuery.hook);
  mockHook(usePaymentsControllerList, paymentsQuery.hook);
});

/** 按标题取概览横幅里的指标（标题可能与表格列头同名，仅匹配 ux-hstat 内的） */
function stat(title: string) {
  const el = screen
    .getAllByText(title)
    .find((e) => e.closest('.ux-hstat') !== null);
  return el?.closest('.ux-hstat') as HTMLElement;
}

describe('DashboardPage 经营概览横幅', () => {
  it('渲染收入 / 成本 / 资产三组核心指标与说明', () => {
    setupDashboard();

    // 收入组
    expect(within(stat('本月应收')).getByText('5,000.00')).toBeInTheDocument();
    expect(
      within(stat('本月应收')).getByText('覆盖 5 个生效租约'),
    ).toBeInTheDocument();
    expect(within(stat('本月已收')).getByText('1,500.00')).toBeInTheDocument();
    expect(
      within(stat('本月已收')).getByText('收款率 30.0%'),
    ).toBeInTheDocument();
    expect(within(stat('本月待收')).getByText('2,300.00')).toBeInTheDocument();
    expect(
      within(stat('本月待收')).getByText('含逾期 4,500.00'),
    ).toBeInTheDocument();

    // 成本组
    expect(within(stat('本月应付')).getByText('3,500.00')).toBeInTheDocument();
    expect(within(stat('空置成本')).getByText('300.00')).toBeInTheDocument();
    expect(
      within(stat('空置成本')).getByText('占应付 8.6%'),
    ).toBeInTheDocument();
    expect(within(stat('水电差价')).getByText('+200.00')).toBeInTheDocument();

    // 净利 headline 与资产组
    const hero = document.querySelector('.ux-hero') as HTMLElement;
    expect(within(hero).getByText('800.00')).toBeInTheDocument();
    expect(within(hero).getByText(/毛利率 16.0%/)).toBeInTheDocument();
    expect(
      within(stat('押金净头寸')).getByText('3,000.00'),
    ).toBeInTheDocument();
    expect(within(stat('出租率')).getByText('80.0%')).toBeInTheDocument();
    expect(
      within(stat('出租率')).getByText('空置 2 / 共 10 间'),
    ).toBeInTheDocument();
  });

  it('毛利为负时红色警示', () => {
    overviewQuery.hook.mockImplementation(() => ({
      data: { data: makeOverview({ grossProfit: -500 }) },
      isLoading: false,
      isSuccess: true,
      refetch: overviewQuery.refetch,
    }));
    setupDashboard();

    const hero = document.querySelector('.ux-hero') as HTMLElement;
    expect(within(hero).getByText('-500.00')).toHaveClass('neg');
  });

  it('进度卡展示收款 / 出租 / 空置成本占比', () => {
    setupDashboard();

    const card = screen
      .getByText('收款 · 出租 · 成本进度')
      .closest('.ant-card') as HTMLElement;
    expect(within(card).getByText('收款进度')).toBeInTheDocument();
    expect(
      within(card).getByText('已收 1,500.00 / 应收 5,000.00'),
    ).toBeInTheDocument();
    expect(within(card).getByText('出租率')).toBeInTheDocument();
    expect(within(card).getByText('空置成本占比')).toBeInTheDocument();
    expect(
      within(card).getByText(/空置损耗 300.00 \/ 应付 3,500.00/),
    ).toBeInTheDocument();
  });
});

describe('DashboardPage 逾期提醒与待办', () => {
  it('逾期提醒条展示汇总与最早逾期，点击跳转账单页', async () => {
    setupDashboard();

    const alert = screen
      .getByText('3 笔账单逾期，合计 4,500.00')
      .closest('.ant-alert') as HTMLElement;
    // 租客与逾期天数在提醒条内拼成整句，用正则匹配
    expect(within(alert).getByText(/张三（幸福公寓 101/)).toBeInTheDocument();
    expect(within(alert).getByText(/已逾期 5 天/)).toBeInTheDocument();

    await userEvent.click(within(alert).getByText('去催收 →'));
    expect(
      await screen.findByText('探测:/bills?overdue=1'),
    ).toBeInTheDocument();
  });

  it('拿房合同到期待办展示数量并跳转拿房合同列表', async () => {
    setupDashboard();

    expect(
      screen.getByText('1 份拿房合同 30 天内到期，1 份已到期'),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByText('1 份拿房合同 30 天内到期，1 份已到期'),
    );
    expect(await screen.findByText('探测:/master-leases')).toBeInTheDocument();
  });

  it('今日到期待办跳转带 due 参数', async () => {
    setupDashboard();

    await userEvent.click(screen.getByText('1 笔应收今日到期，合计 800.00'));
    expect(
      await screen.findByText('探测:/bills?due=today'),
    ).toBeInTheDocument();
  });

  it('抄表待办按任务口径统计：已到期计入待处理，3 天内出账单独提示', () => {
    setupDashboard();

    // 仅已逾期（出账日已过）的 404 计入待处理；未来出账的 101/202/303 不计入
    expect(screen.getByText('1 项抄表任务待处理')).toBeInTheDocument();
    // 101 明日、202 两日后出账在 3 天窗口内；303 十日后不计入
    expect(screen.getByText('3 天内 2 项读数即将出账')).toBeInTheDocument();
  });

  it('抄表接口无权限时静默隐藏抄表与出账待办', () => {
    mockHook(useMeterReadingsControllerListTasks, () => ({
      data: undefined,
      isSuccess: false,
      isLoading: false,
    }));
    setupDashboard();

    expect(screen.queryByText(/项抄表任务待处理/)).not.toBeInTheDocument();
    expect(screen.queryByText(/项读数即将出账/)).not.toBeInTheDocument();
  });
});

describe('DashboardPage 公寓经营明细', () => {
  it('展示各公寓经营数据', () => {
    setupDashboard();

    const row = screen.getByText('阳光公寓').closest('tr') as HTMLElement;
    expect(within(row).getByText('2 间 · 已租 3')).toBeInTheDocument();
    expect(within(row).getByText('500.00')).toBeInTheDocument();
    expect(within(row).getByText('75.0%')).toBeInTheDocument();
  });

  it('点对账打开该公寓账期明细抽屉', async () => {
    setupDashboard();

    await userEvent.click(
      within(
        screen.getByText('阳光公寓').closest('tr') as HTMLElement,
      ).getByRole('button', { name: '对账' }),
    );

    expect(await screen.findByText(/对账：阳光公寓/)).toBeInTheDocument();
    const drawer = screen
      .getByText(/对账：阳光公寓/)
      .closest('.ant-drawer') as HTMLElement;
    expect(within(drawer).getByText('应收')).toBeInTheDocument();
    expect(within(drawer).getByText('3,210.00')).toBeInTheDocument();
    expect(within(drawer).getByText('生效租约数')).toBeInTheDocument();
  });
});
