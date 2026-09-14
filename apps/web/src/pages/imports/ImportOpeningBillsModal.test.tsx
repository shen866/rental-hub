import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  useImportsControllerOpeningBills,
  useImportsControllerVerifyOpeningBills,
} from '@rental-hub/api-client';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import { ImportOpeningBillsModal } from './ImportOpeningBillsModal';

vi.mock('@rental-hub/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@rental-hub/api-client')>()),
  useImportsControllerOpeningBills: vi.fn(),
  useImportsControllerVerifyOpeningBills: vi.fn(),
}));

const bill = (
  billId: string,
  billRef: string,
  totalAmount: number,
  roomNo: string,
) => ({
  billId,
  billRef,
  leaseId: 'lease-1',
  leaseRef: 'L1',
  apartmentName: 'A 公寓',
  roomNo,
  tenantName: '张三',
  managementStatus: 'STAGED',
  periodStart: '2026-08-01',
  periodEnd: '2026-08-31',
  dueDate: '2026-08-05',
  totalAmount,
  reductionAmount: 0,
  openingPaidAmount: 0,
});

const bills = createQueryMock({
  items: [bill('bill-1', 'B1', 1800, '101'), bill('bill-2', 'B2', 1000, '102')],
  total: 2,
  summary: { billCount: 2, amountTotal: 2800, leaseCount: 1 },
});
const verify = createMutationMock();

beforeEach(() => {
  mockHook(useImportsControllerOpeningBills, bills.hook);
  mockHook(useImportsControllerVerifyOpeningBills, verify.hook);
  verify.mutate.mockClear();
});

it('只提交填写了金额的账单，未填写的保持待核实', async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <ImportOpeningBillsModal leases={[]} onClose={vi.fn()} />,
  );
  expect(screen.getByText('2,800.00')).toBeInTheDocument();

  await user.type(screen.getByLabelText('B1累计已收'), '1500');
  await user.click(screen.getByRole('button', { name: '保存已填项' }));

  expect(verify.mutate).toHaveBeenCalledWith({
    data: { items: [{ billId: 'bill-1', paidAmount: 1500 }] },
  });
});

it('金额超过原应收时前端即时提示且不提交', async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <ImportOpeningBillsModal leases={[]} onClose={vi.fn()} />,
  );
  await user.type(screen.getByLabelText('B2累计已收'), '2000');
  await user.click(screen.getByRole('button', { name: '保存已填项' }));

  expect(await screen.findByText('不能超过原应收')).toBeInTheDocument();
  expect(verify.mutate).not.toHaveBeenCalled();
});

it('展示逐项结果，失败项可原地重试', async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <ImportOpeningBillsModal leases={[]} onClose={vi.fn()} />,
  );
  await user.type(screen.getByLabelText('B1累计已收'), '1500');
  await user.click(screen.getByRole('button', { name: '保存已填项' }));
  verify.triggerSuccess({
    data: [
      {
        billId: 'bill-1',
        success: false,
        error: '期初已收不能超过减免后应收',
        runId: 'run-1',
      },
      { billId: 'bill-2', success: true, runId: 'run-1' },
    ],
  } as never);

  expect(
    await screen.findByText('期初已收不能超过减免后应收'),
  ).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '重试' }));
  expect(verify.mutate).toHaveBeenLastCalledWith({
    data: { items: [{ billId: 'bill-1', paidAmount: 1500 }] },
  });
});
