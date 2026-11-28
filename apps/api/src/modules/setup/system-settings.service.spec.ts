import { Repository } from 'typeorm';
import { SystemState } from './entities/system-state.entity';
import { SystemSettingsService } from './system-settings.service';

describe('SystemSettingsService 系统配置', () => {
  const stateRepository = {
    findOneBy: jest.fn(),
    update: jest.fn(),
  };
  const service = new SystemSettingsService(
    stateRepository as unknown as Repository<SystemState>,
  );

  beforeEach(() => jest.clearAllMocks());

  it('配置记录不存在时返回默认抄表提醒和工单验收配置', async () => {
    stateRepository.findOneBy.mockResolvedValue(null);

    await expect(service.getSystemSettings()).resolves.toEqual({
      meterReadingReminderDays: 7,
      skipWorkOrderAcceptance: false,
    });
  });

  it.each([
    { meterReadingReminderDays: 0 },
    { skipWorkOrderAcceptance: false },
  ])('只写入提交的配置 %j', async (patch) => {
    await service.updateSystemSettings(patch);
    expect(stateRepository.update).toHaveBeenCalledWith(
      { key: 'default' },
      patch,
    );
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
