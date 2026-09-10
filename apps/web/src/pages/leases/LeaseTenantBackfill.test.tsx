import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  useBillsControllerLeaseGroups,
  useBillsControllerList,
  useBillsControllerPendingByLease,
  useLeasesControllerList,
  useLeasesControllerGetById,
  useTenantsControllerUpdate,
} from '@rental-hub/api-client';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import { makeLease } from '../../test/factories';
import LeaseListPage from './LeaseListPage';
import LeaseDetailPage from './LeaseDetailPage';

vi.mock('./CreateLeaseModal', () => ({ CreateLeaseModal: () => null }));
vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return {
    ...actual,
    useBillsControllerList: vi.fn(),
    useBillsControllerLeaseGroups: vi.fn(),
    useBillsControllerPendingByLease: vi.fn(),
    useLeasesControllerList: vi.fn(),
    useLeasesControllerGetById: vi.fn(),
    useTenantsControllerUpdate: vi.fn(),
  };
});
const lease = makeLease();
lease.tenant = {
  ...lease.tenant,
  phone: '19900000001',
  name: '待补录-幸福公寓-101',
  isPlaceholder: true,
};
const leases = createQueryMock({ items: [lease], total: 1 });
const detail = createQueryMock(lease);
const bills = createQueryMock({ items: [], total: 0 });
const update = createMutationMock();
beforeEach(() => {
  mockHook(useLeasesControllerList, leases.hook);
  mockHook(useLeasesControllerGetById, detail.hook);
  mockHook(useBillsControllerList, bills.hook);
  mockHook(
    useBillsControllerLeaseGroups,
    createQueryMock({ items: [], total: 0 }).hook,
  );
  mockHook(useBillsControllerPendingByLease, createQueryMock([]).hook);
  mockHook(useTenantsControllerUpdate, update.hook);
});

it.each([
  ['租约列表', LeaseListPage, leases],
  ['租约详情', LeaseDetailPage, detail],
] as const)('%s可直接补录关联租客并刷新', async (_name, Page, query) => {
  const user = userEvent.setup();
  renderWithProviders(<Page />);
  await user.click(screen.getByRole('button', { name: '补录租客信息' }));
  expect(screen.getByLabelText('姓名')).toHaveValue('');
  await user.type(screen.getByLabelText('姓名'), '李四');
  await user.type(screen.getByLabelText('电话'), '19900000000');
  await user.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() =>
    expect(update.mutate).toHaveBeenCalledWith({
      id: lease.tenantId,
      data: expect.objectContaining({ name: '李四', phone: '19900000000' }),
    }),
  );
  update.triggerSuccess({});
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(query.refetch).toHaveBeenCalled();
});
