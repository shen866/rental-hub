import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { LeaseLifecycleService } from './lease-lifecycle.service';
import { ReservationTimeoutService } from './reservation-timeout.service';

@Injectable()
export class LeaseLifecycleJob {
  private readonly logger = new Logger(LeaseLifecycleJob.name);

  constructor(
    private readonly lifecycle: LeaseLifecycleService,
    private readonly reservationTimeout: ReservationTimeoutService,
  ) {}

  @Cron('0 0 * * *', { timeZone: 'Asia/Shanghai' })
  async runDaily(): Promise<void> {
    try {
      const renewed = await this.lifecycle.autoRenewExpiredLeases();
      const expired = await this.lifecycle.expireLeases();
      this.logger.log(
        `租约到期分流完成：自动续租 ${renewed.renewedCount}，待退租 ${expired.expiredCount}`,
      );
    } catch (error) {
      this.logger.error('每日租约生命周期流转失败', error as Error);
    }
  }

  @Cron('*/5 * * * *', { timeZone: 'Asia/Shanghai' })
  async releaseExpiredReservations(): Promise<void> {
    try {
      const count = await this.reservationTimeout.releaseExpired();
      if (count > 0) this.logger.log(`已释放 ${count} 个超时预定`);
    } catch (error) {
      this.logger.error('预定超时释放失败', error as Error);
    }
  }
}
