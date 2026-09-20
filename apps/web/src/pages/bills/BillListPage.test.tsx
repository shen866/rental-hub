import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import dayjs from 'dayjs';
import {
  useApartmentsControllerList,
  useBillsControllerApplyUtilityReading,
  useBillsControllerApplyUtilityReadingBatch,
  useBillsControllerGenerate,
  useBillsControllerLeaseGroups,
  useBillsControllerList,
  useBillsControllerRecordPayment,
  useBillsControllerRemove,
  useBillsControllerRetryBilling,
  useBillsControllerStatusCounts,
  useBillsControllerVoid,
  useBillsControllerWriteOff,
  useLeasePaymentsControllerRecordLeasePayment,
  useLeasesControllerList,
  useMeterReadingsControllerList,
  usePaymentsControllerReverse,
} from '@rental-hub/api-client';
import type {
  Bill,
  LeaseBillGroupDto,
  UtilityReadingBatchItemResultDto,
} from '@rental-hub/api-client';
import {
  billRemaining,
  isOverdueBill,
  isUnsettled,
  isUnverifiedBill,
  overdueDays,
} from '../../lib/bill';
import {
  daysAgo,
  daysFromNow,
  makeBill,
  makeLease,
  makePayment,
} from '../../test/factories';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import BillListPage from './BillListPage';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return {
    ...actual,
    useBillsControllerList: vi.fn(),
    useBillsControllerLeaseGroups: vi.fn(),
    useBillsControllerStatusCounts: vi.fn(),
    useApartmentsControllerList: vi.fn(),
    useLeasesControllerList: vi.fn(),
    useMeterReadingsControllerList: vi.fn(),
    useBillsControllerGenerate: vi.fn(),
    useBillsControllerRecordPayment: vi.fn(),
    useLeasePaymentsControllerRecordLeasePayment: vi.fn(),
    useBillsControllerApplyUtilityReading: vi.fn(),
    useBillsControllerApplyUtilityReadingBatch: vi.fn(),
    useBillsControllerRetryBilling: vi.fn(),
    useBillsControllerWriteOff: vi.fn(),
    useBillsControllerVoid: vi.fn(),
    useBillsControllerRemove: vi.fn(),
    usePaymentsControllerReverse: vi.fn(),
  };
});

/** 账单 fixture 组合：
 *  billA  l1/101/张三 UNPAID 2000-500，截止 5 天前 → 逾期 5 天
 *  billB  l1/101/张三 PENDING 100，截止 10 天后 → 待抄表
 *  billC  l2/202/李四 UNPAID 800，截止 3 天后 → 正常待收
 *  billD  l3/303/王五 PAID 600-600 → 已结清
 *  billE  l4/404/赵六 PENDING 120，截止 10 天后 → 全待抄表分组
 */
function buildBills() {
  const lease1 = makeLease();
  const lease2 = makeLease({
    id: 'lease-2',
    roomId: 'room-2',
    tenantId: 'tenant-2',
    room: {
      id: 'room-2',
      roomNo: '202',
      apartmentId: 'apt-1',
      status: 'OCCUPIED',
      apartment: { id: 'apt-1', name: '幸福公寓' },
    } as never,
    tenant: { id: 'tenant-2', name: '李四' } as never,
  });
  const lease3 = makeLease({
    id: 'lease-3',
    roomId: 'room-3',
    tenantId: 'tenant-3',
    room: {
      id: 'room-3',
      roomNo: '303',
      apartmentId: 'apt-1',
      status: 'OCCUPIED',
      apartment: { id: 'apt-1', name: '幸福公寓' },
    } as never,
    tenant: { id: 'tenant-3', name: '王五' } as never,
  });
  const lease4 = makeLease({
    id: 'lease-4',
    roomId: 'room-4',
    tenantId: 'tenant-4',
    room: {
      id: 'room-4',
      roomNo: '404',
      apartmentId: 'apt-1',
      status: 'OCCUPIED',
      apartment: { id: 'apt-1', name: '幸福公寓' },
    } as never,
    tenant: { id: 'tenant-4', name: '赵六' } as never,
  });

  const billA = makeBill({
    id: 'bill-a',
    leaseId: 'lease-1',
    dueDate: daysAgo(5),
    totalAmount: 2000,
    paidAmount: 500,
    lease: lease1,
  });
  const billB = makeBill({
    id: 'bill-b',
    leaseId: 'lease-1',
    status: 'PENDING',
    totalAmount: 100,
    paidAmount: 0,
    dueDate: daysFromNow(10),
    billingDate: daysAgo(3),
    lease: lease1,
  });
  const billC = makeBill({
    id: 'bill-c',
    leaseId: 'lease-2',
    totalAmount: 800,
    paidAmount: 0,
    dueDate: daysFromNow(3),
    lease: lease2,
  });
  const billD = makeBill({
    id: 'bill-d',
    leaseId: 'lease-3',
    status: 'PAID',
    totalAmount: 600,
    paidAmount: 600,
    lease: lease3,
  });
  const billE = makeBill({
    id: 'bill-e',
    leaseId: 'lease-4',
    status: 'PENDING',
    totalAmount: 120,
    paidAmount: 0,
    dueDate: daysFromNow(10),
    lease: lease4,
  });
  return { billA, billB, billC, billD, billE, lease1 };
}

/** 与服务端 summarizeLeaseGroup 口径一致的测试辅助：汇总单个租约的未结账单为分组 */
function summarizeGroup(leaseId: string, bills: Bill[]): LeaseBillGroupDto {
  const dueDates = bills
    .map((b) => b.dueDate)
    .filter((d): d is string => !!d)
    .sort();
  const totalRemaining = bills.reduce((sum, b) => sum + billRemaining(b), 0);
  return {
    leaseId,
    roomNo: bills[0]?.lease?.room?.roomNo ?? '',
    apartmentName: bills[0]?.lease?.room?.apartment?.name ?? '',
    tenantName: bills[0]?.lease?.tenant?.name ?? '',
    unsettled: bills,
    pendingCount: bills.filter((b) => b.status === 'PENDING').length,
    // 服务端口径：可收含待抄表账单的已确认应收（b88dab3 起 PENDING 计入可收）
    totalRemaining,
    collectibleRemaining: totalRemaining,
    hasOverdue: bills.some(isOverdueBill),
    maxOverdueDays: Math.max(
      0,
      ...bills.map((b) => (isOverdueBill(b) ? overdueDays(b) : 0)),
    ),
    earliestDueDate: dueDates[0] ?? null,
  };
}

/** 与服务端 lease-groups 口径一致的测试辅助：按租约聚合未结账单，逾期分组置顶 */
function buildGroups(bills: Bill[]): LeaseBillGroupDto[] {
  const byLease = new Map<string, Bill[]>();
  for (const bill of bills) {
    if (!isUnsettled(bill)) continue;
    const list = byLease.get(bill.leaseId) ?? [];
    list.push(bill);
    byLease.set(bill.leaseId, list);
  }
  return [...byLease.entries()]
    .map(([leaseId, leaseBills]) => summarizeGroup(leaseId, leaseBills))
    .sort((a, b) => {
      if (a.hasOverdue !== b.hasOverdue) return a.hasOverdue ? -1 : 1;
      if (a.hasOverdue && b.hasOverdue)
        return b.maxOverdueDays - a.maxOverdueDays;
      return (a.earliestDueDate ?? '').localeCompare(b.earliestDueDate ?? '');
    });
}

/** 与服务端 status-counts 口径一致的测试辅助 */
function buildCounts(bills: Bill[]) {
  return {
    all: bills.length,
    overdue: bills.filter(isOverdueBill).length,
    unpaid: bills.filter(isUnsettled).length,
    unverified: bills.filter(isUnverifiedBill).length,
    paid: bills.filter((b) => b.status === 'PAID').length,
  };
}

const paymentMock = createMutationMock();
const leasePaymentMock = createMutationMock();
const generateMock = createMutationMock();
const readingMock = createMutationMock();
const batchReadingMock = createMutationMock<{
  data: UtilityReadingBatchItemResultDto[];
}>();
const retryMock = createMutationMock();
const writeOffMock = createMutationMock();
const voidMock = createMutationMock();
const removeMock = createMutationMock();
const reversePaymentMock = createMutationMock();

const billsQuery = createQueryMock<{ items: unknown[]; total: number }>({
  items: [],
  total: 0,
});
const groupsQuery = createQueryMock<{ items: unknown[]; total: number }>({
  items: [],
  total: 0,
});
const countsQuery = createQueryMock({
  all: 0,
  overdue: 0,
  unpaid: 0,
  unverified: 0,
  paid: 0,
});
const apartmentsQuery = createQueryMock([{ id: 'apt-1', name: '幸福公寓' }]);
const leasesQuery = createQueryMock({ items: [] });
const readingsQuery = createQueryMock({ items: [] });

/**
 * 挂载页面：账单/分组/计数三个查询 mock 均按服务端口径从同一组账单派生，
 * total 可由 totalOverride 覆盖以模拟多页数据。
 */
function setupPage(
  bills: Bill[],
  options: { route?: string; billsTotal?: number; groupsTotal?: number } = {},
) {
  billsQuery.hook.mockImplementation(() => ({
    data: { data: { items: bills, total: options.billsTotal ?? bills.length } },
    isLoading: false,
    isSuccess: true,
    refetch: billsQuery.refetch,
  }));
  groupsQuery.hook.mockImplementation(() => {
    const groups = buildGroups(bills);
    return {
      data: {
        data: { items: groups, total: options.groupsTotal ?? groups.length },
      },
      isLoading: false,
      isSuccess: true,
      refetch: groupsQuery.refetch,
    };
  });
  countsQuery.hook.mockImplementation(() => ({
    data: { data: buildCounts(bills) },
    isLoading: false,
    isSuccess: true,
    refetch: countsQuery.refetch,
  }));
  renderWithProviders(<BillListPage />, { route: options.route ?? '/bills' });
}

/** 最近一次调用列表/分组 hook 时传入的查询参数 */
function lastListParams() {
  const call = billsQuery.hook.mock.calls.at(-1) as unknown as [
    Record<string, unknown>,
  ];
  return call[0];
}
function lastGroupParams() {
  const call = groupsQuery.hook.mock.calls.at(-1) as unknown as [
    Record<string, unknown>,
  ];
  return call[0];
}

beforeEach(() => {
  mockHook(useBillsControllerList, billsQuery.hook);
  mockHook(useBillsControllerLeaseGroups, groupsQuery.hook);
  mockHook(useBillsControllerStatusCounts, countsQuery.hook);
  mockHook(useApartmentsControllerList, apartmentsQuery.hook);
  mockHook(useLeasesControllerList, leasesQuery.hook);
  mockHook(useMeterReadingsControllerList, readingsQuery.hook);
  mockHook(useBillsControllerGenerate, generateMock.hook);
  mockHook(useBillsControllerRecordPayment, paymentMock.hook);
  mockHook(useLeasePaymentsControllerRecordLeasePayment, leasePaymentMock.hook);
  mockHook(useBillsControllerApplyUtilityReading, readingMock.hook);
  mockHook(useBillsControllerApplyUtilityReadingBatch, batchReadingMock.hook);
  mockHook(useBillsControllerRetryBilling, retryMock.hook);
  mockHook(useBillsControllerWriteOff, writeOffMock.hook);
  mockHook(useBillsControllerVoid, voidMock.hook);
  mockHook(useBillsControllerRemove, removeMock.hook);
  mockHook(usePaymentsControllerReverse, reversePaymentMock.hook);
});

/** 找到包含指定文本的表格行（文本需在当前视图内唯一） */
function rowOf(marker: string | RegExp) {
  const cell = screen.getByText(marker);
  return cell.closest('tr') as HTMLElement;
}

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

describe('BillListPage 按房间视图（默认）', () => {
  it('按租约聚合未结账单，展示笔数与合计待收', () => {
    const { billA, billB, billC, billE } = buildBills();
    setupPage([billA, billB, billC, billE]);

    // l1 分组：2 笔未结（含 1 笔待抄表），合计 1500 + 100 = 1600
    expect(within(rowOf('101')).getByText('2 笔未结')).toBeInTheDocument();
    expect(within(rowOf('101')).getByText(/含 1 笔待抄表/)).toBeInTheDocument();
    expect(within(rowOf('101')).getByText('1,600.00')).toBeInTheDocument();
    expect(within(rowOf('202')).getByText('1 笔未结')).toBeInTheDocument();
    expect(within(rowOf('202')).getByText('800.00')).toBeInTheDocument();
  });

  it('逾期分组置顶并标注逾期天数', () => {
    const { billA, billB, billC, billE } = buildBills();
    setupPage([billA, billB, billC, billE]);

    const overdueRow = rowOf('101');
    expect(within(overdueRow).getByText(/逾期 5 天/)).toBeInTheDocument();
    // 逾期分组（101）在正常分组（202）之前
    const rows = tableRows();
    expect(rows[0].textContent).toContain('101');
    expect(rows[1].textContent).toContain('202');
  });

  it('已结清账单不进入按房间分组', () => {
    const { billA, billB, billC, billD, billE } = buildBills();
    setupPage([billA, billB, billC, billD, billE]);
    expect(screen.queryByText('303')).not.toBeInTheDocument();
  });

  it('分组账单列表中退租结算账单注明「退租结算」，不按账期展示', () => {
    const { billA, billB, billC, billE } = buildBills();
    const settlement = makeBill({
      id: 'bill-s',
      leaseId: 'lease-1',
      source: 'SETTLEMENT',
      billingDate: '2026-08-15',
      totalAmount: 300,
      confirmedAmount: 300,
      items: [
        {
          id: 'item-s',
          billId: 'bill-s',
          category: 'UTILITY',
          name: '水电',
          amount: 300,
        } as Bill['items'][number],
      ],
    });
    setupPage([billA, billB, billC, billE, settlement]);

    // 组内账单按账期从旧到新：两笔周期账单 + 退租结算账单
    expect(
      within(rowOf('101')).getByText(
        `${dayjs(daysAgo(10)).format('YYYY-MM')} 账期、` +
          `${dayjs(daysAgo(3)).format('YYYY-MM')} 账期、` +
          '退租结算（2026-08）',
      ),
    ).toBeInTheDocument();
  });

  it('全部账单待抄表的分组：已确认金额仍可一键收款', () => {
    const { billA, billB, billC, billE } = buildBills();
    setupPage([billA, billB, billC, billE]);

    const btn = within(rowOf('404')).getByRole('button', {
      name: '一键收款',
    });
    // 待抄表账单的已确认应收计入可收（先收已确认金额），一键收款可用
    expect(btn).toBeEnabled();
    expect(within(rowOf('404')).getByText('待抄表')).toBeInTheDocument();
    expect(within(rowOf('404')).getByText('120.00')).toBeInTheDocument();
  });

  it('分段计数来自服务端计数接口：全部 5 / 逾期 1 / 待收 4 / 已结清 1', () => {
    const { billA, billB, billC, billD, billE } = buildBills();
    setupPage([billA, billB, billC, billD, billE]);

    expect(screen.getByRole('radio', { name: /全部.*5/ })).toBeInTheDocument();
    expect(
      screen.getByRole('radio', { name: /仅看逾期.*1/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /待收.*4/ })).toBeInTheDocument();
    expect(
      screen.getByRole('radio', { name: /已结清.*1/ }),
    ).toBeInTheDocument();
  });

  it('翻页：向服务端请求对应页码', async () => {
    const { billA, billB, billC, billE } = buildBills();
    setupPage([billA, billB, billC, billE], { groupsTotal: 40 });
    await userEvent.click(screen.getByTitle('2'));
    await waitFor(() => expect(lastGroupParams()).toMatchObject({ page: 2 }));
  });
});

describe('BillListPage 按账单视图', () => {
  async function switchToBillView() {
    await clickSegment('按账单');
  }

  // 首次切换到按账单视图需整表重渲染，jsdom 下单测约 3 秒，并发负载下放宽超时上限
  it(
    'UNPAID 显示收款、PENDING 显示补读数、PAID 仅明细',
    { timeout: 15000 },
    async () => {
      const { billA, billB, billC, billD, billE } = buildBills();
      setupPage([billA, billB, billC, billD, billE]);
      await switchToBillView();

      // billA（101，逾期）与 billC（202）为 UNPAID
      expect(
        within(rowOf(/已逾期 5 天/)).getByRole('button', { name: '收款' }),
      );
      expect(within(rowOf('202')).getByRole('button', { name: '收款' }));
      // billB（101，PENDING）与 billE（404）为待抄表
      expect(screen.getAllByRole('button', { name: '补读数' })).toHaveLength(2);
      // billD（303，PAID）无收款/补读数，仅明细
      expect(
        within(rowOf('303')).queryByRole('button', { name: '收款' }),
      ).not.toBeInTheDocument();
      expect(
        within(rowOf('303')).queryByRole('button', { name: '补读数' }),
      ).not.toBeInTheDocument();
      expect(within(rowOf('303')).getByRole('button', { name: '明细' }));
    },
  );

  it('逾期账单行显示已逾期天数', async () => {
    const { billA, billB, billC, billD, billE } = buildBills();
    setupPage([billA, billB, billC, billD, billE]);
    await switchToBillView();
    expect(within(rowOf(/已逾期 5 天/)).getByText(/已逾期 5 天/));
  });

  it('类型列标注账单来源（周期账单 / 退租结算）', async () => {
    const { billA, billC } = buildBills();
    const settlementLease = makeLease({
      id: 'lease-s',
      roomId: 'room-s',
      tenantId: 'tenant-s',
      room: {
        id: 'room-s',
        roomNo: '303',
        apartmentId: 'apt-1',
        status: 'VACANT',
        apartment: { id: 'apt-1', name: '幸福公寓' },
      } as never,
      tenant: { id: 'tenant-s', name: '王五' } as never,
    });
    const settlement = makeBill({
      id: 'bill-s',
      leaseId: 'lease-s',
      source: 'SETTLEMENT',
      billingDate: '2026-09-15',
      totalAmount: 300,
      confirmedAmount: 300,
      lease: settlementLease,
    });
    setupPage([billA, billC, settlement]);
    await switchToBillView();

    expect(within(rowOf('101')).getByText('周期账单')).toBeInTheDocument();
    expect(within(rowOf('202')).getByText('周期账单')).toBeInTheDocument();
    expect(within(rowOf('303')).getByText('退租结算')).toBeInTheDocument();
  });

  it('切换待收分段：向服务端请求 unsettled 筛选', async () => {
    const { billA, billB, billC, billD, billE } = buildBills();
    setupPage([billA, billB, billC, billD, billE]);
    await switchToBillView();
    await clickSegment(/待收/);
    await waitFor(() =>
      expect(lastListParams()).toMatchObject({ unsettled: true, page: 1 }),
    );
  });

  it('关键词输入防抖后作为服务端筛选参数（列表 + 计数）', async () => {
    const { billA, billB, billC, billD, billE } = buildBills();
    setupPage([billA, billB, billC, billD, billE]);
    await switchToBillView();
    await userEvent.type(
      screen.getByPlaceholderText('请输入房间号或租客姓名'),
      '202',
    );
    await waitFor(() =>
      expect(lastListParams()).toMatchObject({ keyword: '202', page: 1 }),
    );
    const countsCall = countsQuery.hook.mock.calls.at(-1) as unknown as [
      Record<string, unknown>,
    ];
    expect(countsCall[0]).toMatchObject({ keyword: '202' });
  });

  it('翻页：向服务端请求对应页码', async () => {
    const { billA, billB, billC, billD, billE } = buildBills();
    setupPage([billA, billB, billC, billD, billE], { billsTotal: 40 });
    await switchToBillView();
    await userEvent.click(screen.getByTitle('2'));
    await waitFor(() => expect(lastListParams()).toMatchObject({ page: 2 }));
  });
});

describe('BillListPage 单笔收款流', () => {
  // 按账单视图切到 billA（101 逾期 UNPAID）行
  async function openPaymentModal() {
    await clickSegment('按账单');
    await userEvent.click(
      within(rowOf(/已逾期 5 天/)).getByRole('button', { name: '收款' }),
    );
    await screen.findByText('收款登记');
  }

  it('点收款打开弹窗，默认金额为待收余额', async () => {
    const { billA, billB, billC, billD, billE } = buildBills();
    setupPage([billA, billB, billC, billD, billE]);
    await openPaymentModal();

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('待收金额')).toBeInTheDocument();
    expect(within(dialog).getByText('1,500.00')).toBeInTheDocument();
    expect(screen.getAllByRole('spinbutton')[0]).toHaveDisplayValue('1500.00');
  });

  it('部分收款：修改金额后确认携带正确 payload', async () => {
    const { billA, billB, billC, billD, billE } = buildBills();
    setupPage([billA, billB, billC, billD, billE]);
    await openPaymentModal();

    const amountInput = screen.getAllByRole('spinbutton')[0];
    await userEvent.clear(amountInput);
    await userEvent.type(amountInput, '800');
    await userEvent.click(screen.getByRole('button', { name: /确认收款/ }));

    await waitFor(() =>
      expect(paymentMock.mutate).toHaveBeenCalledWith({
        id: 'bill-a',
        data: {
          amount: 800,
          discountAmount: 0,
          method: 'WECHAT',
          note: undefined,
          paidAt: dayjs().format('YYYY-MM-DD'),
        },
      }),
    );
  });

  it('收款成功提示并关闭弹窗、刷新列表与计数', async () => {
    const { billA, billB, billC, billD, billE } = buildBills();
    setupPage([billA, billB, billC, billD, billE]);
    await openPaymentModal();

    paymentMock.triggerSuccess({ data: {} });
    expect(await screen.findByText('收款成功')).toBeInTheDocument();
    expect(billsQuery.refetch).toHaveBeenCalled();
    expect(countsQuery.refetch).toHaveBeenCalled();
    // jsdom 不触发 transitionend，关闭后 DOM 停留在 leave 态：以 leave 类判定弹窗已关闭
    await waitFor(() =>
      expect(document.querySelector('.ant-modal')?.className).toContain(
        'ant-zoom-leave',
      ),
    );
  });
});

describe('BillListPage 合并收款流（按房间一次收齐）', () => {
  it('一键收款默认金额回填合计待收（含待抄表账单）', async () => {
    const { billA, billB, billC, billE } = buildBills();
    setupPage([billA, billB, billC, billE]);
    await userEvent.click(
      within(rowOf('101')).getByRole('button', { name: '一键收款' }),
    );

    expect(await screen.findByText('一次收齐')).toBeInTheDocument();
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/合计待收/)).toBeInTheDocument();
    expect(within(dialog).getByText(/含 1 笔待抄表/)).toBeInTheDocument();
    // 合计待收 1600 = billA 1500 + 待抄表 billE 100，默认回填进金额输入框
    expect(screen.getAllByRole('spinbutton')[0]).toHaveDisplayValue('1600.00');
  });

  it('一次收齐弹窗中退租结算账单注明「退租结算」', async () => {
    const { billA, billB, billC, billE } = buildBills();
    const settlement = makeBill({
      id: 'bill-s',
      leaseId: 'lease-1',
      source: 'SETTLEMENT',
      billingDate: '2026-08-15',
      totalAmount: 300,
      confirmedAmount: 300,
    });
    setupPage([billA, billB, billC, billE, settlement]);
    await userEvent.click(
      within(rowOf('101')).getByRole('button', { name: '一键收款' }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/退租结算（2026-08）/)).toBeInTheDocument();
  });

  it('确认后按租约发起合并收款', async () => {
    const { billA, billB, billC, billE } = buildBills();
    setupPage([billA, billB, billC, billE]);
    await userEvent.click(
      within(rowOf('101')).getByRole('button', { name: '一键收款' }),
    );
    await screen.findByText('一次收齐');

    await userEvent.click(screen.getByRole('button', { name: /确认收款/ }));
    await waitFor(() => expect(leasePaymentMock.mutate).toHaveBeenCalled());
    const call = leasePaymentMock.mutate.mock.calls.at(-1)?.[0] as {
      id: string;
      data: { amount: number; method: string };
    };
    expect(call.id).toBe('lease-1');
    expect(call.data).toMatchObject({ amount: 1600, method: 'WECHAT' });
  });

  it('合并收款成功提示自动分摊', async () => {
    const { billA, billB, billC, billE } = buildBills();
    setupPage([billA, billB, billC, billE]);
    await userEvent.click(
      within(rowOf('101')).getByRole('button', { name: '一键收款' }),
    );
    await screen.findByText('一次收齐');

    leasePaymentMock.triggerSuccess({ data: {} });
    expect(
      await screen.findByText('收款成功，已按账期自动分摊销账'),
    ).toBeInTheDocument();
    expect(groupsQuery.refetch).toHaveBeenCalled();
  });
});

describe('BillListPage 按房间补读数流', () => {
  /** 按房间补录 fixture：lease-1 两笔待抄表（含水电条目，账期一旧一新）+ lease-2 一笔正常待收 */
  function buildBackfillBills() {
    const lease1 = makeLease();
    const lease2 = makeLease({
      id: 'lease-2',
      roomId: 'room-2',
      tenantId: 'tenant-2',
      room: {
        id: 'room-2',
        roomNo: '202',
        apartmentId: 'apt-1',
        status: 'OCCUPIED',
        apartment: { id: 'apt-1', name: '幸福公寓' },
      } as never,
      tenant: { id: 'tenant-2', name: '李四' } as never,
    });
    const makeItems = (id: string, utilityStart: string, utilityEnd: string) =>
      [
        {
          id: `${id}-rent`,
          billId: id,
          category: 'RENT',
          name: '房租',
          amount: 2000,
          periodStart: utilityStart,
          periodEnd: utilityEnd,
        },
        {
          id: `${id}-water`,
          billId: id,
          category: 'UTILITY',
          name: '水费',
          amount: 0,
          periodStart: utilityStart,
          periodEnd: utilityEnd,
        },
        {
          id: `${id}-power`,
          billId: id,
          category: 'UTILITY',
          name: '电费',
          amount: 0,
          periodStart: utilityStart,
          periodEnd: utilityEnd,
        },
      ] as never;
    const billOld = makeBill({
      id: 'bill-old',
      leaseId: 'lease-1',
      status: 'PENDING',
      totalAmount: 2000,
      billingDate: daysAgo(35),
      dueDate: daysFromNow(10),
      items: makeItems('bill-old', daysAgo(65), daysAgo(36)),
      lease: lease1,
    });
    const billNew = makeBill({
      id: 'bill-new',
      leaseId: 'lease-1',
      status: 'PENDING',
      totalAmount: 2000,
      billingDate: daysAgo(5),
      dueDate: daysFromNow(10),
      items: makeItems('bill-new', daysAgo(35), daysAgo(6)),
      lease: lease1,
    });
    const billNormal = makeBill({
      id: 'bill-normal',
      leaseId: 'lease-2',
      totalAmount: 800,
      dueDate: daysFromNow(3),
      lease: lease2,
    });
    return { billOld, billNew, billNormal };
  }

  /** 覆盖抄表查询 mock：返回早于各期起点的最新水/电读数（水 100 / 电 200） */
  function stubReadings() {
    const hook = vi.fn(() => ({
      data: {
        data: {
          items: [
            {
              meter: { type: 'WATER' },
              value: 100,
              month: daysAgo(70),
              leaseId: 'lease-1',
            },
            {
              meter: { type: 'POWER' },
              value: 200,
              month: daysAgo(70),
              leaseId: 'lease-1',
            },
          ],
          total: 2,
        },
      },
      isLoading: false,
      isSuccess: true,
      refetch: vi.fn(),
    }));
    mockHook(useMeterReadingsControllerList, hook);
  }

  /** 打开 101 房间的按房间补录弹窗，返回弹窗元素 */
  async function openBackfillModal() {
    const bills = buildBackfillBills();
    stubReadings();
    setupPage([bills.billOld, bills.billNew, bills.billNormal]);
    await userEvent.click(
      within(rowOf('101')).getByRole('button', { name: '补读数' }),
    );
    return screen.findByRole('dialog');
  }

  it('含待抄表账单的分组显示补读数按钮，无待抄表分组不显示', () => {
    const { billOld, billNew, billNormal } = buildBackfillBills();
    setupPage([billOld, billNew, billNormal]);

    expect(
      within(rowOf('101')).getByRole('button', { name: '补读数' }),
    ).toBeInTheDocument();
    expect(
      within(rowOf('202')).queryByRole('button', { name: '补读数' }),
    ).not.toBeInTheDocument();
  });

  it('打开弹窗单页列出全部期次，首期预填历史读数', async () => {
    const dialog = await openBackfillModal();

    // 两期同时展示（按账期从旧到新）
    expect(within(dialog).getAllByText(/账期 · 上期月份/)).toHaveLength(2);
    expect(within(dialog).getAllByText(/账期 · 上期月份/)[0]).toHaveTextContent(
      `${dayjs(daysAgo(35)).format('YYYY-MM')}账期`,
    );
    expect(within(dialog).getByText(/共 2 期待补录/)).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: '✓ 提交全部期次' }),
    ).toBeInTheDocument();

    // 表单字段顺序：每期 水上期 / 水本期 / 电上期 / 电本期，共两期 8 个输入框
    const inputs = within(dialog).getAllByRole('spinbutton');
    expect(inputs).toHaveLength(8);
    await waitFor(() => expect(inputs[0]).toHaveDisplayValue(/100/));
    expect(inputs[2]).toHaveDisplayValue(/200/);
    expect(inputs[1]).toHaveDisplayValue('');
    expect(inputs[3]).toHaveDisplayValue('');
    // 第二期上期待链式带入，初始为空
    expect(inputs[4]).toHaveDisplayValue('');
  });

  it('上一期本期读数自动带入下一期上期', async () => {
    const dialog = await openBackfillModal();
    const inputs = within(dialog).getAllByRole('spinbutton');
    await userEvent.type(inputs[1], '110');
    await userEvent.type(inputs[3], '250');
    await waitFor(() => expect(inputs[4]).toHaveDisplayValue(/110/));
    await waitFor(() => expect(inputs[6]).toHaveDisplayValue(/250/));
  });

  it('一次提交全部期次：成功后关闭弹窗并刷新列表', async () => {
    const dialog = await openBackfillModal();
    groupsQuery.refetch.mockClear();

    // 第一期：水 100→110、电 200→250
    const inputs = within(dialog).getAllByRole('spinbutton');
    await userEvent.type(inputs[1], '110');
    await userEvent.type(inputs[3], '250');
    // 第二期：上期已链式带入，水 110→120、电 250→300
    await waitFor(() => expect(inputs[4]).toHaveDisplayValue(/110/));
    await userEvent.type(inputs[5], '120');
    await userEvent.type(inputs[7], '300');
    await userEvent.click(
      within(dialog).getByRole('button', { name: '✓ 提交全部期次' }),
    );

    await waitFor(() =>
      expect(batchReadingMock.mutate).toHaveBeenCalledWith({
        data: {
          items: [
            {
              billId: 'bill-old',
              previousWater: 100,
              currentWater: 110,
              previousPower: 200,
              currentPower: 250,
            },
            {
              billId: 'bill-new',
              previousWater: 110,
              currentWater: 120,
              previousPower: 250,
              currentPower: 300,
            },
          ],
        },
      }),
    );
    batchReadingMock.triggerSuccess({
      data: [
        { billId: 'bill-old', success: true },
        { billId: 'bill-new', success: true },
      ],
    });

    expect(
      await screen.findByText('读数已补录，账单已转为待收'),
    ).toBeInTheDocument();
    expect(groupsQuery.refetch).toHaveBeenCalled();
    // jsdom 不触发 transitionend，关闭后 DOM 停留在 leave 态：以 leave 类判定弹窗已关闭
    await waitFor(() =>
      expect(document.querySelector('.ant-modal')?.className).toContain(
        'ant-zoom-leave',
      ),
    );
  });

  it('部分期次失败标注原因，取消时仍刷新列表', async () => {
    const dialog = await openBackfillModal();
    groupsQuery.refetch.mockClear();

    const inputs = within(dialog).getAllByRole('spinbutton');
    await userEvent.type(inputs[1], '110');
    await userEvent.type(inputs[3], '250');
    await waitFor(() => expect(inputs[4]).toHaveDisplayValue(/110/));
    await userEvent.type(inputs[5], '120');
    await userEvent.type(inputs[7], '300');
    await userEvent.click(
      within(dialog).getByRole('button', { name: '✓ 提交全部期次' }),
    );
    await waitFor(() => expect(batchReadingMock.mutate).toHaveBeenCalled());
    batchReadingMock.triggerSuccess({
      data: [
        { billId: 'bill-old', success: true },
        { billId: 'bill-new', success: false, error: '该表当日已有读数' },
      ],
    });

    // 失败期次标注原因，弹窗保留可修正重交
    expect(
      await within(dialog).findByText('该表当日已有读数'),
    ).toBeInTheDocument();
    expect(groupsQuery.refetch).toHaveBeenCalled();

    // 取消关闭：已保存的首期仍触发刷新
    groupsQuery.refetch.mockClear();
    await userEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(groupsQuery.refetch).toHaveBeenCalled();
  });
});

describe('BillListPage URL 参数', () => {
  it('?overdue=1 进入逾期筛选：两视图都带 overdue 参数', async () => {
    const { billA, billB, billC, billD, billE } = buildBills();
    setupPage([billA, billB, billC, billD, billE], {
      route: '/bills?overdue=1',
    });
    // 默认按房间视图：分组查询带 overdue=true
    expect(lastGroupParams()).toMatchObject({ overdue: true });
    // 切到按账单视图：列表查询带 overdue=true
    await clickSegment('按账单');
    await waitFor(() =>
      expect(lastListParams()).toMatchObject({ overdue: true }),
    );
  });

  it('?collect=1 进入待收分段并提示引导', async () => {
    const { billA, billB, billC, billD, billE } = buildBills();
    setupPage([billA, billB, billC, billD, billE], {
      route: '/bills?collect=1',
    });
    expect(
      await screen.findByText('请选择一笔待收账单后点击「收款」'),
    ).toBeInTheDocument();
  });

  it('?leaseId= 作为服务端筛选参数，关闭标签后移除', async () => {
    const { billA, billB, billC } = buildBills();
    setupPage([billA, billB, billC], {
      route: '/bills?collect=1&leaseId=lease-2',
    });

    // 按房间视图（默认）：分组查询带 leaseId，筛选栏出现租约标签
    expect(lastGroupParams()).toMatchObject({ leaseId: 'lease-2' });
    expect(screen.getByText('仅显示该租约的账单')).toBeInTheDocument();

    // 关闭租约标签 → 请求不再带 leaseId
    await userEvent.click(
      document.querySelector('.ant-tag-close-icon') as HTMLElement,
    );
    await waitFor(() => expect(lastGroupParams().leaseId).toBeUndefined());
    expect(screen.queryByText('仅显示该租约的账单')).not.toBeInTheDocument();
  });
});

describe('BillListPage 明细抽屉', () => {
  it('明细展示账单详情，部分收款账单不提供作废/删除入口', async () => {
    const { billA, billB, billC, billD, billE } = buildBills();
    setupPage([billA, billB, billC, billD, billE]);
    await clickSegment('按账单');
    await userEvent.click(
      within(rowOf(/已逾期 5 天/)).getByRole('button', { name: '明细' }),
    );

    expect(await screen.findByText('账单明细')).toBeInTheDocument();
    const drawer = screen.getByRole('dialog');
    expect(within(drawer).getByText('张三')).toBeInTheDocument();
    expect(within(drawer).getByText('应收金额')).toBeInTheDocument();
    // 无水电条目 → 不提供读数补录/重新出账
    expect(
      within(drawer).queryByRole('button', { name: '读数补录' }),
    ).not.toBeInTheDocument();
    expect(
      within(drawer).queryByRole('button', { name: '重新出账' }),
    ).not.toBeInTheDocument();
    // 未结且有余额 → 提供核销
    expect(
      within(drawer).getByRole('button', { name: '核销' }),
    ).toBeInTheDocument();
    // 已有实收 500 → 不允许作废（作废只清应收却留下已收，须先冲正）
    expect(
      within(drawer).queryByRole('button', { name: '作废' }),
    ).not.toBeInTheDocument();
  });

  it('未收款的未结账单提供作废入口', async () => {
    const { billC, billD } = buildBills();
    setupPage([billC, billD]);
    await clickSegment('按账单');
    await userEvent.click(
      within(rowOf('202')).getByRole('button', { name: '明细' }),
    );

    const drawer = await screen.findByRole('dialog');
    expect(
      within(drawer).getByRole('button', { name: '作废' }),
    ).toBeInTheDocument();
  });

  it('明细列出收款流水，可对未冲正流水发起冲正', async () => {
    const { billA } = buildBills();
    billA.payments = [
      makePayment({ id: 'pay-a', billId: 'bill-a', amount: 500 }),
    ];
    setupPage([billA]);
    await clickSegment('按账单');
    await userEvent.click(
      within(rowOf(/已逾期 5 天/)).getByRole('button', { name: '明细' }),
    );

    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText('收款流水')).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole('button', { name: '冲正' }));

    const modal = await screen.findByText('收款流水冲正');
    expect(modal).toBeInTheDocument();
    expect(screen.getByLabelText('冲正原因')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('冲正原因'), '金额记错');
    await userEvent.click(screen.getByRole('button', { name: /确认冲正/ }));

    expect(reversePaymentMock.mutate).toHaveBeenCalledWith({
      id: 'pay-a',
      data: { note: '金额记错' },
    });
  });

  it('已冲正/红冲流水不提供冲正入口，并标注状态', async () => {
    const { billA } = buildBills();
    billA.payments = [
      makePayment({
        id: 'pay-b',
        billId: 'bill-a',
        amount: 500,
        reversedAt: daysAgo(1),
      }),
      makePayment({
        id: 'pay-c',
        billId: 'bill-a',
        amount: -500,
        reversalOfId: 'pay-b',
        paidAt: daysAgo(1),
      }),
    ];
    setupPage([billA]);
    await clickSegment('按账单');
    await userEvent.click(
      within(rowOf(/已逾期 5 天/)).getByRole('button', { name: '明细' }),
    );

    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText('已冲正')).toBeInTheDocument();
    expect(within(drawer).getByText('红冲流水')).toBeInTheDocument();
    expect(
      within(drawer).queryByRole('button', { name: '冲正' }),
    ).not.toBeInTheDocument();
  });
});
