import { screen, waitFor } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import userEvent from '@testing-library/user-event';
import {
  useImportsControllerHandover,
  useImportsControllerHandoverBills,
  useImportsControllerPublish,
  useMeterReadingsControllerList,
} from '@rental-hub/api-client';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import { makeLease } from '../../test/factories';
import { LeaseHandoverDrawer, type HandoverLease } from './LeaseHandoverDrawer';

vi.mock('@rental-hub/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@rental-hub/api-client')>()),
  useImportsControllerHandover: vi.fn(),
  useImportsControllerHandoverBills: vi.fn(),
  useImportsControllerPublish: vi.fn(),
  useMeterReadingsControllerList: vi.fn(),
}));
const mutateAsync = vi.fn().mockResolvedValue({});
const publish = createMutationMock();
const readings = createQueryMock({ items: [], total: 0 });
const bills = createQueryMock({
  items: [
    {
      id: 'bill-1',
      historicalRef: 'B1',
      status: 'UNVERIFIED',
      totalAmount: 1800,
      billingDate: '2026-08-01',
    },
  ],
  total: 1,
});
const lease = {
  ...makeLease(),
  startDate: '2026-01-01',
  importHandover: {
    sourceName: '旧台账',
    leaseRef: 'L1',
    batchId: 'batch',
    cutoffDate: '2026-09-01',
    termType: '待核实',
    occupancy: '在住',
    managementStatus: 'STAGED',
    rentKnown: true,
    cycleKnown: true,
    rentFrom: null,
    waterBillingMode: 'INCLUDED',
    powerBillingMode: 'INCLUDED',
    depositKnown: true,
    keyDepositKnown: true,
  },
} as HandoverLease;

/** 模拟列表关闭抽屉、使用缓存数据重新打开同一租约。 */
function ReopenHandover({ remount }: { remount: boolean }) {
  const [selected, setSelected] = useState<HandoverLease | null>(lease);
  return (
    <>
      <button onClick={() => setSelected(lease)}>补充资料</button>
      <LeaseHandoverDrawer
        key={remount ? (selected?.id ?? 'closed') : 'drawer'}
        lease={selected}
        onClose={() => setSelected(null)}
      />
    </>
  );
}

beforeEach(() => {
  mockHook(useImportsControllerHandover, () => ({
    mutateAsync,
    isPending: false,
  }));
  mockHook(useImportsControllerPublish, publish.hook);
  mockHook(useImportsControllerHandoverBills, bills.hook);
  mockHook(useMeterReadingsControllerList, readings.hook);
});

it('姓名和手机号保持占位也可以启用，并保留后续补录入口', async () => {
  const user = userEvent.setup();
  const target = {
    ...lease,
    tenant: { ...lease.tenant, isPlaceholder: true, phone: '' },
    importHandover: {
      ...lease.importHandover!,
      termType: '固定期限',
      rentFrom: '2026-09-01',
    },
  } as HandoverLease;
  mockHook(
    useImportsControllerHandoverBills,
    createQueryMock({ items: [], total: 0 }).hook,
  );
  renderWithProviders(
    <LeaseHandoverDrawer lease={target} blockers={[]} onClose={vi.fn()} />,
  );
  expect(
    screen.getByText('租客信息可稍后补录，不影响启用租约'),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '补录租客信息' })).toBeEnabled();
  await user.click(screen.getByRole('button', { name: '确认启用' }));
  expect(publish.mutate).toHaveBeenCalledWith({ leaseId: lease.id });
});

it.each([true, false])(
  '稍后继续关闭后，使用缓存重新打开同一租约仍显示默认新账期（重建抽屉：%s）',
  async (remount) => {
    const user = userEvent.setup();
    renderWithProviders(
      <StrictMode>
        <ReopenHandover remount={remount} />
      </StrictMode>,
    );
    await waitFor(() =>
      expect(screen.getByLabelText('首个新账期开始日')).toHaveValue(
        '2026-09-01',
      ),
    );
    await user.click(screen.getByRole('button', { name: '稍后继续' }));
    await user.click(screen.getByRole('button', { name: '补充资料' }));
    await waitFor(() =>
      expect(screen.getByLabelText('首个新账期开始日')).toHaveValue(
        '2026-09-01',
      ),
    );
  },
);

it('合同、租金与多笔账单通过一个保存操作提交，未知金额不自动填零', async () => {
  const user = userEvent.setup();
  renderWithProviders(<LeaseHandoverDrawer lease={lease} onClose={vi.fn()} />);
  expect(screen.getByLabelText('B1累计已收')).toHaveValue('');
  await user.click(screen.getByText('不定期', { exact: true }));
  await user.clear(screen.getByLabelText('首个新账期开始日'));
  await user.type(
    screen.getByLabelText('首个新账期开始日'),
    '2026-10-01{Enter}',
  );
  await user.type(screen.getByLabelText('B1累计已收'), '1000');
  await user.click(screen.getByRole('button', { name: '保存全部资料' }));
  await waitFor(() =>
    expect(mutateAsync).toHaveBeenCalledWith({
      leaseId: lease.id,
      data: expect.objectContaining({
        confirmed: true,
        termType: '不定期',
        rentFrom: '2026-10-01',
        openingBills: [{ billId: 'bill-1', paidAmount: 1000 }],
      }),
    }),
  );
  expect(mutateAsync).toHaveBeenCalledTimes(1);
});

it('只填写账单时可以先保存，其他未填写的项目保留待完善', async () => {
  const user = userEvent.setup();
  renderWithProviders(<LeaseHandoverDrawer lease={lease} onClose={vi.fn()} />);
  await user.type(screen.getByLabelText('B1累计已收'), '500');
  await user.click(screen.getByRole('button', { name: '保存全部资料' }));
  await waitFor(() =>
    expect(mutateAsync).toHaveBeenCalledWith({
      leaseId: lease.id,
      data: expect.objectContaining({
        rentFrom: undefined,
        termType: undefined,
        openingBills: [{ billId: 'bill-1', paidAmount: 500 }],
      }),
    }),
  );
});

it('水电分别默认选中本租约最后一次可用读数，截止日之后的读数仍可选，直接保存会提交默认值', async () => {
  const user = userEvent.setup();
  const target = {
    ...lease,
    importHandover: {
      ...lease.importHandover!,
      termType: '固定期限',
      rentFrom: '2026-10-01',
      waterBillingMode: null,
      powerBillingMode: null,
      waterPriceKnown: true,
      powerPriceKnown: true,
    },
  } as HandoverLease;
  mockHook(
    useImportsControllerHandoverBills,
    createQueryMock({ items: [], total: 0 }).hook,
  );
  mockHook(useMeterReadingsControllerList, (params: { meterType: string }) => ({
    data: {
      data: {
        items:
          params.meterType === 'WATER'
            ? [
                {
                  id: 'water-old',
                  leaseId: lease.id,
                  readingDate: '2026-07-31',
                  value: 100,
                },
                {
                  id: 'water-other-lease',
                  leaseId: 'other',
                  readingDate: '2026-08-31',
                  value: 999,
                },
                {
                  id: 'water-after-cutoff',
                  leaseId: lease.id,
                  readingDate: '2026-09-02',
                  value: 130,
                },
                {
                  id: 'water-latest',
                  leaseId: lease.id,
                  readingDate: '2026-08-31',
                  value: 120,
                },
              ]
            : [
                {
                  id: 'power-old',
                  leaseId: lease.id,
                  readingDate: '2026-07-31',
                  value: 400,
                },
                {
                  id: 'power-latest',
                  leaseId: lease.id,
                  readingDate: '2026-08-30',
                  value: 500,
                },
              ],
      },
    },
  }));
  renderWithProviders(
    <LeaseHandoverDrawer lease={target} blockers={[]} onClose={vi.fn()} />,
  );
  await screen.findByText('2026-08-31 · 读数 120（水表）');
  await screen.findByText('2026-08-30 · 读数 500（电表）');
  await user.click(screen.getAllByLabelText('起算读数（最后已结算终值）')[0]);
  expect(
    screen.getByTitle('2026-09-02 · 读数 130（水表）'),
  ).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '保存全部资料' }));
  await waitFor(() =>
    expect(mutateAsync).toHaveBeenCalledWith({
      leaseId: lease.id,
      data: expect.objectContaining({
        waterBillingMode: 'METERED',
        waterReadingId: 'water-latest',
        powerBillingMode: 'METERED',
        powerReadingId: 'power-latest',
      }),
    }),
  );
});

it('4月10日起租、9月1日数据截止默认9月10日，未手动修改也可保存默认账期', async () => {
  const user = userEvent.setup();
  const target = {
    ...lease,
    startDate: '2026-04-10',
    rentCycle: 'MONTHLY',
    importHandover: { ...lease.importHandover!, termType: '固定期限' },
  } as HandoverLease;
  mockHook(
    useImportsControllerHandoverBills,
    createQueryMock({ items: [], total: 0 }).hook,
  );
  renderWithProviders(
    <LeaseHandoverDrawer lease={target} blockers={[]} onClose={vi.fn()} />,
  );
  await waitFor(() =>
    expect(screen.getByLabelText('首个新账期开始日')).toHaveValue('2026-09-10'),
  );
  await user.click(screen.getByRole('button', { name: '保存全部资料' }));
  await waitFor(() =>
    expect(mutateAsync).toHaveBeenCalledWith({
      leaseId: lease.id,
      data: expect.objectContaining({ rentFrom: '2026-09-10' }),
    }),
  );
});

it('首个新账期早于数据截止日时提示将为该期间补出账单', async () => {
  const user = userEvent.setup();
  const target = {
    ...lease,
    startDate: '2026-04-10',
    rentCycle: 'MONTHLY',
    importHandover: { ...lease.importHandover!, termType: '固定期限' },
  } as HandoverLease;
  mockHook(
    useImportsControllerHandoverBills,
    createQueryMock({ items: [], total: 0 }).hook,
  );
  renderWithProviders(
    <LeaseHandoverDrawer lease={target} blockers={[]} onClose={vi.fn()} />,
  );
  const rentFrom = screen.getByLabelText('首个新账期开始日');
  await waitFor(() => expect(rentFrom).toHaveValue('2026-09-10'));
  expect(screen.queryByText(/该日期早于数据截止日/)).not.toBeInTheDocument();
  await user.clear(rentFrom);
  await user.type(rentFrom, '2026-05-10{Enter}');
  expect(
    await screen.findByText(
      '该日期早于数据截止日，系统将为截止日之前的期间补出账单，请确认旧台账该期间未收费',
    ),
  ).toBeInTheDocument();
});
