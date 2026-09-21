import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  useApartmentsControllerListOptions,
  useMeterReadingsControllerCorrect,
  useMeterReadingsControllerList,
  useMeterReadingsControllerListTasks,
  useMeterReadingsControllerRecord,
  useMeterReadingsControllerRecordBatch,
  useTenantsControllerList,
} from '@rental-hub/api-client';
import type {
  MeterReadingBatchItemResultDto,
  MeterReadingTaskDto,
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
  useMeterReadingsControllerListTasks: vi.fn(),
  useTenantsControllerList: vi.fn(),
  useMeterReadingsControllerList: vi.fn(),
  useMeterReadingsControllerRecord: vi.fn(),
  useMeterReadingsControllerRecordBatch: vi.fn(),
  useMeterReadingsControllerCorrect: vi.fn(),
  useApartmentsControllerListOptions: vi.fn(),
}));

const makeTask = (
  overrides: Partial<MeterReadingTaskDto>,
): MeterReadingTaskDto =>
  ({
    taskId: `lease-${overrides.roomId}:${overrides.month ?? '2025-02'}`,
    leaseId: `lease-${overrides.roomId}`,
    tenantId: 'tenant-1',
    roomNo: '101',
    apartmentId: 'apt-1',
    apartmentName: '公寓A',
    month: '2025-02',
    billingDate: '2025-02-01',
    startDate: '2025-01-01',
    previousWaterMonth: null,
    previousWaterValue: 100,
    previousPowerMonth: null,
    previousPowerValue: 200,
    readingStatus: 'PENDING',
    ...overrides,
  }) as MeterReadingTaskDto;

const tasks = [
  makeTask({ roomId: 'room-1', taskId: 'l1:2025-02', roomNo: '101' }),
  makeTask({ roomId: 'room-2', taskId: 'l2:2025-02', roomNo: '102' }),
];

const tasksMock = createQueryMock({ items: tasks, total: tasks.length });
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
    mockHook(useMeterReadingsControllerListTasks, tasksMock.hook);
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

  it('勾选后按钮显示数量，点击打开弹窗且仅含勾选的任务', async () => {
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

describe('RoomsReadingTab 抄表任务视角', () => {
  const record = createMutationMock();
  const correct = createMutationMock();
  const batch = createMutationMock<{
    data: MeterReadingBatchItemResultDto[];
  }>();

  beforeEach(() => {
    mockHook(useMeterReadingsControllerListTasks, tasksMock.hook);
    mockHook(useTenantsControllerList, tenantsMock.hook);
    mockHook(useMeterReadingsControllerList, historyMock.hook);
    mockHook(useApartmentsControllerListOptions, apartmentOptionsMock.hook);
    mockHook(useMeterReadingsControllerRecord, record.hook);
    mockHook(useMeterReadingsControllerCorrect, correct.hook);
    mockHook(useMeterReadingsControllerRecordBatch, batch.hook);
  });

  it('以任务为行展示应抄月份，且按当前出账窗口请求后端', () => {
    setupTab();
    expect(screen.getAllByText('应抄月份').length).toBeGreaterThan(0);
    expect(screen.getAllByText('2025-02').length).toBeGreaterThan(0);
    expect(useMeterReadingsControllerListTasks).toHaveBeenCalledWith(
      expect.objectContaining({ upcomingDays: 5 }),
    );
  });

  it('录入弹窗默认选中该任务的应抄月份', async () => {
    setupTab();
    const row = screen.getByText('公寓A-101').closest('tr');
    if (!row) throw new Error('找不到房间所在行');
    await userEvent.click(
      within(row).getByRole('button', { name: '录入读数' }),
    );
    expect(
      within(screen.getByRole('dialog')).getByDisplayValue('2025-02'),
    ).toBeInTheDocument();
  });
});
