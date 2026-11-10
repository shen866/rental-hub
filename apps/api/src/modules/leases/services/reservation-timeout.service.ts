import { Injectable } from '@nestjs/common';
import { DataSource, In, LessThanOrEqual } from 'typeorm';
import { RoomLifecycleService } from '../../apartments';
import { BillsService } from '../../bills';
import { Bill, BillSource, BillStatus } from '../../bills/entities/bill.entity';
import { Lease, LeaseStatus } from '../entities/lease.entity';

@Injectable()
export class ReservationTimeoutService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly billsService: BillsService,
  ) {}

  /** 未发生任何首款核销的预定在 48 小时后自动作废并释放；有款项时保留人工处理。 */
  async releaseExpired(now = new Date()): Promise<number> {
    const candidates = await this.dataSource.getRepository(Lease).find({
      where: {
        status: LeaseStatus.PENDING_PAYMENT,
        reservedUntil: LessThanOrEqual(now),
      },
    });
    let released = 0;
    for (const candidate of candidates) {
      await this.dataSource.transaction(async (manager) => {
        const lease = await manager.getRepository(Lease).findOne({
          where: {
            id: candidate.id,
            status: LeaseStatus.PENDING_PAYMENT,
            reservedUntil: LessThanOrEqual(now),
          },
          lock: { mode: 'pessimistic_write' },
        });
        if (!lease) return;
        const bills = await manager.getRepository(Bill).find({
          where: {
            leaseId: lease.id,
            source: BillSource.PERIODIC,
            status: In([
              BillStatus.UNPAID,
              BillStatus.PARTIAL,
              BillStatus.PENDING,
            ]),
          },
        });
        if (bills.some((bill) => bill.paidAmount !== 0)) return;
        for (const bill of bills)
          await this.billsService.void(
            bill.id,
            null,
            '预定超过 48 小时未收首款，系统自动作废',
            manager,
          );
        await manager.getRepository(Lease).update(lease.id, {
          status: LeaseStatus.VOID,
          reservedUntil: null,
        });
        await this.roomLifecycle.releaseExpiredReservation(
          manager,
          lease.roomId,
        );
        released += 1;
      });
    }
    return released;
  }
}
