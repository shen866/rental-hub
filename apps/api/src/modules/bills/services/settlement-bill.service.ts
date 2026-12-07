import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

import { Deposit } from '../../deposit-accounts/entities/deposit.entity';
import { Lease } from '../../leases/entities/lease.entity';
import {
  Bill,
  BillSource,
  BillStatus,
  requireBillAmount,
} from '../entities/bill.entity';
import {
  AmountConfirmation,
  BillCategory,
  ReceivableDraft,
} from '../entities/receivable.types';
import { createReceivable } from '../utils/create-receivable';
import { PaymentsService } from './payments.service';

export type CreateSettlementBillInput = {
  lease: Lease;
  terminateDate: Date;
  items: Array<Partial<ReceivableDraft>>;
};
export type SettlementBillResult = { billIds: string[]; totalAmount: number };

export type DepositBillSnapshot = {
  billId: string;
  totalAmount: number;
  amountLockedAt: string | null;
};

/** 退租费用合开结算账单，逐项抵扣并登记净额现金。 */
@Injectable()
export class SettlementBillService {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /** 一次验收生成一张结算账单，所有明细与抵扣在调用方事务中提交。 */
  async createSettlementBill(
    input: CreateSettlementBillInput,
    manager: EntityManager,
  ): Promise<SettlementBillResult | null> {
    if (!input.items.length) return null;
    const statementId = randomUUID();
    const bills: Bill[] = [];
    for (const item of input.items) {
      const bill = await createReceivable(
        manager,
        {
          statementId,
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
      totalAmount: addMoney(...bills.map((bill) => requireBillAmount(bill))),
    };
  }

  /** 作废无净现金流的结算费用，已完整冲正的流水保留审计。 */
  async voidSettlementBill(
    billId: string,
    manager: EntityManager,
  ): Promise<void> {
    const repo = manager.getRepository(Bill);
    const target = await repo.findOne({ where: { id: billId } });
    if (!target) return;
    await manager.getRepository(Lease).findOne({
      where: { id: target.leaseId },
      lock: { mode: 'pessimistic_write' },
    });
    const bill = await repo.findOneOrFail({
      where: { id: billId },
      lock: { mode: 'pessimistic_write' },
    });
    if (subMoney(bill.paidAmount ?? 0, bill.settlementOffsetAmount ?? 0) !== 0)
      throw new BadRequestException('结算费用仍有净收付，不能作废退租');
    await repo.update(billId, {
      status: BillStatus.VOID,
      settlementOffsetAmount: 0,
      paidAmount: 0,
    });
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
        confirmedAmount: 0,
        confirmationReason: null,
        confirmation: AmountConfirmation.CONFIRMED,
        supersededByCheckout: true,
      });
      await this.paymentsService.refreshBillTotals(bill.id, manager);
    }
    return bills.map((bill) => bill.id);
  }

  /** 作废退租时恢复被尾期实算替代的待抄表费用。 */
  async restoreSupersededUtilityBills(
    leaseId: string,
    manager: EntityManager,
  ): Promise<void> {
    const bills = await manager.getRepository(Bill).findBy({
      leaseId,
      source: In([BillSource.INITIAL, BillSource.PERIODIC]),
      supersededByCheckout: true,
    });
    for (const bill of bills) {
      await manager.getRepository(Bill).update(bill.id, {
        totalAmount: null,
        confirmedAmount: null,
        supersededByCheckout: false,
        confirmation: AmountConfirmation.MISSING_READING,
        confirmationReason: null,
      });
      await this.paymentsService.refreshBillTotals(bill.id, manager);
    }
  }

  /** 退租不再追收未付押金。原单和补差单均保存可恢复快照。 */
  async reconcileDepositBillForCheckout(
    deposit: Deposit,
    manager: EntityManager,
  ) {
    if (!deposit.billId) return [];
    const statuses = In([
      BillStatus.UNPAID,
      BillStatus.PARTIAL,
      BillStatus.PENDING,
      BillStatus.REFUND_PENDING,
    ]);
    const repo = manager.getRepository(Bill);
    const bills = await repo.find({
      where: [
        { id: deposit.billId, status: statuses },
        {
          adjustsBillId: deposit.billId,
          category: BillCategory.DEPOSIT,
          status: statuses,
        },
      ],
      relations: { allocations: true },
    });
    const snapshots: DepositBillSnapshot[] = [];
    for (const bill of bills) {
      snapshots.push({
        billId: bill.id,
        totalAmount: requireBillAmount(bill),
        amountLockedAt: bill.amountLockedAt?.toISOString() ?? null,
      });
      const cash = addMoney(
        bill.openingPaidAmount ?? 0,
        ...(bill.allocations ?? []).map((allocation) => allocation.amount),
      );
      const settledAmount = addMoney(cash, bill.settlementOffsetAmount ?? 0);
      await repo.update(bill.id, {
        totalAmount:
          (bill.totalAmount ?? 0) < 0
            ? Math.min(0, settledAmount)
            : Math.max(0, settledAmount),
      });
      await this.paymentsService.refreshBillTotals(bill.id, manager);
    }
    return snapshots;
  }

  /** 恢复原额后重新核对现有核销，撤销仅因退租收敛产生的金额锁。 */
  async restoreDepositBills(
    snapshots: DepositBillSnapshot[],
    manager: EntityManager,
  ) {
    for (const snapshot of snapshots) {
      await manager.getRepository(Bill).update(snapshot.billId, {
        totalAmount: snapshot.totalAmount,
        amountLockedAt: snapshot.amountLockedAt
          ? new Date(snapshot.amountLockedAt)
          : null,
        status: BillStatus.UNPAID,
      });
      await this.paymentsService.refreshBillTotals(snapshot.billId, manager);
    }
  }

  /** 正负费用按固定顺序相互抵扣，组内抵扣总额恒为零。 */
  private async offsetSettlementBills(bills: Bill[], manager: EntityManager) {
    let credit = -addMoney(
      ...bills
        .filter((bill) => requireBillAmount(bill) < 0)
        .map((bill) => requireBillAmount(bill)),
    );
    const debit = addMoney(
      ...bills
        .filter((bill) => requireBillAmount(bill) > 0)
        .map((bill) => requireBillAmount(bill)),
    );
    let remainingDebit = debit;
    for (const bill of bills) {
      const amount = requireBillAmount(bill);
      const offset =
        amount > 0
          ? Math.min(amount, credit)
          : -Math.min(-amount, remainingDebit);
      if (amount > 0) credit = subMoney(credit, offset);
      else remainingDebit = addMoney(remainingDebit, offset);
      await manager
        .getRepository(Bill)
        .update(bill.id, { settlementOffsetAmount: offset });
      await this.paymentsService.refreshBillTotals(bill.id, manager);
    }
  }
}
