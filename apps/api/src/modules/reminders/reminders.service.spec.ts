import { DataSource } from 'typeorm';
import { MeterReadingsService } from '../bills';
import { RemindersService } from './reminders.service';

import { SystemSettingsService } from '../setup';

const readingTask = {
  taskId: 'lease-1:2026-12',
  leaseId: 'lease-1',
  roomNo: '101',
  apartmentName: '百福公寓',
  month: '2026-12',
  billingDate: new Date('2026-12-15T00:00:00Z'),
};
const listTasks = jest.fn();

describe('RemindersService', () => {
  const repository = {
    find: jest.fn().mockResolvedValue([]),
  };
  const dataSource = {
    getRepository: jest.fn().mockReturnValue(repository),
  } as unknown as DataSource;
  const meterReadings = { listTasks } as unknown as MeterReadingsService;
  const settings = { getSystemSettings: jest.fn() };
  const service = new RemindersService(
    dataSource,
    settings as unknown as SystemSettingsService,
    meterReadings,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    repository.find.mockResolvedValue([]);
    listTasks.mockResolvedValue({ items: [readingTask], total: 1 });
  });

  it.each([0, 3, 30])('按配置的 %i 天窗口生成抄表待办', async (days) => {
    settings.getSystemSettings.mockResolvedValue({
      meterReadingReminderDays: days,
    });

    const result = await service.list();

    expect(listTasks).toHaveBeenCalledWith({
      pageSize: 1000,
      upcomingDays: days,
    });
    expect(result[0]).toEqual(expect.objectContaining({ windowDays: days }));
  });
});
