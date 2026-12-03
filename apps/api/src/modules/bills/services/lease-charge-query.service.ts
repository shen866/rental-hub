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

  /** 按本页在管租约汇总当前生效的合同外服务月费。 */
  async currentMonthlyTotals(leaseIds: string[]) {
    if (!leaseIds.length) return new Map<string, number>();
    const rows = await this.charges
      .createQueryBuilder('charge')
      .select('charge.leaseId', 'leaseId')
      .addSelect('SUM(charge.monthlyAmount)', 'total')
      .where('charge.leaseId IN (:...leaseIds)', { leaseIds })
      .andWhere('charge.startDate <= :today', { today: businessToday() })
      .andWhere('(charge.stopDate IS NULL OR charge.stopDate > :today)')
      .groupBy('charge.leaseId')
      .getRawMany<{ leaseId: string; total: string }>();
    return new Map(rows.map(({ leaseId, total }) => [leaseId, Number(total)]));
  }
}
