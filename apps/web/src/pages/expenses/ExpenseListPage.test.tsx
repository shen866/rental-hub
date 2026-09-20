import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  useApartmentsControllerListOptions,
  useExpensesControllerGetById,
  useExpensesControllerList,
  useExpensesControllerPay,
  useExpensesControllerRecordUtilityBill,
  useExpensesControllerRemove,
  useExpensesControllerVoid,
  useMasterLeasesControllerList,
  useMasterMeterReadingsControllerRecord,
  useMeterReadingsControllerList,
} from '@rental-hub/api-client';
import type { Expense, ExpenseItem } from '@rental-hub/api-client';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import { makeDisbursement, makeExpense } from '../../test/factories';
import ExpenseListPage from './ExpenseListPage';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return {
    ...actual,
    useExpensesControllerList: vi.fn(),
    useMasterLeasesControllerList: vi.fn(),
    useApartmentsControllerListOptions: vi.fn(),
    useExpensesControllerPay: vi.fn(),
    useExpensesControllerVoid: vi.fn(),
    useExpensesControllerRemove: vi.fn(),
    useExpensesControllerRecordUtilityBill: vi.fn(),
    useExpensesControllerGetById: vi.fn(),
    useMasterMeterReadingsControllerRecord: vi.fn(),
    useMeterReadingsControllerList: vi.fn(),
  };
});

const listMock = createQueryMock({ items: [], total: 0 });
const masterLeasesMock = createQueryMock({ items: [], total: 0 });
const apartmentsMock = createQueryMock({ items: [], total: 0 });
const readingsMock = createQueryMock({ items: [], total: 0 });
const detailMock = createQueryMock(makeExpense());
const payMock = createMutationMock();
const voidMock = createMutationMock();
const removeMock = createMutationMock();
const recordUtilityBillMock = createMutationMock();
const recordReadingMock = createMutationMock();

/** 应付 fixture：METERED 待抄表 + LANDLORD_BILL 待录账 + 已付 */
function buildExpenses() {
  const rentItem: ExpenseItem = {
    id: 'item-rent',
    expenseId: 'exp-metered',
    category: 'RENT',
    name: '整租租金',
    amount: 3000,
    periodStart: '2026-08-01',
    periodEnd: '2026-08-31',
    note: null,
    createdAt: '2026-08-01',
  } as ExpenseItem;
  const meteredPending = makeExpense({
    id: 'exp-metered',
    status: 'PENDING',
    totalAmount: 3000,
    items: [rentItem],
    masterLease: {
      id: 'ml-1',
      apartmentId: 'apt-1',
      utilityBillingMode: 'METERED',
      apartment: { id: 'apt-1', name: '幸福公寓' },
      landlord: { id: 'landlord-1', name: '房东王' },
    } as Expense['masterLease'],
  });
  const landlordBillPending = makeExpense({
    id: 'exp-landlord-bill',
    status: 'PENDING',
    totalAmount: 3000,
    items: [rentItem],
    masterLease: {
      id: 'ml-2',
      apartmentId: 'apt-2',
      utilityBillingMode: 'LANDLORD_BILL',
      apartment: { id: 'apt-2', name: '安心公寓' },
      landlord: { id: 'landlord-2', name: '房东李' },
    } as Expense['masterLease'],
  });
  const paid = makeExpense({
    id: 'exp-paid',
    status: 'PAID',
    totalAmount: 3000,
    paidAmount: 3000,
    items: [rentItem],
    disbursements: [
      makeDisbursement({ id: 'disb-1', expenseId: 'exp-paid', amount: 3000 }),
    ],
  });
  return { meteredPending, landlordBillPending, paid };
}

function setupPage(expenses: Expense[]) {
  listMock.hook.mockReturnValue({
    data: { data: { items: expenses, total: expenses.length } },
    isLoading: false,
    isSuccess: true,
    refetch: listMock.refetch,
  });
  mockHook(useExpensesControllerList, listMock.hook);
  mockHook(useMasterLeasesControllerList, masterLeasesMock.hook);
  mockHook(useApartmentsControllerListOptions, apartmentsMock.hook);
  mockHook(useMeterReadingsControllerList, readingsMock.hook);
  mockHook(useExpensesControllerGetById, detailMock.hook);
  mockHook(useExpensesControllerPay, payMock.hook);
  mockHook(useExpensesControllerVoid, voidMock.hook);
  mockHook(useExpensesControllerRemove, removeMock.hook);
  mockHook(useExpensesControllerRecordUtilityBill, recordUtilityBillMock.hook);
  mockHook(useMasterMeterReadingsControllerRecord, recordReadingMock.hook);
  return renderWithProviders(<ExpenseListPage />);
}

function rowOf(text: string | RegExp) {
  const row = screen
    .getAllByRole('row')
    .find((r) => within(r).queryByText(text) !== null);
  expect(row).toBeDefined();
  return row!;
}

describe('ExpenseListPage', () => {
  it('状态列在金额列之前', () => {
    setupPage([]);
    const headers = screen
      .getAllByRole('columnheader')
      .map((th) => th.textContent ?? '');
    const statusIndex = headers.findIndex((h) => h.includes('状态'));
    const amountIndex = headers.findIndex((h) => h.includes('金额'));
    expect(statusIndex).toBeGreaterThanOrEqual(0);
    expect(amountIndex).toBeGreaterThan(statusIndex);
  });

  it('待抄表应付（抄表结算）提供补齐水电入口，待录账应付（房东直缴）提供录入水电账单入口', async () => {
    const { meteredPending, landlordBillPending } = buildExpenses();
    setupPage([meteredPending, landlordBillPending]);

    const meteredRow = await screen.findByText(/幸福公寓/);
    const meteredActions = within(meteredRow.closest('tr')!);
    expect(
      meteredActions.getByRole('button', { name: '补齐水电' }),
    ).toBeInTheDocument();
    expect(
      meteredActions.queryByRole('button', { name: '录入水电账单' }),
    ).not.toBeInTheDocument();

    const landlordRow = await screen.findByText(/安心公寓/);
    const landlordActions = within(landlordRow.closest('tr')!);
    expect(
      landlordActions.getByRole('button', { name: '录入水电账单' }),
    ).toBeInTheDocument();
    expect(
      landlordActions.queryByRole('button', { name: '补齐水电' }),
    ).not.toBeInTheDocument();
  }, 15000);

  it('补齐水电打开总表读数录入弹窗，提交按拿房合同录读数', async () => {
    const { meteredPending } = buildExpenses();
    setupPage([meteredPending]);

    await userEvent.click(
      within(rowOf(/幸福公寓/)).getByRole('button', { name: '补齐水电' }),
    );

    expect(await screen.findByText('补齐水电（幸福公寓）')).toBeInTheDocument();
    // 水表 / 电表本期读数（仅有的两个数字输入框）
    const inputs = screen.getAllByRole('spinbutton');
    expect(inputs).toHaveLength(2);
    await userEvent.type(inputs[0], '120');
    await userEvent.type(inputs[1], '340');
    await userEvent.click(screen.getByRole('button', { name: '提交' }));

    await waitFor(() => {
      expect(recordReadingMock.mutate).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'ml-1' }),
      );
    });
  }, 15000);

  it('详情抽屉展示基本信息、费用条目与付款流水', async () => {
    const { paid } = buildExpenses();
    detailMock.hook.mockReturnValue({
      data: { data: paid },
      isLoading: false,
      isSuccess: true,
      refetch: detailMock.refetch,
    });
    setupPage([paid]);

    await userEvent.click(
      within(rowOf(/幸福公寓/)).getByRole('button', { name: '详情' }),
    );

    expect(await screen.findByText('应付明细')).toBeInTheDocument();
    const drawer = screen.getByRole('dialog');
    expect(within(drawer).getByText('费用条目')).toBeInTheDocument();
    expect(within(drawer).getByText('付款流水')).toBeInTheDocument();
    expect(within(drawer).getByText('整租租金')).toBeInTheDocument();
    expect(within(drawer).getByText('应付金额')).toBeInTheDocument();
    // 描述项「已付」与表格列「已付 / 待付」同文，取描述项即可
    expect(within(drawer).getAllByText('已付').length).toBeGreaterThan(0);
  }, 15000);
});
