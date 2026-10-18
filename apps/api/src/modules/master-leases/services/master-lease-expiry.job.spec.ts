import { ExpireMasterLeasesService } from './expire-master-leases.service';
import { MasterLeaseExpiryJob } from './master-lease-expiry.job';

describe('MasterLeaseExpiryJob', () => {
  it('每日 00:01 执行拿房合同到期流转', async () => {
    const expire = jest.fn().mockResolvedValue({
      expiredCount: 1,
      masterLeaseIds: ['ml1'],
    });
    const job = new MasterLeaseExpiryJob({
      expireMasterLeases: expire,
    } as unknown as ExpireMasterLeasesService);

    await job.runDaily();

    expect(expire).toHaveBeenCalledTimes(1);
  });

  it('到期流转异常时只记录，不向上抛出', async () => {
    const job = new MasterLeaseExpiryJob({
      expireMasterLeases: jest.fn().mockRejectedValue(new Error('db down')),
    } as unknown as ExpireMasterLeasesService);

    await expect(job.runDaily()).resolves.toBeUndefined();
  });
});
