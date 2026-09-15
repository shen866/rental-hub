import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import dayjs from 'dayjs';
import {
  useApartmentsControllerListOptions,
  useMeterReadingsControllerCorrect,
  useMeterReadingsControllerList,
  useMeterReadingsControllerListRooms,
  useMeterReadingsControllerRecord,
  useMeterReadingsControllerRecordBatch,
  useTenantsControllerList,
} from '@rental-hub/api-client';
import type {
  MeterReadingBatchItemResultDto,
  MeterReadingRoomDto,
} from '@rental-hub/api-client';
import {
  createMutationMock,
  createQueryMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import { RoomsReadingTab } from './RoomsReadingTab';

vi.mock('@rental-hub/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@rental-hub/api-client')>()),
  useMeterReadingsControllerListRooms: vi.fn(),
  useTenantsControllerList: vi.fn(),
  useMeterReadingsControllerList: vi.fn(),
  useMeterReadingsControllerRecord: vi.fn(),
  useMeterReadingsControllerRecordBatch: vi.fn(),
  useMeterReadingsControllerCorrect: vi.fn(),
  useApartmentsControllerListOptions: vi.fn(),
}));

const makeRoom = (
  overrides: Partial<MeterReadingRoomDto>,
): MeterReadingRoomDto =>
  ({
    leaseId: `lease-${overrides.roomId}`,
    tenantId: 'tenant-1',
    roomNo: '101',
    apartmentId: 'apt-1',
    apartmentName: '公寓A',
    lastWaterReadingDate: '2026-09-01',
    lastWaterValue: 100,
    lastPowerReadingDate: '2026-09-01',
    lastPowerValue: 200,
    nextBillingDate: dayjs().add(2, 'day').format('YYYY-MM-DD'),
    readingsReady: false,
    readingStatus: 'PENDING',
    ...overrides,
  }) as MeterReadingRoomDto;

const rooms = [
  makeRoom({ roomId: 'room-1', roomNo: '101' }),
  makeRoom({ roomId: 'room-2', roomNo: '102', readingStatus: 'READ' }),
];

const roomsMock = createQueryMock({ items: rooms, total: rooms.length });
const tenantsMock = createQueryMock({ items: [], total: 0 });
const historyMock = createQueryMock({ items: [], total: 0 });
const apartmentOptionsMock = createQueryMock({
  items: [{ id: 'apt-1', name: '公寓A' }],
  total: 1,
});

function setupTab() {
  renderWithProviders(<RoomsReadingTab />);
}

/** 某房间所在行的复选框 */
const rowCheckbox = (roomNo: string) => {
  const row = screen.getByText(`公寓A-${roomNo}`).closest('tr');
  if (!row) throw new Error(`找不到房间 ${roomNo} 所在行`);
  return within(row).getByRole('checkbox');
};

const batchButton = () => screen.getByRole('button', { name: /批量录入读数/ });

describe('RoomsReadingTab 行选择批量录入', () => {
  const record = createMutationMock();
  const correct = createMutationMock();
  const batch = createMutationMock<{
    data: MeterReadingBatchItemResultDto[];
  }>();

  beforeEach(() => {
    mockHook(useMeterReadingsControllerListRooms, roomsMock.hook);
    mockHook(useTenantsControllerList, tenantsMock.hook);
    mockHook(useMeterReadingsControllerList, historyMock.hook);
    mockHook(useApartmentsControllerListOptions, apartmentOptionsMock.hook);
    mockHook(useMeterReadingsControllerRecord, record.hook);
    mockHook(useMeterReadingsControllerCorrect, correct.hook);
    mockHook(useMeterReadingsControllerRecordBatch, batch.hook);
  });

  it('未勾选任务时批量录入按钮禁用', () => {
    setupTab();
    expect(batchButton()).toBeDisabled();
  });

  it('本月已抄的行复选框禁用，待抄表行可选', () => {
    setupTab();
    expect(rowCheckbox('101')).toBeEnabled();
    expect(rowCheckbox('102')).toBeDisabled();
  });

  it('勾选后按钮显示数量，点击打开弹窗且仅含勾选的房间', async () => {
    setupTab();
    await userEvent.click(rowCheckbox('101'));
    expect(batchButton()).toHaveTextContent('批量录入读数（1）');
    await userEvent.click(batchButton());
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('公寓A-101')).toBeInTheDocument();
    expect(within(dialog).queryByText('公寓A-102')).not.toBeInTheDocument();
  });

  it('批量全部成功关闭弹窗后清空勾选，按钮回到禁用', async () => {
    setupTab();
    await userEvent.click(rowCheckbox('101'));
    await userEvent.click(batchButton());
    await userEvent.click(screen.getByRole('button', { name: /提交全部/ }));
    await waitFor(() => expect(batch.mutate).toHaveBeenCalledTimes(1), {
      timeout: 3000,
    });
    batch.triggerSuccess({ data: [{ roomId: 'room-1', success: true }] });
    await waitFor(
      () =>
        expect(
          screen.queryByRole('button', { name: /提交全部/ }),
        ).not.toBeInTheDocument(),
      { timeout: 3000 },
    );
    expect(batchButton()).toBeDisabled();
    expect(rowCheckbox('101')).not.toBeChecked();
  });
});
