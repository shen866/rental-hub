import { LeaseLifecycleJob } from './lease-lifecycle.job';
import { LeaseLifecycleService } from './lease-lifecycle.service';
import { ReservationTimeoutService } from './reservation-timeout.service';

describe('LeaseLifecycleJob', () => {
  const reservation = { releaseExpired: jest.fn() };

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
      reservation as unknown as ReservationTimeoutService,
    );
    await job.runDaily();
    expect(lifecycle.autoRenewExpiredLeases).toHaveBeenCalledTimes(1);
    expect(lifecycle.expireLeases).toHaveBeenCalledTimes(1);
  });

  it('定时释放超时预定', async () => {
    reservation.releaseExpired.mockResolvedValue(2);
    const job = new LeaseLifecycleJob(
      {} as LeaseLifecycleService,
      reservation as unknown as ReservationTimeoutService,
    );
    await job.releaseExpiredReservations();
    expect(reservation.releaseExpired).toHaveBeenCalledTimes(1);
  });
});
