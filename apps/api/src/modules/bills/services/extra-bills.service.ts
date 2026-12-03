import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { businessDateStart } from '../../../common/utils/date.util';
import { Lease } from '../../leases/entities/lease.entity';
import { Bill, BillSource } from '../entities/bill.entity';
import { ReceivableDraft } from '../entities/receivable.types';
import { PaymentsService } from './payments.service';
import { createReceivable } from '../utils/create-receivable';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { AggregateType, DomainEventType } from '../../events/domain-event';

@Injectable()
export class ExtraBillsService {
  constructor(
    private readonly payments: PaymentsService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /** 周期服务按租赁月计费，与同次出账的当期费用共用单号。 */
  async recurring(
    lease: Lease,
    item: Partial<ReceivableDraft>,
    periodStart: Date,
    manager: EntityManager,
    statementId: string,
  ) {
    return (
      await this.create(lease, item, manager, {
        billingCycleStart: periodStart,
        statementId,
      })
    ).bill;
  }

  /** 独立费用与押金收退共用标准账单和现金流水，不改写合同条款。 */
  async create(
    lease: Lease,
    draft: Partial<ReceivableDraft>,
    manager: EntityManager,
    options: {
      source?: BillSource;
      id?: string;
      statementId?: string;
      billingCycleStart?: Date;
    } = {},
  ) {
    const date = businessDateStart();
    const repo = manager.getRepository(Bill);
    const bill = await createReceivable(
      manager,
      {
        id: options.id,
        statementId: options.statementId,
        leaseId: lease.id,
        billingDate: date,
        billingCycleStart:
          options.billingCycleStart ?? draft.periodStart ?? date,
        dueDate: date,
        source: options.source ?? BillSource.EXTRA,
      },
      draft,
    );
    await this.payments.refreshBillTotals(bill.id, manager);
    await this.outbox.record(
      {
        eventType: DomainEventType.BillGenerated,
        aggregateType: AggregateType.Bill,
        aggregateId: bill.id,
        payload: { billId: bill.id, leaseId: lease.id },
      },
      manager,
    );
    return {
      bill: await repo.findOneByOrFail({ id: bill.id }),
    };
  }
}
