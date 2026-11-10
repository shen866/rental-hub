import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { addMoney } from '../../../common/utils/money.util';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Deposit } from '../../leases/entities/deposit.entity';
import { Lease } from '../../leases/entities/lease.entity';
import { PaymentAllocation } from '../entities/payment-allocation.entity';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import { BillItem } from '../entities/bill-item.entity';
import { allocateBillRef } from '../utils/bill-ref';
import { billDisplayNameOf } from '../utils/bill-name';
import { allocateDepositShares } from '../utils/deposit-allocation';
import { PaymentsService } from './payments.service';

export type CreateSettlementBillInput = {
  lease: Lease;
  terminateDate: Date;
  items: Array<Partial<BillItem>>;
};

export type SettlementBillResult = {
  billId: string;
  totalAmount: number;
  status: BillStatus;
};

/**
 * 退租结算账单写入（bills 域）：Checkout 只负责汇总费用项与金额，
 * 账单编号、名称、条目落库、总额/状态回写与 BillGenerated 事件统一在此完成。
 */
@Injectable()
export class SettlementBillService {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /** 创建轧差结算账单；无任何条目时不建单，返回 null。 */
  async createSettlementBill(
    input: CreateSettlementBillInput,
    manager: EntityManager,
  ): Promise<SettlementBillResult | null> {
    const { lease, terminateDate, items } = input;
    if (items.length === 0) return null;

    const bill = await manager.getRepository(Bill).save(
      manager.getRepository(Bill).create({
        leaseId: lease.id,
        ref: await allocateBillRef(manager, terminateDate),
        name: billDisplayNameOf({
          source: BillSource.SETTLEMENT,
          billingDate: terminateDate,
          apartmentName: lease.room?.apartment?.name,
          roomNo: lease.room?.roomNo,
        }),
        billingDate: terminateDate,
        periodStart: terminateDate,
        dueDate: terminateDate,
        source: BillSource.SETTLEMENT,
        status: BillStatus.UNPAID,
      }),
    );
    await manager
      .getRepository(BillItem)
      .save(
        items.map((item) =>
          manager.getRepository(BillItem).create({ ...item, billId: bill.id }),
        ),
      );
    await this.paymentsService.refreshBillTotals(bill.id, manager);
    await this.outbox.record(
      {
        eventType: DomainEventType.BillGenerated,
        aggregateType: AggregateType.Bill,
        aggregateId: bill.id,
        payload: { billId: bill.id, leaseId: lease.id },
      },
      manager,
    );

    const refreshed = await manager
      .getRepository(Bill)
      .findOneByOrFail({ id: bill.id });
    return {
      billId: refreshed.id,
      totalAmount: refreshed.totalAmount,
      status: refreshed.status,
    };
  }

  /** 作废未发生现金流的结算账单；与收退款共用父租约锁，已收付则整笔拒绝。 */
  async voidSettlementBill(
    billId: string,
    manager: EntityManager,
  ): Promise<void> {
    const billRepo = manager.getRepository(Bill);
    const target = await billRepo.findOne({ where: { id: billId } });
    if (!target) return;
    await manager.getRepository(Lease).findOne({
      where: { id: target.leaseId },
      lock: { mode: 'pessimistic_write' },
    });
    const bill = await billRepo.findOne({
      where: { id: billId },
      lock: { mode: 'pessimistic_write' },
    });
    const cashFlow = await manager.getRepository(PaymentAllocation).findOne({
      where: { billId },
      select: { id: true },
    });
    if (cashFlow || (bill && (bill.paidAmount ?? 0) !== 0))
      throw new BadRequestException('结算账单已发生收款或退款，不能作废退租');
    await manager.getRepository(BillItem).update({ billId }, { amount: 0 });
    await billRepo.update(billId, {
      status: BillStatus.VOID,
      totalAmount: 0,
    });
  }

  /**
   * 退租时收敛未结清的押金应收（条目清零留痕；已结清部分保留）：
   * 存量独立押金账单整单作废；首期合并账单仅收敛押金条目为账单口径已收额，
   * 并重算账单总额与状态。
   */
  async reconcileDepositBillForCheckout(
    deposit: Deposit,
    manager: EntityManager,
  ): Promise<void> {
    if (!deposit.billId) return;
    const bill = await manager.getRepository(Bill).findOne({
      where: { id: deposit.billId },
      relations: { items: true, allocations: true },
    });
    if (
      !bill ||
      ![BillStatus.UNPAID, BillStatus.PARTIAL, BillStatus.PENDING].includes(
        bill.status,
      )
    ) {
      return;
    }
    if (bill.source === BillSource.DEPOSIT) {
      await manager
        .getRepository(BillItem)
        .update({ billId: bill.id }, { amount: 0 });
      await manager.getRepository(Bill).update(bill.id, {
        status: BillStatus.VOID,
        totalAmount: 0,
      });
      return;
    }
    if (!deposit.itemId) return;
    const item = (bill.items ?? []).find(
      (candidate) => candidate.id === deposit.itemId,
    );
    if (!item) return;
    const netPaidAmount = addMoney(
      bill.openingPaidAmount ?? 0,
      ...(bill.allocations ?? bill.payments ?? []).map((allocation) =>
        addMoney(allocation.amount, allocation.discountAmount),
      ),
    );
    const share = allocateDepositShares(bill.items ?? [], netPaidAmount).get(
      deposit.itemId,
    );
    await manager
      .getRepository(BillItem)
      .update(item.id, { amount: share ?? 0 });
    await this.paymentsService.refreshBillTotals(bill.id, manager);
  }
}
