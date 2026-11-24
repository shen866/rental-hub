import { Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Deposit } from '../../leases/entities/deposit.entity';
import type { Lease } from '../../leases/entities/lease.entity';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import {
  AmountConfirmation,
  BillCategory,
  ReceivableDraft,
} from '../entities/receivable.types';
import { createReceivable } from '../utils/create-receivable';
import { PaymentsService } from './payments.service';

import { UTILITY_SUPERSEDED_BY_CHECKOUT_REASON } from '../utils/utility-confirmation';
export type CreateSettlementBillInput = {
  lease: Lease;
  terminateDate: Date;
  items: Array<Partial<ReceivableDraft>>;
};
export type SettlementBillResult = { billIds: string[]; totalAmount: number };

/** 退租费用逐项开单，正负费用抵扣与净额现金流水分别记录。 */
@Injectable()
export class SettlementBillService {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /** 每项结算费用各成应收/应退单，组内抵扣不生成现金流水。 */
  async createSettlementBill(
    input: CreateSettlementBillInput,
    manager: EntityManager,
  ): Promise<SettlementBillResult | null> {
    if (!input.items.length) return null;
    const bills: Bill[] = [];
    for (const item of input.items) {
      const bill = await createReceivable(
        manager,
        {
          leaseId: input.lease.id,
          billingDate: input.terminateDate,
          billingCycleStart: input.terminateDate,
          dueDate: input.terminateDate,
          source: BillSource.SETTLEMENT,
        },
        item,
      );
      bills.push(bill);
      await this.outbox.record(
        {
          eventType: DomainEventType.BillGenerated,
          aggregateType: AggregateType.Bill,
          aggregateId: bill.id,
          payload: { billId: bill.id, leaseId: input.lease.id },
        },
        manager,
      );
    }
    await this.offsetSettlementBills(bills, manager);
    return {
      billIds: bills.map((bill) => bill.id),
      totalAmount: addMoney(...bills.map((bill) => bill.totalAmount)),
    };
  }

  /** 正负费用按固定顺序相互抵扣，组内抵扣总额恒为零。 */
  private async offsetSettlementBills(bills: Bill[], manager: EntityManager) {
    let credit = -addMoney(
      ...bills
        .filter((bill) => bill.totalAmount < 0)
        .map((bill) => bill.totalAmount),
    );
    const debit = addMoney(
      ...bills
        .filter((bill) => bill.totalAmount > 0)
        .map((bill) => bill.totalAmount),
    );
    let remainingDebit = debit;
    for (const bill of bills) {
      const offset =
        bill.totalAmount > 0
          ? Math.min(bill.totalAmount, credit)
          : -Math.min(-bill.totalAmount, remainingDebit);
      if (bill.totalAmount > 0) credit = subMoney(credit, offset);
      else remainingDebit = addMoney(remainingDebit, offset);
      await manager
        .getRepository(Bill)
        .update(bill.id, { settlementOffsetAmount: offset });
      await this.paymentsService.refreshBillTotals(bill.id, manager);
    }
  }

  /** 尾期实算已覆盖的待抄表应收置零确认，避免重复出账。 */
  async supersedePendingUtilityBills(
    leaseId: string,
    manager: EntityManager,
  ): Promise<string[]> {
    const bills = await manager.getRepository(Bill).findBy({
      leaseId,
      source: In([BillSource.INITIAL, BillSource.PERIODIC]),
      category: BillCategory.UTILITY,
      status: BillStatus.PENDING,
    });
    for (const bill of bills) {
      await manager.getRepository(Bill).update(bill.id, {
        totalAmount: 0,
        confirmation: AmountConfirmation.CONFIRMED,
        confirmationReason: UTILITY_SUPERSEDED_BY_CHECKOUT_REASON,
      });
      await this.paymentsService.refreshBillTotals(bill.id, manager);
    }
    return bills.map((bill) => bill.id);
  }

  /** 未收押金不再追收；部分实收保留为押金应收，供退租清算。 */
  async reconcileDepositBillForCheckout(
    deposit: Deposit,
    manager: EntityManager,
  ): Promise<void> {
    if (!deposit.billId) return;
    const bill = await manager.getRepository(Bill).findOne({
      where: { id: deposit.billId },
      relations: { allocations: true },
    });
    if (
      !bill ||
      ![BillStatus.UNPAID, BillStatus.PARTIAL, BillStatus.PENDING].includes(
        bill.status,
      )
    )
      return;
    const cash = addMoney(
      bill.openingPaidAmount ?? 0,
      ...(bill.allocations ?? []).map((allocation) => allocation.amount),
    );
    await manager
      .getRepository(Bill)
      .update(bill.id, { totalAmount: Math.max(0, cash) });
    await this.paymentsService.refreshBillTotals(bill.id, manager);
  }
}
