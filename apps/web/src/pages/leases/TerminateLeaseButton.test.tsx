import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  useBillsControllerLeaseGroups,
  useLeasesControllerGetById,
  useLeasesControllerTerminate,
} from '@rental-hub/api-client';
import { makeLease, daysFromNow } from '../../test/factories';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import TerminateLeaseButton from './TerminateLeaseButton';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return {
    ...actual,
    useBillsControllerLeaseGroups: vi.fn(),
    useLeasesControllerGetById: vi.fn(),
    useLeasesControllerTerminate: vi.fn(),
  };
});

const mutation = createMutationMock();

beforeEach(() => {
  mutation.mutate.mockClear();
  mockHook(useLeasesControllerTerminate, mutation.hook);
  mockHook(
    useBillsControllerLeaseGroups,
    createQueryMock({ items: [], total: 0 }).hook,
  );
  mockHook(
    useLeasesControllerGetById,
    createQueryMock(
      makeLease({ endDate: daysFromNow(30), depositAmount: 3000 }),
    ).hook,
  );
});

it('未选退租日期时按今天判定提前退租，并要求明确发起方式', async () => {
  renderWithProviders(<TerminateLeaseButton leaseId="lease-1" />);
  await userEvent.click(screen.getByRole('button', { name: '退租' }));
  expect(await screen.findByText('提前退租责任')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '✓ 确认退租' }));
  expect(
    await screen.findByText('提前退租请选择退租发起方式'),
  ).toBeInTheDocument();
  expect(mutation.mutate).not.toHaveBeenCalled();
});

it.each([
  ['租客单方提出退租', 'TENANT', '租客单方退租：应付违约金'],
  ['房东单方提出退租', 'LANDLORD', '房东单方退租：除正常退付押金外'],
  ['双方协商退租', 'MUTUAL', '双方协商退租：双方均无违约金'],
])('选择%s更新提示并提交对应责任', async (label, reason, description) => {
  renderWithProviders(<TerminateLeaseButton leaseId="lease-1" />);
  await userEvent.click(screen.getByRole('button', { name: '退租' }));
  await userEvent.click(
    await screen.findByRole('combobox', { name: '退租发起方式' }),
  );
  await userEvent.click(screen.getByText(label));
  expect(screen.getByText(new RegExp(description))).toBeInTheDocument();
  expect(screen.queryByText(/默认押金不退/)).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '✓ 确认退租' }));
  await waitFor(() =>
    expect(mutation.mutate).toHaveBeenCalledWith({
      id: 'lease-1',
      data: {
        initiateOnly: true,
        terminationReason: reason,
      },
    }),
  );
});

it.each([null, daysFromNow(0), daysFromNow(-1)])(
  '结束日 %s 正常退租无需指定责任',
  async (endDate) => {
    mockHook(
      useLeasesControllerGetById,
      createQueryMock(makeLease({ endDate })).hook,
    );
    renderWithProviders(<TerminateLeaseButton leaseId="lease-1" />);
    await userEvent.click(screen.getByRole('button', { name: '退租' }));
    expect(
      await screen.findByText(/到期当天、到期后及自动续租期退租均不构成违约/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '✓ 确认退租' }));
    await waitFor(() => expect(mutation.mutate).toHaveBeenCalled());
  },
);
