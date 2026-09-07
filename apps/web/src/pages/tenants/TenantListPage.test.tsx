import { screen, waitFor } from '@testing-library/react';
import { ConfigProvider } from 'antd';
import userEvent from '@testing-library/user-event';
import {
  useTenantsControllerList,
  useTenantsControllerUpdate,
} from '@rental-hub/api-client';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import TenantListPage from './TenantListPage';

vi.mock('@rental-hub/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rental-hub/api-client')>();
  return {
    ...actual,
    useTenantsControllerList: vi.fn(),
    useTenantsControllerUpdate: vi.fn(),
  };
});
const query = createQueryMock({
  items: [
    {
      id: 't1',
      name: '待补录-幸福公寓-101',
      phone: '19900000001',
      isPlaceholder: true,
      currentRooms: [
        { id: 'r1', roomNo: '101', apartmentName: '幸福公寓' },
        { id: 'r2', roomNo: '202', apartmentName: '平安公寓' },
      ],
    },
  ],
  total: 1,
});
const update = createMutationMock();
beforeEach(() => {
  mockHook(useTenantsControllerList, query.hook);
  mockHook(useTenantsControllerUpdate, update.hook);
});

it('从待补录入口筛选，填写真实信息后更新原档案并关闭弹窗', async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <TenantListPage />
    </ConfigProvider>,
    {
      route: '/tenants?isPlaceholder=true',
    },
  );
  expect(useTenantsControllerList).toHaveBeenCalledWith(
    expect.objectContaining({ isPlaceholder: true }),
  );
  await user.click(screen.getByRole('button', { name: '补录信息' }));
  expect(screen.getByLabelText('姓名')).toHaveValue('');
  expect(screen.getByLabelText('电话')).toHaveValue('');
  await user.click(screen.getByRole('button', { name: '保存' }));
  expect(update.mutate).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText('姓名'), '张三');
  await user.type(screen.getByLabelText('电话'), '13800000000');
  await user.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() =>
    expect(update.mutate).toHaveBeenCalledWith({
      id: 't1',
      data: expect.objectContaining({ name: '张三', phone: '13800000000' }),
    }),
  );
  update.triggerSuccess({});
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(query.refetch).toHaveBeenCalled();
});

it('展示当前居住的公寓与房号，支持同时租住多间', () => {
  renderWithProviders(<TenantListPage />);
  expect(
    screen.getByRole('columnheader', { name: '当前居住房间' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText('幸福公寓 - 101、平安公寓 - 202'),
  ).toBeInTheDocument();
});
