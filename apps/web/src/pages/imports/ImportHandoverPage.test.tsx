import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  useImportsControllerHandovers,
  useImportsControllerBulkPublish,
  useImportsControllerBulkHandover,
} from '@rental-hub/api-client';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import { makeLease } from '../../test/factories';
import { ImportHandoverPanel } from './ImportHandoverPage';

vi.mock('./LeaseHandoverDrawer', () => ({ LeaseHandoverDrawer: () => null }));
vi.mock('@rental-hub/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@rental-hub/api-client')>()),
  useImportsControllerHandovers: vi.fn(),
  useImportsControllerBulkPublish: vi.fn(),
  useImportsControllerBulkHandover: vi.fn(),
}));

const readyLease = {
  ...makeLease(),
  id: 'ready',
  tenant: { ...makeLease().tenant, isPlaceholder: true },
  importHandover: {
    managementStatus: 'STAGED',
    occupancy: '在住',
    rentFrom: '2026-10-01',
  },
};
const blockedLease = {
  ...makeLease(),
  id: 'blocked',
  room: { ...makeLease().room, roomNo: '102' },
  importHandover: { managementStatus: 'STAGED', occupancy: '在住' },
};
const items = [
  {
    lease: readyLease,
    canPublish: true,
    blockers: [],
    summary: ['首个新租金账期：2026-10-01'],
    unverifiedBillCount: 0,
    unverifiedAmount: 0,
  },
  {
    lease: blockedLease,
    canPublish: false,
    summary: [],
    blockers: ['确认首个新租金账期'],
    unverifiedBillCount: 0,
    unverifiedAmount: 0,
  },
];
const query = createQueryMock(items);
const publish = createMutationMock();
const rules = createMutationMock();
beforeEach(() => {
  mockHook(useImportsControllerHandovers, query.hook);
  mockHook(useImportsControllerBulkPublish, publish.hook);
  mockHook(useImportsControllerBulkHandover, rules.hook);
});

it('任务内默认突出待完善项，批量确认只提交可启用租约', async () => {
  const user = userEvent.setup();
  renderWithProviders(<ImportHandoverPanel batchId="task-1" />);
  expect(query.hook).toHaveBeenCalledWith({ batchId: 'task-1' });
  expect(screen.getByText('确认首个新租金账期')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '确认启用 1 份' }));
  const dialog = screen.getByRole('dialog');
  expect(
    within(dialog).getByText('首个新租金账期：2026-10-01'),
  ).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', { name: '确认启用' }));
  expect(publish.mutate).toHaveBeenCalledWith({
    data: { leaseIds: ['ready'] },
  });
});

it('部分失败显示具体原因并保留重试对象', () => {
  renderWithProviders(<ImportHandoverPanel />);
  publish.triggerSuccess({
    data: [
      { leaseId: 'ready', success: true },
      { leaseId: 'blocked', success: false, error: '房间被占用，请核对' },
    ],
  });
  expect(screen.getByText('本次成功 1 份，失败 1 份')).toBeInTheDocument();
  expect(screen.getByText('102：房间被占用，请核对')).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: '取消选择 1 份' }),
  ).toBeInTheDocument();
});

it('全部启用后默认展示已启用资料，避免落到空的可启用分类', () => {
  mockHook(
    useImportsControllerHandovers,
    createQueryMock([
      {
        ...items[0],
        canPublish: false,
        lease: {
          ...readyLease,
          importHandover: {
            ...readyLease.importHandover,
            managementStatus: 'MANAGED',
          },
        },
      },
    ]).hook,
  );
  renderWithProviders(<ImportHandoverPanel />);
  expect(
    screen.getByText('本任务已保存的 1 份租约均已启用或归档'),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '查看资料' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '查看租约' })).toBeInTheDocument();
});
