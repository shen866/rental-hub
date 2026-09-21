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

const missingStartDate = dayjs().subtract(2, 'month');
const rooms = [
  makeRoom({ roomId: 'room-1', roomNo: '101' }),
  makeRoom({ roomId: 'room-2', roomNo: '102', readingStatus: 'READ' }),
  // 缺初始读数：出账日在 5 天窗口之外也必须保持可见
  makeRoom({
    roomId: 'room-3',
    roomNo: '103',
    readingStatus: 'MISSING_INITIAL',
    startDate: missingStartDate.format('YYYY-MM-DD'),
    lastWaterValue: null,
    lastPowerValue: null,
    nextBillingDate: dayjs().add(10, 'day').format('YYYY-MM-DD'),
  }),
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

describe('RoomsReadingTab 缺初始读数任务', () => {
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

  /** 某房间所在行元素 */
  const rowOf = (roomNo: string) => {
    const row = screen.getByText(`公寓A-${roomNo}`).closest('tr');
    if (!row) throw new Error(`找不到房间 ${roomNo} 所在行`);
    return row;
  };

  it('显示缺失的起始月份，且在出账窗口之外仍可见', () => {
    setupTab();
    expect(screen.getByText('公寓A-103')).toBeInTheDocument();
    expect(
      screen.getByText(`缺少 ${missingStartDate.format('YYYY-MM')} 读数`),
    ).toBeInTheDocument();
  });

  it('录入弹窗默认选中缺失的起始月', async () => {
    setupTab();
    await userEvent.click(
      within(rowOf('103')).getByRole('button', { name: '录入读数' }),
    );
    expect(
      within(screen.getByRole('dialog')).getByDisplayValue(
        missingStartDate.format('YYYY-MM'),
      ),
    ).toBeInTheDocument();
  });

  it('批量录入弹窗默认月份取勾选任务中最早的应抄月份', async () => {
    setupTab();
    await userEvent.click(within(rowOf('103')).getByRole('checkbox'));
    await userEvent.click(batchButton());
    expect(
      within(screen.getByRole('dialog')).getByDisplayValue(
        missingStartDate.format('YYYY-MM'),
      ),
    ).toBeInTheDocument();
  });
});
