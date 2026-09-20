import { screen } from '@testing-library/react';
import {
  useLeaseContractsControllerRemove,
  useLeaseContractsControllerUpload,
} from '@rental-hub/api-client';
import {
  createMutationMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import type { LeaseContractResponseDto } from '@rental-hub/api-client';
import { fetchLeaseContractImage } from '../../lib/lease-contract';
import LeaseContractsTab from './LeaseContractsTab';

vi.mock('@rental-hub/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@rental-hub/api-client')>()),
  useLeaseContractsControllerUpload: vi.fn(),
  useLeaseContractsControllerRemove: vi.fn(),
}));

vi.mock('../../lib/lease-contract', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/lease-contract')>()),
  fetchLeaseContractImage: vi.fn(),
}));

const uploadMock = createMutationMock();
const removeMock = createMutationMock();

const makeContract = (
  overrides: Partial<LeaseContractResponseDto> = {},
): LeaseContractResponseDto => ({
  id: 'c1',
  leaseId: 'lease-1',
  side: 'TENANT',
  originalName: '合同-租客.jpg',
  contentType: 'image/jpeg',
  size: 1024,
  createdAt: '2026-09-01T08:00:00Z',
  ...overrides,
});

beforeEach(() => {
  mockHook(useLeaseContractsControllerUpload, uploadMock.hook);
  mockHook(useLeaseContractsControllerRemove, removeMock.hook);
  vi.mocked(fetchLeaseContractImage).mockResolvedValue('blob:mock-url');
});

describe('LeaseContractsTab 租约合同', () => {
  it('按租客侧/房东侧分组展示照片，无照片时显示空提示', () => {
    renderWithProviders(
      <LeaseContractsTab
        leaseId="lease-1"
        contracts={[
          makeContract({ id: 'c1', side: 'TENANT' }),
          makeContract({
            id: 'c2',
            side: 'LANDLORD',
            originalName: '合同-房东.png',
          }),
        ]}
        canManage
        onChanged={() => {}}
      />,
    );

    const tenantSection = screen
      .getByText('租客侧合同')
      .closest('section') as HTMLElement;
    const landlordSection = screen
      .getByText('房东侧合同')
      .closest('section') as HTMLElement;

    expect(tenantSection).toHaveTextContent('合同-租客.jpg');
    expect(tenantSection).toHaveTextContent('1 张');
    expect(landlordSection).toHaveTextContent('合同-房东.png');

    expect(
      screen.queryByText('暂未上传租客侧合同照片'),
    ).not.toBeInTheDocument();
  });

  it('无照片且仅查看权限时：展示空提示、隐藏上传入口', () => {
    renderWithProviders(
      <LeaseContractsTab
        leaseId="lease-1"
        contracts={[]}
        canManage={false}
        onChanged={() => {}}
      />,
    );

    expect(screen.getByText('暂未上传租客侧合同照片')).toBeInTheDocument();
    expect(screen.getByText('暂未上传房东侧合同照片')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /上传照片/ })).toBeNull();
  });

  it('有管理权限时提供上传与删除入口', () => {
    renderWithProviders(
      <LeaseContractsTab
        leaseId="lease-1"
        contracts={[makeContract({ id: 'c1' })]}
        canManage
        onChanged={() => {}}
      />,
    );

    expect(screen.getAllByRole('button', { name: /上传照片/ })).toHaveLength(2);
    expect(
      screen.getByRole('button', { name: '删除 合同-租客.jpg' }),
    ).toBeInTheDocument();
  });
});
