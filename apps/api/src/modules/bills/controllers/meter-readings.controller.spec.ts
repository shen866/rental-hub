import type { OperatingRecordDeletionService } from '../../rental-properties';
import { MeterScope } from '../../apartments/entities/meter.entity';
import { PERMISSIONS } from '../../identity/permissions.constants';
import type { User } from '../../identity/entities/user.entity';
import type { MeterReadingsService } from '../services/meter-readings.service';
import { MeterReadingsController } from './meter-readings.controller';

const userWithPermissions = (permissions: string[]) =>
  ({ role: { permissions } }) as User;

describe('MeterReadingsController', () => {
  it('仅有应收查看权限时只查房间分表', () => {
    const list = jest.fn();
    const controller = new MeterReadingsController(
      {
        list,
      } as unknown as MeterReadingsService,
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
