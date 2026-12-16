import { SystemSettingsService } from './system-settings.service';
it('读取公寓设置，缺少归属时拒绝回退到全局设置', async () => {
  const settings = {
    meterReadingReminderDays: 0,
    skipWorkOrderAcceptance: true,
  };
  const query = jest
    .fn()
    .mockResolvedValueOnce([settings])
    .mockResolvedValue([]);
  const service = new SystemSettingsService({ manager: { query } } as never);
  await expect(service.getSystemSettings()).resolves.toEqual(settings);
  await expect(service.getSystemSettings()).rejects.toThrow('缺少公寓设置');
});
