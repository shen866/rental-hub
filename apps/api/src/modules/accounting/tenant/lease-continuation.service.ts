import {
  continueLeaseContract,
  expireBeforeMove,
  LeaseLifecycleService,
} from '../../leases';
import { transferDepositAccounts } from '../../deposit-accounts';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  In,
  IsNull,
  LessThan,
  Repository,
} from 'typeorm';
import {
  businessDateStart,
  dateKeyOf,
  startOfDay,
} from '../../../common/utils/date.util';
import {
  BillingEngineService,
  LeaseChargeAgreementsService,
} from '../../bills';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Lease, LeaseStatus } from '../../leases/entities/lease.entity';

@Injectable()
export class LeaseContinuationService {
  constructor(
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
    private readonly dataSource: DataSource,
    private readonly billing: BillingEngineService,
    private readonly lifecycle: LeaseLifecycleService,
    private readonly agreements: LeaseChargeAgreementsService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /** 锁后重查期限与办理计划，防止重复生成新约或覆盖经办人登记的意向。 */
  async autoRenewExpiredLeases(today: Date = businessDateStart()) {
    const cutoff = startOfDay(today).toDate();
    const candidates = await this.leasesRepository.find({
      where: {
        status: In([LeaseStatus.ACTIVE, LeaseStatus.EXPIRED]),
        occupiesRoom: true,
        autoRenew: true,
        endDate: LessThan(cutoff),
        legacyStage: IsNull(),
      },
      select: { id: true },
      order: { id: 'ASC' },
    });
    const leaseIds: string[] = [];
    for (const { id } of candidates) {
      const successor = await this.dataSource.transaction((manager) =>
        this.continueExpiredLease(manager, id, cutoff),
      );
      if (successor) leaseIds.push(successor.id);
    }
    return { renewedCount: leaseIds.length, leaseIds };
  }

  /** 到期次日接续占用。旧约保留签约信息与已出账单，新约接手押金、钥匙及在用服务。 */
  async continueExpiredLease(
    manager: EntityManager,
    id: string,
    cutoff = businessDateStart(),
  ) {
    const repo = manager.getRepository(Lease);
    const locked = await repo.findOne({
      where: {
        id,
        status: In([LeaseStatus.ACTIVE, LeaseStatus.EXPIRED]),
        occupiesRoom: true,
        autoRenew: true,
        legacyStage: IsNull(),
        endDate: LessThan(cutoff),
      },
      select: { id: true },
      lock: { mode: 'pessimistic_write' },
    });
    if (!locked) return;
    const old = await repo.findOneByOrFail({ id });
    if (
      !old.endDate ||
      (old.importHandover && old.importHandover.managementStatus !== 'MANAGED')
    )
      return;
    const startDate = startOfDay(old.endDate).add(1, 'day').toDate();
    const nextDay = dateKeyOf(startDate);
    // 已约定在固定期内退房，或期满次日直接换入新房时，没有原房续住的租期。
    if (
      (old.checkoutPlan && old.checkoutPlan.terminateDate < nextDay) ||
      (old.plannedTransferDate && old.plannedTransferDate <= nextDay)
    ) {
      await expireBeforeMove(manager, old);
      return;
    }
    await this.billing.billUpTo(id, {
      manager,
      horizon: old.endDate,
      forTermination: true,
    });
    const successor = await continueLeaseContract(
      manager,
      old,
      old.endDate,
      startDate,
    );
    await transferDepositAccounts(manager, id, successor.id);
    await this.agreements.transfer(manager, old.id, successor);
    if (old.importHandover)
      await this.lifecycle.updateImportedLease(manager, successor.id, {
        importHandover: {
          ...old.importHandover,
          leaseRef: successor.ref,
          termType: '不定期',
          rentFrom: [
            dateKeyOf(startDate),
            old.importHandover.rentFrom ?? '',
          ].sort()[1],
        },
      });
    await this.billing.billUpTo(successor.id, { manager, horizon: cutoff });
    await this.outbox.record(
      {
        eventType: DomainEventType.LeaseAutoRenewed,
        aggregateType: AggregateType.Lease,
        aggregateId: successor.id,
        payload: { leaseId: successor.id, previousLeaseId: id },
      },
      manager,
    );
    return successor;
  }
}
