import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import dayjs from 'dayjs';
import { Route, Routes, useLocation } from 'react-router-dom';
import {
  useApartmentsControllerList,
  useBillsControllerList,
  useBillsControllerOverdueSummary,
  useBillsControllerPendingSummary,
  useExpensesControllerSummary,
  useLedgerControllerOverview,
  useMasterLeasesControllerExpiring,
  useMeterReadingsControllerListTasks,
} from '@rental-hub/api-client';
import {
  daysAgo,
  daysFromNow,
  makeApartment,
  makeBill,
  makeRoom,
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
    useApartmentsControllerList: vi.fn(),
    useBillsControllerOverdueSummary: vi.fn(),
    useBillsControllerPendingSummary: vi.fn(),
    useBillsControllerList: vi.fn(),
    useMasterLeasesControllerExpiring: vi.fn(),
    useMeterReadingsControllerListTasks: vi.fn(),
    useExpensesControllerSummary: vi.fn(),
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
      }),
    ],
    ...overrides,
  };
}

/** 全量公寓（含房间）：幸福公寓 已租 2 / 空置 1 / 维修 1 / 自用 1；阳光公寓 已租 3 */
const defaultApartmentItems = [
  makeApartment({
    rooms: [
      makeRoom({ id: 'room-1', status: 'OCCUPIED' }),
      makeRoom({ id: 'room-2', status: 'OCCUPIED' }),
      makeRoom({ id: 'room-3', status: 'VACANT' }),
      makeRoom({ id: 'room-4', status: 'MAINTENANCE' }),
      makeRoom({ id: 'room-5', status: 'SELF_USE' }),
    ],
  }),
  makeApartment({
    id: 'apt-2',
    name: '阳光公寓',
    rooms: [
      makeRoom({ id: 'room-6', apartmentId: 'apt-2', status: 'OCCUPIED' }),
      makeRoom({ id: 'room-7', apartmentId: 'apt-2', status: 'OCCUPIED' }),
      makeRoom({ id: 'room-8', apartmentId: 'apt-2', status: 'OCCUPIED' }),
    ],
  }),
];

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
const negativeProfitQuery = createQueryMock(
  makeOverview({ grossProfit: -500 }),
);
const apartmentsQuery = createQueryMock({
  items: defaultApartmentItems,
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
// 支出汇总：房租应付 3000 / 已付 2400；水电实付 135.50；其他实付 70
const expenseSummaryQuery = createQueryMock({
  period: dayjs().format('YYYY-MM'),
  rent: { payable: '3000.00', paid: '2400.00' },
  utility: { paid: '135.50' },
  other: { paid: '70.00' },
});

/** 路由探测：渲染「探测:路径+查询串」验证跳转 */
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
  renderWithProviders(
    <Routes>
      <Route path="/" element={<DashboardPage />} />
      <Route path="/bills" element={<RouteProbe />} />
      <Route path="/master-leases" element={<RouteProbe />} />
      <Route path="/meter-readings" element={<RouteProbe />} />
      <Route path="/apartments/:id" element={<RouteProbe />} />
    </Routes>,
  );
}

beforeEach(() => {
  mockHook(useLedgerControllerOverview, overviewQuery.hook);
  mockHook(useApartmentsControllerList, apartmentsQuery.hook);
  mockHook(useBillsControllerOverdueSummary, overdueQuery.hook);
  mockHook(useBillsControllerPendingSummary, pendingSummaryQuery.hook);
  mockHook(useBillsControllerList, billsQuery.hook);
  mockHook(useMasterLeasesControllerExpiring, expiringMasterLeasesQuery.hook);
  mockHook(useMeterReadingsControllerListTasks, meterTasksQuery.hook);
  mockHook(useExpensesControllerSummary, expenseSummaryQuery.hook);
});

/** 按标题取汇总统计里的指标卡（标题可能与卡片内标签同名，仅匹配 ux-kpi 内的） */
function kpi(title: string) {
  const el = screen
    .getAllByText(title)
    .find((e) => e.closest('.ux-kpi') !== null);
  return el?.closest('.ux-kpi') as HTMLElement;
}

/** 按公寓名取分公寓统计卡片 */
function aptCard(name: string) {
  return screen.getByText(name).closest('.ux-apt-card') as HTMLElement;
}

describe('DashboardPage 汇总统计', () => {
  it('按当前账期展示收入 / 支出 / 利润与辅助指标', () => {
    setupDashboard();

    expect(vi.mocked(useLedgerControllerOverview)).toHaveBeenCalledWith({
      period: dayjs().format('YYYY-MM'),
    });

    expect(
      within(kpi('收入（应收）')).getByText('5,000.00'),
    ).toBeInTheDocument();
    expect(
      within(kpi('收入（应收）')).getByText('覆盖 2 个公寓'),
    ).toBeInTheDocument();
    expect(
      within(kpi('支出（应付）')).getByText('3,500.00'),
    ).toBeInTheDocument();
    expect(within(kpi('利润（毛利）')).getByText('800.00')).toBeInTheDocument();
    expect(
      within(kpi('利润（毛利）')).getByText('毛利率 16.0%'),
    ).toBeInTheDocument();
    expect(within(kpi('入住率')).getByText('80.0%')).toBeInTheDocument();
    expect(
      within(kpi('入住率')).getByText('空置 2 / 共 10 间'),
    ).toBeInTheDocument();
    expect(within(kpi('水电差价')).getByText('200.00')).toBeInTheDocument();
    expect(within(kpi('空置成本')).getByText('300.00')).toBeInTheDocument();
  });

  it('利润为正时绿色展示', () => {
    setupDashboard();

    expect(within(kpi('利润（毛利）')).getByText('800.00')).toHaveClass(
      'green',
    );
  });

  it('利润为负时红色警示', () => {
    mockHook(useLedgerControllerOverview, negativeProfitQuery.hook);
    setupDashboard();

    expect(within(kpi('利润（毛利）')).getByText('-500.00')).toHaveClass('red');
  });

  it('点击支出详情按钮打开抽屉，按账期展示三类支出', async () => {
    setupDashboard();

    await userEvent.click(screen.getByLabelText('支出详情'));

    const drawer = await screen.findByRole('dialog');
    expect(
      within(drawer).getByText(`支出详情（${dayjs().format('YYYY-MM')}）`),
    ).toBeInTheDocument();
    expect(within(drawer).getByText('固定支出（房租）')).toBeInTheDocument();
    expect(within(drawer).getByText('3,000')).toBeInTheDocument();
    expect(within(drawer).getByText('2,400')).toBeInTheDocument();
    expect(within(drawer).getByText('水电支出')).toBeInTheDocument();
    expect(within(drawer).getByText('135')).toBeInTheDocument();
    expect(
      within(drawer).getByText('其他支出（手工支出）'),
    ).toBeInTheDocument();
    expect(within(drawer).getByText('70')).toBeInTheDocument();
    expect(vi.mocked(useExpensesControllerSummary)).toHaveBeenCalledWith(
      { period: dayjs().format('YYYY-MM') },
      expect.anything(),
    );
  });
});

describe('DashboardPage 分公寓统计', () => {
  it('每个公寓一张卡片，展示房间状态与收支利润', () => {
    setupDashboard();

    const first = aptCard('幸福公寓');
    expect(within(first).getByText(/已租\s*2/)).toBeInTheDocument();
    expect(within(first).getByText(/空置\s*1/)).toBeInTheDocument();
    expect(within(first).getByText(/维修\s*1/)).toBeInTheDocument();
    expect(within(first).getByText(/自用\s*1/)).toBeInTheDocument();
    expect(within(first).getByText('2,000.00')).toBeInTheDocument();
    expect(within(first).getByText('1,500.00')).toBeInTheDocument();
    expect(within(first).getByText('500.00')).toBeInTheDocument();
    expect(within(first).getByText('入住率 80.0%')).toBeInTheDocument();

    const second = aptCard('阳光公寓');
    expect(within(second).getByText(/已租\s*3/)).toBeInTheDocument();
    expect(within(second).getByText('3,000.00')).toBeInTheDocument();
    expect(within(second).getByText('2,200.00')).toBeInTheDocument();
    expect(within(second).getByText('800.00')).toBeInTheDocument();
    expect(within(second).getByText('入住率 75.0%')).toBeInTheDocument();
  });

  it('点击卡片跳转该公寓详情页', async () => {
    setupDashboard();

    await userEvent.click(aptCard('阳光公寓'));
    expect(
      await screen.findByText('探测:/apartments/apt-2'),
    ).toBeInTheDocument();
  });

  it('无账期数据的公寓按 0 展示', () => {
    const withNewApartmentQuery = createQueryMock({
      items: [
        ...defaultApartmentItems,
        makeApartment({ id: 'apt-3', name: '新公寓' }),
      ],
      total: 3,
    });
    mockHook(useApartmentsControllerList, withNewApartmentQuery.hook);
    setupDashboard();

    const card = aptCard('新公寓');
    // 收入 / 支出 / 利润均为 0
    expect(within(card).getAllByText('0.00')).toHaveLength(3);
    expect(within(card).getByText('入住率 0.0%')).toBeInTheDocument();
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
