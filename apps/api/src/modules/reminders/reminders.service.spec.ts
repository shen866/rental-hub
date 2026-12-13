import { businessDateStart } from '../../common/utils/date.util';
import { DataSource } from 'typeorm';
import { BillsService, MeterReadingsService } from '../bills';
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
    {
      overdueReminders: jest.fn().mockResolvedValue([]),
    } as unknown as BillsService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    repository.find.mockResolvedValue([]);
    listTasks.mockResolvedValue({ items: [readingTask], total: 1 });
  });

  it('房间查看岗位只查询空置房，不加载租客、合同、账单或抄表任务', async () => {
    settings.getSystemSettings.mockResolvedValue({
      meterReadingReminderDays: 3,
    });
    await expect(service.list(['room:view'])).resolves.toEqual([]);
    expect(repository.find).toHaveBeenCalledTimes(1);
    expect(repository.find).toHaveBeenCalledWith(
      expect.objectContaining({ relations: { apartment: true } }),
    );
    expect(listTasks).not.toHaveBeenCalled();
  });

  it('批量核对到期拿房合同，仅返回对应公寓且有权查看的租约', async () => {
    settings.getSystemSettings.mockResolvedValue({
      meterReadingReminderDays: 3,
    });
    const masters = ['a', 'b', 'c'].map((id) => ({
      id,
      apartmentId: id,
      apartment: { name: id },
      endDate: businessDateStart(),
    }));
    const leases = masters.map(({ id }) => ({
      id,
      room: { apartmentId: id, roomNo: '101' },
      tenant: { name: id },
      endDate: null,
    }));
    repository.find
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(masters)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(leases);
    const items = await service.list(['lease:view', 'master_lease:view']);
    expect(repository.find).toHaveBeenCalledTimes(5);
    expect(items).toHaveLength(3);
    for (const { id } of masters)
      expect(
        items.find((i) => i.id === 'master-expiring-' + id)?.metadata,
      ).toMatchObject({ conflicts: [{ leaseId: id }] });
    repository.find.mockClear().mockResolvedValueOnce(masters);
    const restricted = await service.list(['master_lease:view']);
    expect(repository.find).toHaveBeenCalledTimes(1);
    expect(restricted[0].metadata).toMatchObject({ conflicts: [] });
  });

  it.each([0, 3, 30])('按配置的 %i 天窗口生成抄表待办', async (days) => {
    settings.getSystemSettings.mockResolvedValue({
      meterReadingReminderDays: days,
    });

    const result = await service.list(['bill:view']);

    expect(listTasks).toHaveBeenCalledWith({
      pageSize: 1000,
      upcomingDays: days,
    });
    expect(result[0]).toEqual(expect.objectContaining({ windowDays: days }));
  });
});
