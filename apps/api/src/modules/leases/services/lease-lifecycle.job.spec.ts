import { LeaseLifecycleJob } from './lease-lifecycle.job';
import { LeaseLifecycleService } from './lease-lifecycle.service';

describe('LeaseLifecycleJob', () => {
  beforeEach(() => jest.clearAllMocks());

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
});
