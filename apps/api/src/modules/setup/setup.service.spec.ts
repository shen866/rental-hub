import { ConfigService } from '@nestjs/config';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../audit';
import { SystemState } from './entities/system-state.entity';
import { SetupService } from './setup.service';

describe('SetupService 系统配置', () => {
  const stateRepository = {
    findOneBy: jest.fn(),
    update: jest.fn(),
  };
  const service = new SetupService(
    stateRepository as unknown as Repository<SystemState>,
    {} as DataSource,
    {} as ConfigService,
    {} as AuditService,
  );

  beforeEach(() => jest.clearAllMocks());

  it('配置记录不存在时返回默认抄表提醒和工单验收配置', async () => {
    stateRepository.findOneBy.mockResolvedValue(null);

    await expect(service.getSystemSettings()).resolves.toEqual({
      meterReadingReminderDays: 7,
      skipWorkOrderAcceptance: false,
    });
  });

  it('保存后返回最新抄表提醒和工单验收配置', async () => {
    stateRepository.findOneBy.mockResolvedValue({
      meterReadingReminderDays: 3,
      skipWorkOrderAcceptance: true,
    });

    await expect(
      service.updateSystemSettings({
        meterReadingReminderDays: 3,
        skipWorkOrderAcceptance: true,
      }),
    ).resolves.toEqual({
      meterReadingReminderDays: 3,
      skipWorkOrderAcceptance: true,
    });
    expect(stateRepository.update).toHaveBeenCalledWith(
      { key: 'default' },
      { meterReadingReminderDays: 3, skipWorkOrderAcceptance: true },
    );
  });
});
