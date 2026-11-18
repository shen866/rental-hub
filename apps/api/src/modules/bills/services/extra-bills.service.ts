import { recordBillAudit } from '../utils/bill-audit';
import { Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { businessDateStart } from '../../../common/utils/date.util';
import { Lease } from '../../leases/entities/lease.entity';
import {
  AUTOMATIC_BILL_SOURCES,
  Bill,
  BillSource,
  BillStatus,
} from '../entities/bill.entity';
import { BillItem } from '../entities/bill-item.entity';
import { PaymentsService } from './payments.service';
import { allocateBillRef } from '../utils/bill-ref';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { AggregateType, DomainEventType } from '../../events/domain-event';

@Injectable()
export class ExtraBillsService {
  constructor(
    private readonly payments: PaymentsService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /** 未收取的房租账单合并本期服务费，已结清时补开独立账单。 */
  async recurring(
    lease: Lease,
    name: string,
    item: Partial<BillItem>,
    periodStart: Date,
    manager: EntityManager,
  ) {
    const bill = await manager.getRepository(Bill).findOne({
      where: {
        leaseId: lease.id,
        source: In(AUTOMATIC_BILL_SOURCES),
        periodStart,
      },
      relations: { items: true },
    });
    if (
      !bill ||
      bill.paidAmount !== 0 ||
      ![BillStatus.UNPAID, BillStatus.PENDING].includes(bill.status)
    )
      return (await this.create(lease, name, [item], manager)).bill;
    await manager.getRepository(BillItem).save({ ...item, billId: bill.id });
    await manager.getRepository(Bill).increment({ id: bill.id }, 'revision', 1);
    await this.payments.refreshBillTotals(bill.id, manager);
    await recordBillAudit(
      manager,
      bill,
      'SERVICE_CHARGE',
      '计入本期关联服务费',
      null,
      { addedItem: item },
    );
    return manager.getRepository(Bill).findOneByOrFail({ id: bill.id });
  }

  /** 独立费用与押金收退共用标准账单和现金流水，不改写合同条款。 */
  async create(
    lease: Lease,
    name: string,
    items: Array<Partial<BillItem>>,
    manager: EntityManager,
    source = BillSource.EXTRA,
    id?: string,
  ) {
    const date = businessDateStart();
    const repo = manager.getRepository(Bill);
    const bill = await repo.save(
      repo.create({
        id,
        leaseId: lease.id,
        ref: await allocateBillRef(manager, date),
        name: `${lease.room?.apartment?.name ?? ''} ${lease.room?.roomNo ?? ''} · ${name}`,
        billingDate: date,
        periodStart: items[0]?.periodStart ?? date,
        dueDate: date,
        source,
        status: BillStatus.UNPAID,
      }),
    );
    const savedItems = await manager
      .getRepository(BillItem)
      .save(
        items.map((item) =>
          manager.getRepository(BillItem).create({ ...item, billId: bill.id }),
        ),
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
      items: savedItems,
    };
  }
}
