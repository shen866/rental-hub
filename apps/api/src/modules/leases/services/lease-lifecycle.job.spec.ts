import { LeaseLifecycleJob } from './lease-lifecycle.job';
import { LeaseLifecycleService } from './lease-lifecycle.service';

describe('LeaseLifecycleJob', () => {
  it('依次执行自动续租与到期流转', async () => {
    const lifecycle = {
      autoRenewExpiredLeases: jest
        .fn()
        .mockResolvedValue({ renewedCount: 1, leaseIds: ['l1'] }),
      expireLeases: jest.fn().mockResolvedValue({ expiredCount: 2 }),
    };
    const job = new LeaseLifecycleJob(
      lifecycle as unknown as LeaseLifecycleService,
    );

    await job.runDaily();

    expect(lifecycle.autoRenewExpiredLeases).toHaveBeenCalledTimes(1);
    expect(lifecycle.expireLeases).toHaveBeenCalledTimes(1);
  });

  it('生命周期异常时只记录，不向上抛出', async () => {
    const lifecycle = {
      autoRenewExpiredLeases: jest.fn().mockRejectedValue(new Error('db down')),
      expireLeases: jest.fn(),
    };
    const job = new LeaseLifecycleJob(
      lifecycle as unknown as LeaseLifecycleService,
    );

    await expect(job.runDaily()).resolves.toBeUndefined();
    expect(lifecycle.expireLeases).not.toHaveBeenCalled();
  });
});
