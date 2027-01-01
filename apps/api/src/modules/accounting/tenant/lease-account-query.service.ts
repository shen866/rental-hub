import { AuditService } from '../../audit';
import { businessToday } from '../../../common/utils/date.util';
import {
  checkoutRentPeriod,
  presentLease,
  LeasesService,
  ListLeasesQueryDto,
} from '../../leases';
import { LeaseContractSide } from '../../leases/entities/lease-contract.entity';
import {
  hasPermission,
  PERMISSIONS,
} from '../../identity/permissions.constants';
import { LeaseChangesService } from './lease-changes.service';
import {
  canSettleLease,
  LegacyLeaseStage,
} from '../../leases/entities/lease.entity';
import { DepositService } from '../../deposit-accounts';
import { LeaseChargesService } from '../../bills';
import { addMoney } from '../../../common/utils/money.util';
import { Injectable } from '@nestjs/common';
@Injectable()
export class LeaseAccountQueryService {
  constructor(
    private readonly audit: AuditService,
    private readonly changes: LeaseChangesService,
    private readonly leases: LeasesService,
    private readonly deposits: DepositService,
    private readonly charges: LeaseChargesService,
  ) {}

  /** 合同月均费用与当日有效的合同外服务按本页租约一次汇总。 */
  async list(query: ListLeasesQueryDto) {
    const { items, total } = await this.leases.list(query);
    const services = await this.charges.currentMonthlyItems(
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
    const deposits = await this.deposits.leaseHistory(id);
    return { ...lease, deposits };
  }

  async detail(id: string, permissions: string[]) {
    const lease = await this.getById(id);
    if (!hasPermission(permissions, PERMISSIONS.MASTER_LEASE_VIEW))
      lease.contracts = lease.contracts?.filter(
        (item) => item.side === LeaseContractSide.TENANT,
      );
    return presentLease({
      ...lease,
      ...(lease.legacyStage === LegacyLeaseStage.VOID
        ? { isVoided: true, ...(await this.audit.leaseVoidRecord(id)) }
        : {}),
      ...(await this.leases.transferDetails(lease)),
      transferDefaults: lease.plannedTransferDate
        ? presentLease(
            lease,
            lease.plannedTransferDate < businessToday()
              ? businessToday()
              : lease.plannedTransferDate,
          )
        : undefined,
      canEdit: await this.changes.canEdit(lease),
      billingDates: this.changes.billingDates(lease),
      checkoutRentPeriod: lease.checkoutPlan
        ? checkoutRentPeriod(lease, lease.checkoutPlan.terminateDate)
        : undefined,
    });
  }
}
