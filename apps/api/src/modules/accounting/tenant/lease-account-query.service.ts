import { LeasesService, ListLeasesQueryDto } from '../../leases';
import { canSettleLease } from '../../leases/entities/lease.entity';
import { Deposit } from '../../deposit-accounts/entities/deposit.entity';
import { addMoney } from '../../../common/utils/money.util';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { businessToday } from '../../../common/utils/date.util';
import { LeaseCharge } from '../../bills/entities/lease-charge.entity';

@Injectable()
export class LeaseAccountQueryService {
  constructor(
    private readonly leases: LeasesService,
    @InjectRepository(Deposit) private readonly deposits: Repository<Deposit>,
    @InjectRepository(LeaseCharge)
    private readonly charges: Repository<LeaseCharge>,
  ) {}

  /** 合同月均费用与当日有效的合同外服务按本页租约一次汇总。 */
  async list(query: ListLeasesQueryDto) {
    const { items, total } = await this.leases.list(query);
    const services = await this.currentMonthlyItems(
      items.filter(canSettleLease).map((lease) => lease.id),
    );
    return {
      total,
      items: items.map(({ monthlyContractItems, ...lease }) => {
        const monthlyFixedItems = [
          ...monthlyContractItems,
          ...(services.get(lease.id) ?? []),
        ];
        return {
          ...lease,
          monthlyFixedItems,
          monthlyFixedAmount: addMoney(
            ...monthlyFixedItems.map((item) => item.amount),
          ),
        };
      }),
    };
  }

  async getById(id: string) {
    const lease = await this.leases.getById(id);
    const deposits = await this.deposits.find({
      where: { leaseId: id },
      relations: { transactions: true },
    });
    return { ...lease, deposits };
  }

  /** 按本页在管租约批量读取当前生效的服务名称和月费。 */
  private async currentMonthlyItems(leaseIds: string[]) {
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
