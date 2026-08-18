import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { LessThan, Repository } from 'typeorm';
import { Lease, LeaseStatus, RentCycle } from '../entities/lease.entity';

dayjs.extend(utc);

export const startOfLeaseDay = (date: Date | string) =>
  dayjs.utc(date).startOf('day');

const CYCLE_MONTHS: Record<RentCycle, number> = {
  [RentCycle.MONTHLY]: 1,
  [RentCycle.QUARTERLY]: 3,
  [RentCycle.YEARLY]: 12,
};

export const cycleMonths = (rentCycle: RentCycle): number =>
  CYCLE_MONTHS[rentCycle];

type ExpirableLease = { status: LeaseStatus; endDate: Date };

export type LeaseWithExpiredFlag<T> = T & { hasExpired: boolean };

@Injectable()
export class LeaseLifecycleService {
  constructor(
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
  ) {}

  hasExpired(lease: ExpirableLease, today: Date = new Date()): boolean {
    return (
      lease.status === LeaseStatus.ACTIVE &&
      startOfLeaseDay(today).isAfter(startOfLeaseDay(lease.endDate), 'day')
    );
  }

  withLeaseExpiredFlag<T extends ExpirableLease>(
    leases: T[],
    today: Date = new Date(),
  ): LeaseWithExpiredFlag<T>[] {
    return leases.map((lease) => ({
      ...lease,
      hasExpired: this.hasExpired(lease, today),
    }));
  }

  async expireLeases(
    today: Date = new Date(),
  ): Promise<{ expiredCount: number }> {
    const result = await this.leasesRepository.update(
      {
        status: LeaseStatus.ACTIVE,
        endDate: LessThan(startOfLeaseDay(today).toDate()),
      },
      { status: LeaseStatus.EXPIRED },
    );
    return { expiredCount: result.affected ?? 0 };
  }
}
