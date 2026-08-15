import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { LessThan, Repository } from 'typeorm';
import { Lease, LeaseStatus, RentCycle } from '../entities/lease.entity';

dayjs.extend(utc);

/** 租约日期对齐 UTC 零点 */
export const startOfLeaseDay = (date: Date | string) =>
  dayjs.utc(date).startOf('day');

/** 付款周期对应的月数 */
const CYCLE_MONTHS: Record<RentCycle, number> = {
  [RentCycle.MONTHLY]: 1,
  [RentCycle.QUARTERLY]: 3,
  [RentCycle.YEARLY]: 12,
};

/** 付款周期对应的月数 */
export const cycleMonths = (rentCycle: RentCycle): number =>
  CYCLE_MONTHS[rentCycle];

type ExpirableLease = { status: LeaseStatus; endDate: Date };

/** 附带 hasExpired 标记的租约 */
export type LeaseWithExpiredFlag<T> = T & { hasExpired: boolean };

/** 租约生命周期：过期判定与批量过期（无定时任务，供手动/后续调度调用） */
@Injectable()
export class LeaseLifecycleService {
  constructor(
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
  ) {}

  /** ACTIVE 租约的结束日早于今天（UTC）时判定为已过期 */
  hasExpired(lease: ExpirableLease, today: Date = new Date()): boolean {
    return (
      lease.status === LeaseStatus.ACTIVE &&
      startOfLeaseDay(today).isAfter(startOfLeaseDay(lease.endDate), 'day')
    );
  }

  /** 为租约列表逐条附加 hasExpired 标记 */
  withLeaseExpiredFlag<T extends ExpirableLease>(
    leases: T[],
    today: Date = new Date(),
  ): LeaseWithExpiredFlag<T>[] {
    return leases.map((lease) => ({
      ...lease,
      hasExpired: this.hasExpired(lease, today),
    }));
  }

  /** 把组织内结束日已过期的 ACTIVE 租约批量置为 EXPIRED */
  async expireLeases(
    organizationId: string,
    today: Date = new Date(),
  ): Promise<{ expiredCount: number }> {
    const result = await this.leasesRepository.update(
      {
        organizationId,
        status: LeaseStatus.ACTIVE,
        endDate: LessThan(startOfLeaseDay(today).toDate()),
      },
      { status: LeaseStatus.EXPIRED },
    );
    return { expiredCount: result.affected ?? 0 };
  }
}
