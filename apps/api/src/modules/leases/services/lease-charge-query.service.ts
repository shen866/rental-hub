import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { businessToday } from '../../../common/utils/date.util';
import { LeaseCharge } from '../entities/lease-charge.entity';

@Injectable()
export class LeaseChargeQueryService {
  constructor(
    @InjectRepository(LeaseCharge)
    private readonly charges: Repository<LeaseCharge>,
  ) {}

  /** 按本页在管租约批量读取当前生效的服务名称和月费。 */
  async currentMonthlyItems(leaseIds: string[]) {
    const byLease = new Map<string, { name: string; amount: number }[]>();
    if (!leaseIds.length) return byLease;
    const rows = await this.charges
      .createQueryBuilder('charge')
      .select([
        'charge.id',
        'charge.leaseId',
        'charge.name',
        'charge.monthlyAmount',
      ])
      .where('charge.leaseId IN (:...leaseIds)', { leaseIds })
      .andWhere('charge.startDate <= :today', { today: businessToday() })
      .andWhere('(charge.stopDate IS NULL OR charge.stopDate > :today)')
      .orderBy('charge.createdAt', 'ASC')
      .addOrderBy('charge.id', 'ASC')
      .getMany();
    for (const row of rows) {
      const items = byLease.get(row.leaseId) ?? [];
      items.push({ name: row.name, amount: row.monthlyAmount });
      byLease.set(row.leaseId, items);
    }
    return byLease;
  }
}
