import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { startOfUtcDay } from '../../../common/utils/date.util';
import { Lease, LeaseStatus } from '../entities/lease.entity';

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
      startOfUtcDay(today).isAfter(startOfUtcDay(lease.endDate), 'day')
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
        endDate: LessThan(startOfUtcDay(today).toDate()),
      },
      { status: LeaseStatus.EXPIRED },
    );
    return { expiredCount: result.affected ?? 0 };
  }
}
