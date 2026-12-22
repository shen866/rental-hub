import { recordBillAudit } from '../utils/bill-audit';
import { dateKeyOf } from '../../../common/utils/date.util';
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
  unpaid?: Bill[];
};
export type SettlementBillResult = { billIds: string[]; totalAmount: number };

export type DepositBillSnapshot = {
  billId: string;
  totalAmount: number;
  amountLockedAt: string | null;
};

/** 只撤销退租日之后尚未收取的周期租金和固定费，已付款仍参与退租轧差。 */
export function unusedAdvance(bill: Bill, terminateDate: Date) {
  return (
    bill.source === BillSource.PERIODIC &&
    (bill.category === BillCategory.RENT ||
      bill.category === BillCategory.FEE) &&
    bill.status === BillStatus.UNPAID &&
    bill.paidAmount === 0 &&
    !bill.amountLockedAt &&
    !bill.adjustsBillId &&
    !bill.adjustmentCheckoutId &&
    dateKeyOf(bill.periodStart) > dateKeyOf(terminateDate)
  );
}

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
    await this.offsetSettlementBills(
      [...(input.unpaid ?? []), ...bills],
      manager,
    );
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

  /** 租约锁内标记被本次交接取消的预出账单，原值留给撤销结算恢复。 */
  async cancelUnusedAdvances(
    leaseId: string,
    terminateDate: Date,
    checkoutId: string,
    operatorId: string,
    manager: EntityManager,
  ) {
    const repo = manager.getRepository(Bill);
    const bills = await repo.find({
      where: {
        leaseId,
        source: BillSource.PERIODIC,
        status: BillStatus.UNPAID,
      },
      lock: { mode: 'pessimistic_write' },
    });
    for (const bill of bills) {
      if (!unusedAdvance(bill, terminateDate)) continue;
      const change = {
        status: BillStatus.VOID,
        adjustmentCheckoutId: checkoutId,
        revision: bill.revision + 1,
      };
      await recordBillAudit(
        manager,
        bill,
        'VOID',
        '退租后未开始的计费周期',
        operatorId,
        change,
      );
      await repo.update(bill.id, change);
    }
  }

  /** 只恢复本次交接自动撤销的周期原单，保留人工作废及差额单。 */
  async restoreUnusedAdvances(
    leaseId: string,
    checkoutId: string,
    operatorId: string,
    manager: EntityManager,
  ) {
    const repo = manager.getRepository(Bill);
    const bills = await repo.find({
      where: {
        leaseId,
        source: BillSource.PERIODIC,
        status: BillStatus.VOID,
        adjustmentCheckoutId: checkoutId,
      },
      lock: { mode: 'pessimistic_write' },
    });
    for (const bill of bills) {
      const change = {
        status: BillStatus.UNPAID,
        adjustmentCheckoutId: null,
        revision: bill.revision + 1,
      };
      await recordBillAudit(
        manager,
        bill,
        'RESTORE',
        '撤销退租，恢复周期账单',
        operatorId,
        change,
      );
      await repo.update(bill.id, change);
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

  /** 原房应退可以抵扣新房首期，双方抵扣额之和为零，不生成虚构收退款。 */
  async offsetTransfer(
    manager: EntityManager,
    oldIds: string[],
    leaseId: string,
  ) {
    const bills = manager.getRepository(Bill);
    const original = await bills.findBy({ id: In(oldIds) });
    const initial = await bills.findBy({
      leaseId,
      source: BillSource.INITIAL,
      status: BillStatus.UNPAID,
    });
    if (!initial.length) throw new BadRequestException('未生成新房首期账单');
    await this.offsetSettlementBills([...original, ...initial], manager);
    return initial.map((b) => b.id);
  }
  /** 撤销仅退回本次抵扣。已产生现金或原账单被改动时整笔拒绝。 */
  async restoreMergedBill(
    manager: EntityManager,
    leaseId: string,
    prior: {
      billId: string;
      amount: number;
      previousOffset: number;
      previousLock: string | null;
    },
  ) {
    const repo = manager.getRepository(Bill);
    const bill = await repo.findOneOrFail({
      where: { id: prior.billId, leaseId },
      lock: { mode: 'pessimistic_write' },
    });
    if (
      bill.status !== BillStatus.PAID ||
      bill.settlementOffsetAmount !==
        addMoney(prior.previousOffset, prior.amount)
    )
      throw new BadRequestException('合并账单已发生收付或变更，不能作废退租');
    await repo.update(bill.id, {
      settlementOffsetAmount: prior.previousOffset,
      amountLockedAt: prior.previousLock ? new Date(prior.previousLock) : null,
      status: BillStatus.UNPAID,
    });
    await this.paymentsService.refreshBillTotals(bill.id, manager);
  }

  /** 只抵扣剩余余额，保留原有核销与抵扣，新增正负抵扣额之和为零。 */
  private async offsetSettlementBills(bills: Bill[], manager: EntityManager) {
    const balances = bills.map((bill) =>
      subMoney(requireBillAmount(bill), bill.paidAmount ?? 0),
    );
    let credit = -addMoney(...balances.filter((amount) => amount < 0));
    let remainingDebit = addMoney(...balances.filter((amount) => amount > 0));
    for (const [index, bill] of bills.entries()) {
      const amount = balances[index];
      const offset =
        amount > 0
          ? Math.min(amount, credit)
          : -Math.min(-amount, remainingDebit);
      if (amount > 0) credit = subMoney(credit, offset);
      else remainingDebit = addMoney(remainingDebit, offset);
      await manager.getRepository(Bill).update(bill.id, {
        settlementOffsetAmount: addMoney(
          bill.settlementOffsetAmount ?? 0,
          offset,
        ),
      });
      await this.paymentsService.refreshBillTotals(bill.id, manager);
    }
  }
}
