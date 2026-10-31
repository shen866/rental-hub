import { ExpireMasterLeasesService } from './expire-master-leases.service';
import { MasterLeaseExpiryJob } from './master-lease-expiry.job';
import { MasterLeasesService } from './master-leases.service';
import { ActivateMasterLeaseService } from './activate-master-lease.service';

describe('MasterLeaseExpiryJob', () => {
  it('先自动激活到生效日合同，再执行到期流转', async () => {
    const expire = jest.fn().mockResolvedValue({
      expiredCount: 1,
      masterLeaseIds: ['ml1'],
    });
    const findDueDrafts = jest.fn().mockResolvedValue([{ id: 'draft-1' }]);
    const activate = jest.fn();
    const job = new MasterLeaseExpiryJob(
      { expireMasterLeases: expire } as unknown as ExpireMasterLeasesService,
      { findDueDrafts } as unknown as MasterLeasesService,
      { execute: activate } as unknown as ActivateMasterLeaseService,
    );

    await job.runDaily();

    expect(activate).toHaveBeenCalledWith('draft-1');
    expect(expire).toHaveBeenCalledTimes(1);
  });

  it('生命周期异常时只记录，不向上抛出', async () => {
    const job = new MasterLeaseExpiryJob(
      {
        expireMasterLeases: jest.fn().mockRejectedValue(new Error('db down')),
      } as unknown as ExpireMasterLeasesService,
      {
        findDueDrafts: jest.fn().mockResolvedValue([]),
      } as unknown as MasterLeasesService,
      { execute: jest.fn() } as unknown as ActivateMasterLeaseService,
    );
    await expect(job.runDaily()).resolves.toBeUndefined();
  });
});
