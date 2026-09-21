import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMeterReadingsControllerRecordBatch } from '@rental-hub/api-client';
import type {
  MeterReadingBatchItemResultDto,
  MeterReadingTaskDto,
} from '@rental-hub/api-client';
import {
  createMutationMock,
  mockHook,
  renderWithProviders,
} from '../../test/utils';
import { BatchMeterReadingModal } from './BatchMeterReadingModal';

vi.mock('@rental-hub/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@rental-hub/api-client')>()),
  useMeterReadingsControllerRecordBatch: vi.fn(),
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
    previousWaterValue: null,
    previousPowerMonth: null,
    previousPowerValue: null,
    readingStatus: 'PENDING',
    ...overrides,
  }) as MeterReadingTaskDto;

const tasks = [
  makeTask({
    roomId: 'room-1',
    roomNo: '101',
    month: '2025-02',
    previousWaterMonth: '2025-01',
    previousWaterValue: 100,
    previousPowerMonth: '2025-01',
    previousPowerValue: 200,
  }),
  makeTask({
    roomId: 'room-2',
    roomNo: '102',
    month: '2025-03',
    previousWaterMonth: '2025-02',
    previousWaterValue: 300,
    previousPowerMonth: '2025-02',
    previousPowerValue: 400,
  }),
];

function setupModal() {
  const onClose = vi.fn();
  const onAnySaved = vi.fn();
  renderWithProviders(
    <BatchMeterReadingModal
      tasks={tasks}
      onClose={onClose}
      onAnySaved={onAnySaved}
    />,
  );
  return { onClose, onAnySaved };
}

/** 表格中第 index 行的读数输入框（先水表后电表） */
const readingInput = (row: number, column: 'water' | 'power') =>
  screen.getAllByRole('spinbutton')[row * 2 + (column === 'water' ? 0 : 1)];

async function submit() {
  await userEvent.click(screen.getByRole('button', { name: /提交全部/ }));
}

describe('BatchMeterReadingModal', () => {
  const batch = createMutationMock<{
    data: MeterReadingBatchItemResultDto[];
  }>();

  beforeEach(() => {
    mockHook(useMeterReadingsControllerRecordBatch, batch.hook);
    batch.mutate.mockClear();
  });

  it('一行一任务展示应抄月份与房间并预填上期读数', () => {
    setupModal();
    expect(screen.getByText('公寓A-101')).toBeInTheDocument();
    expect(screen.getByText('公寓A-102')).toBeInTheDocument();
    expect(screen.getByText('2025-02')).toBeInTheDocument();
    expect(screen.getByText('2025-03')).toBeInTheDocument();
    expect(readingInput(0, 'water')).toHaveDisplayValue('100.00');
    expect(readingInput(0, 'power')).toHaveDisplayValue('200.00');
    expect(readingInput(1, 'water')).toHaveDisplayValue('300.00');
  });

  it('提交全部：按各任务应抄月份提交读数载荷', async () => {
    setupModal();
    await userEvent.clear(readingInput(0, 'water'));
    await userEvent.type(readingInput(0, 'water'), '130');
    await userEvent.clear(readingInput(1, 'power'));
    await userEvent.type(readingInput(1, 'power'), '460');
    await submit();
    await waitFor(() => expect(batch.mutate).toHaveBeenCalledTimes(1), {
      timeout: 3000,
    });
    expect(batch.mutate).toHaveBeenCalledWith({
      data: {
        readings: [
          {
            roomId: 'room-1',
            month: '2025-02',
            waterValue: 130,
            powerValue: 200,
            note: undefined,
          },
          {
            roomId: 'room-2',
            month: '2025-03',
            waterValue: 300,
            powerValue: 460,
            note: undefined,
          },
        ],
      },
    });
  });

  it('全部成功：提示并关闭弹窗、刷新待抄列表', async () => {
    const { onClose, onAnySaved } = setupModal();
    await submit();
    batch.triggerSuccess({
      data: [
        { roomId: 'room-1', success: true },
        { roomId: 'room-2', success: true },
      ],
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1), {
      timeout: 3000,
    });
    expect(onAnySaved).toHaveBeenCalledTimes(1);
  });

  it('部分失败：失败行标注原因，弹窗保留可修正重交', async () => {
    const { onClose, onAnySaved } = setupModal();
    await submit();
    batch.triggerSuccess({
      data: [
        { roomId: 'room-1', success: true },
        { roomId: 'room-2', success: false, error: '该表当月已有读数' },
      ],
    });
    expect(await screen.findByText('该表当月已有读数')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(onAnySaved).toHaveBeenCalledTimes(1);
  });

  it('读数清空后提交被必填校验拦截', async () => {
    setupModal();
    await userEvent.clear(readingInput(0, 'water'));
    await submit();
    expect(batch.mutate).not.toHaveBeenCalled();
  });

  it('移除一行后提交不含该任务', async () => {
    setupModal();
    // 深层 Table 内的按钮用可见文本查询：jsdom 30 的 getComputedStyle 在 role 查询的
    // isInaccessible 中对深层嵌套元素存在指数级性能缺陷，高并发下会导致测试卡死
    await userEvent.click(screen.getAllByText('移除')[1]);
    await submit();
    await waitFor(() => expect(batch.mutate).toHaveBeenCalledTimes(1), {
      timeout: 3000,
    });
    const payload = batch.mutate.mock.calls[0][0];
    expect(payload.data.readings).toHaveLength(1);
    expect(payload.data.readings[0].roomId).toBe('room-1');
  });
});
