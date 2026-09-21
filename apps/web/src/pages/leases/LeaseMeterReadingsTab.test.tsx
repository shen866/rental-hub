import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMeterReadingsControllerList } from '@rental-hub/api-client';
import {
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import LeaseMeterReadingsTab from './LeaseMeterReadingsTab';

const navigateMock = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => navigateMock,
}));

vi.mock('@rental-hub/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@rental-hub/api-client')>()),
  useMeterReadingsControllerList: vi.fn(),
}));

const makeReading = (overrides: Record<string, unknown>) => ({
  id: 'r1',
  month: '2026-08',
  value: 100,
  meter: { type: 'WATER' },
  updatedAt: '2026-08-01T00:00:00Z',
  correctedAt: null,
  note: null,
  correctionNote: null,
  ...overrides,
});

const readingsMock = createQueryMock({
  items: [
    makeReading({ id: 'rw', meter: { type: 'WATER' }, value: 120 }),
    makeReading({ id: 'rp', meter: { type: 'POWER' }, value: 330 }),
  ],
  total: 2,
});

beforeEach(() => {
  navigateMock.mockClear();
  mockHook(useMeterReadingsControllerList, readingsMock.hook);
});

describe('LeaseMeterReadingsTab 抄表记录（只读）', () => {
  it('按月份合并展示历史水电读数', () => {
    renderWithProviders(
      <LeaseMeterReadingsTab
        leaseId="lease-1"
        roomId="room-1"
        roomLabel="幸福公寓-101"
      />,
    );

    const row = screen.getByText('2026-08').closest('tr') as HTMLElement;
    expect(within(row).getByText('120')).toBeInTheDocument();
    expect(within(row).getByText('330')).toBeInTheDocument();
  });

  it('不再内嵌录入与更正操作（已收敛到抄表台）', () => {
    renderWithProviders(
      <LeaseMeterReadingsTab
        leaseId="lease-1"
        roomId="room-1"
        roomLabel="幸福公寓-101"
      />,
    );

    expect(screen.queryByRole('button', { name: '录入读数' })).toBeNull();
    expect(screen.queryByRole('button', { name: '更正' })).toBeNull();
    expect(screen.getByText(/只读历史视图/)).toBeInTheDocument();
  });

  it('「去抄表 / 补录」深链跳转抄表台并携带租约定位', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <LeaseMeterReadingsTab
        leaseId="lease-1"
        roomId="room-1"
        roomLabel="幸福公寓-101"
      />,
    );

    await user.click(screen.getByRole('button', { name: '去抄表 / 补录' }));
    expect(navigateMock).toHaveBeenCalledWith(
      '/meter-readings?leaseId=lease-1',
    );
  });

  it('空数据时引导去抄表台录入', () => {
    mockHook(useMeterReadingsControllerList, () => ({
      data: { data: { items: [], total: 0 } },
      isLoading: false,
      isSuccess: true,
      refetch: vi.fn(),
    }));
    renderWithProviders(
      <LeaseMeterReadingsTab
        leaseId="lease-1"
        roomId="room-1"
        roomLabel="幸福公寓-101"
      />,
    );

    expect(screen.getByText(/暂无抄表读数/)).toBeInTheDocument();
  });
});
