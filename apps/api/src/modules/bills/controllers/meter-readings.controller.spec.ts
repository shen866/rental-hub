import type { SystemSettingsService } from '../../setup';
import type { OperatingRecordDeletionService } from '../../rental-properties';
import { MeterScope } from '../../apartments/entities/meter.entity';
import { PERMISSIONS } from '../../identity/permissions.constants';
import type { User } from '../../identity/entities/user.entity';
import type { MeterReadingsService } from '../services/meter-readings.service';
import { MeterReadingsController } from './meter-readings.controller';

const userWithPermissions = (permissions: string[]) =>
  ({ role: { permissions } }) as User;

describe('MeterReadingsController', () => {
  const settings = {
    getSystemSettings: jest
      .fn()
      .mockResolvedValue({ meterReadingReminderDays: 2 }),
  } as unknown as SystemSettingsService;
  it('提醒按本栋的窗口天数计算，提前抄表列表沿用请求天数', async () => {
    const listTasks = jest.fn();
    const controller = new MeterReadingsController(
      { listTasks } as unknown as MeterReadingsService,
      settings,
      {} as OperatingRecordDeletionService,
    );
    await controller.listTasks({
      reminderWindow: 'apartment',
      upcomingDays: 30,
    });
    await controller.listTasks({ upcomingDays: 30 });
    expect(listTasks).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ upcomingDays: 2 }),
    );
    expect(listTasks).toHaveBeenNthCalledWith(2, { upcomingDays: 30 });
  });
  it('仅有应收查看权限时只查房间分表', () => {
    const list = jest.fn();
    const controller = new MeterReadingsController(
      {
        list,
      } as unknown as MeterReadingsService,
      settings,
      {} as OperatingRecordDeletionService,
    );

    controller.list(
      { apartmentId: 'a1' },
      userWithPermissions([PERMISSIONS.BILL_VIEW]),
    );

    expect(list).toHaveBeenCalledWith(
      { apartmentId: 'a1', meterScope: MeterScope.ROOM },
      undefined,
      undefined,
    );
  });

  it('仅有应付查看权限时强制只查公寓总表', () => {
    const list = jest.fn();
    const controller = new MeterReadingsController(
      {
        list,
      } as unknown as MeterReadingsService,
      settings,
      {} as OperatingRecordDeletionService,
    );

    controller.list(
      { apartmentId: 'a1', meterScope: MeterScope.ROOM },
      userWithPermissions([PERMISSIONS.EXPENSE_VIEW]),
    );

    expect(list).toHaveBeenCalledWith(
      { apartmentId: 'a1', meterScope: MeterScope.APARTMENT },
      undefined,
      undefined,
    );
  });
});
