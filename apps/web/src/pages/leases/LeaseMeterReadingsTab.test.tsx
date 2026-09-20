import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  useMeterReadingsControllerCorrect,
  useMeterReadingsControllerList,
  useMeterReadingsControllerRecord,
} from '@rental-hub/api-client';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import LeaseMeterReadingsTab from './LeaseMeterReadingsTab';

vi.mock('@rental-hub/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@rental-hub/api-client')>()),
  useMeterReadingsControllerList: vi.fn(),
  useMeterReadingsControllerRecord: vi.fn(),
  useMeterReadingsControllerCorrect: vi.fn(),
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
const recordMock = createMutationMock();
const correctMock = createMutationMock();

beforeEach(() => {
  mockHook(useMeterReadingsControllerList, readingsMock.hook);
  mockHook(useMeterReadingsControllerRecord, recordMock.hook);
  mockHook(useMeterReadingsControllerCorrect, correctMock.hook);
});

describe('LeaseMeterReadingsTab 抄表记录', () => {
  it('按月份合并展示水电读数，并以上月读数作为录入参考', () => {
    renderWithProviders(
      <LeaseMeterReadingsTab roomId="room-1" roomLabel="幸福公寓-101" />,
    );

    const row = screen.getByText('2026-08').closest('tr') as HTMLElement;
    expect(within(row).getByText('120')).toBeInTheDocument();
    expect(within(row).getByText('330')).toBeInTheDocument();
  });

  it('空数据时展示引导文案', () => {
    mockHook(useMeterReadingsControllerList, () => ({
      data: { data: { items: [], total: 0 } },
      isLoading: false,
      isSuccess: true,
      refetch: vi.fn(),
    }));
    renderWithProviders(
      <LeaseMeterReadingsTab roomId="room-1" roomLabel="幸福公寓-101" />,
    );

    expect(screen.getByText(/还没有抄表读数/)).toBeInTheDocument();
  });

  it('录入读数：弹窗带房间标识与上次读数，提交带 roomId', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <LeaseMeterReadingsTab roomId="room-1" roomLabel="幸福公寓-101" />,
    );

    await user.click(screen.getByRole('button', { name: '录入读数' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText('录入读数（幸福公寓-101）'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/水表 120 \/ 电表 330/),
    ).toBeInTheDocument();

    // 填本月读数并提交（读数输入框无 label，按表单顺序取：水表在前、电表在后）
    const spinbuttons = within(dialog).getAllByRole('spinbutton');
    await user.type(spinbuttons[0], '125');
    await user.type(spinbuttons[1], '340');
    await user.click(within(dialog).getByRole('button', { name: '提交' }));

    await waitFor(() => {
      expect(recordMock.mutate).toHaveBeenCalledWith({
        data: expect.objectContaining({ roomId: 'room-1', waterValue: 125 }),
      });
    });
  });

  it('更正入口打开更正弹窗', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <LeaseMeterReadingsTab roomId="room-1" roomLabel="幸福公寓-101" />,
    );

    await user.click(screen.getByRole('button', { name: '更正' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText('更正读数（幸福公寓-101）'),
    ).toBeInTheDocument();
  });
});
