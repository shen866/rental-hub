import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import {
  addMoney,
  depositAvailable,
  roundMoney,
  subMoney,
} from '../../../common/utils/money.util';
import { Bill, BillSource, BillStatus } from '../../bills/entities/bill.entity';
import { Payment } from '../../bills/entities/payment.entity';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { PaymentsService } from '../../bills/services/payments.service';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../entities/deposit-transaction.entity';
import { Deposit, DepositStatus } from '../entities/deposit.entity';
import { DepositService } from './deposit.service';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

export type SettleDepositInput = {
  operatorId: string;
  refundMethod?: PaymentMethod;
  note?: string;
};

export type SettleDepositResult = {
  deposits: Deposit[];
  deductTransactions: DepositTransaction[];
  refundTransactions: DepositTransaction[];
  unpaidBeforeAmount: number;
  deductedAmount: number;
  refundedAmount: number;
  outstandingAmount: number;
  settlementBillIds: string[];
};

const UNDISTRIBUTED_DEPOSIT_STATUSES = [
  DepositStatus.UNPAID,
  DepositStatus.PARTIAL,
  DepositStatus.PAID,
];

@Injectable()
export class SettleDepositService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly depositService: DepositService,
    private readonly paymentsService: PaymentsService,
    private readonly outbox: OutboxPublisher,
  ) {}

  private bills(manager: EntityManager) {
    return manager.getRepository(Bill);
  }

  private payments(manager: EntityManager) {
    return manager.getRepository(Payment);
  }

  async execute(
    leaseId: string,
    input: SettleDepositInput,
  ): Promise<SettleDepositResult> {
    return this.dataSource.transaction((manager) =>
      this.settle(leaseId, input, manager),
    );
  }

  /**
   * 押金清算（事务内执行），编排五个步骤：
   * 同步押金实收 → 押金抵扣未结账单 → 退还剩余押金 → 尾账改标 SETTLEMENT →
   * 为发生扣/退的押金发布 DepositSettled 事件。
   */
  async settle(
    leaseId: string,
    input: SettleDepositInput,
    manager: EntityManager,
  ): Promise<SettleDepositResult> {
    await this.syncDepositsFromBills(leaseId, input.operatorId, manager);
    const deposits = await this.depositService.findByLeaseId(leaseId, manager);

    const openBills = await this.findOpenBills(leaseId, manager);
    const unpaidBeforeAmount = addMoney(
      ...openBills
        .filter((bill) => bill.source !== BillSource.DEPOSIT)
        .map((bill) =>
          Math.max(0, subMoney(bill.totalAmount, bill.paidAmount)),
        ),
    );
    const deductibleBills = openBills.filter(
      (bill) =>
        bill.source !== BillSource.DEPOSIT && bill.status === BillStatus.UNPAID,
    );

    const { deductTransactions, deductedAmount } =
      await this.allocateDeductions(deposits, deductibleBills, input, manager);
    const { refundTransactions, refundedAmount } =
      await this.refundRemainingDeposits(leaseId, input, manager);
    const { settlementBillIds, outstandingAmount } =
      await this.markSettlementBills(leaseId, manager);
    await this.publishSettledEvents(
      leaseId,
      [...deductTransactions, ...refundTransactions],
      manager,
    );

    return {
      deposits: await this.depositService.findByLeaseId(leaseId, manager),
      deductTransactions,
      refundTransactions,
      unpaidBeforeAmount,
      deductedAmount,
      refundedAmount,
      outstandingAmount,
      settlementBillIds,
    };
  }

  /** 押金入账前先按账单实收同步 CHARGE 流水（未分发状态的押金才同步） */
  private async syncDepositsFromBills(
    leaseId: string,
    operatorId: string,
    manager: EntityManager,
  ): Promise<void> {
    const deposits = await this.depositService.findByLeaseId(leaseId, manager);
    for (const deposit of deposits) {
      if (!UNDISTRIBUTED_DEPOSIT_STATUSES.includes(deposit.status)) continue;
      await this.depositService.syncChargeFromBill(
        deposit.id,
        deposit.paidAmount,
        manager,
        operatorId,
      );
    }
  }

  /** 查询未结清账单（剔除已作废/已结清/已核销，按账期从旧到新） */
  private findOpenBills(leaseId: string, manager: EntityManager) {
    return this.bills(manager).find({
      where: {
        leaseId,
        status: Not(
          In([BillStatus.VOID, BillStatus.PAID, BillStatus.WRITTEN_OFF]),
        ),
      },
      order: { billingDate: 'ASC' },
    });
  }

  /**
   * 押金抵扣：从旧账单起逐单用可用押金填满，每笔抵扣生成一条
   * DEPOSIT_DEDUCT 收款并联动押金 DEDUCT 流水。
   */
  private async allocateDeductions(
    deposits: Deposit[],
    deductibleBills: Bill[],
    input: SettleDepositInput,
    manager: EntityManager,
  ): Promise<{
    deductTransactions: DepositTransaction[];
    deductedAmount: number;
  }> {
    const availableByDeposit = new Map<string, number>(
      deposits.map((deposit) => [deposit.id, depositAvailable(deposit)]),
    );
    const deductTransactions: DepositTransaction[] = [];
    let deductedAmount = 0;
    for (const bill of deductibleBills) {
      let billRemaining = subMoney(bill.totalAmount, bill.paidAmount);
      while (billRemaining > 0) {
        const deposit = deposits.find(
          (item) => (availableByDeposit.get(item.id) ?? 0) > 0,
        );
        if (!deposit) break;
        const apply = roundMoney(
          Math.min(availableByDeposit.get(deposit.id) ?? 0, billRemaining),
        );
        const payment = await this.payments(manager).save(
          this.payments(manager).create({
            billId: bill.id,
            recordedById: input.operatorId,
            amount: apply,
            discountAmount: 0,
            method: PaymentMethod.DEPOSIT_DEDUCT,
            paidAt: new Date(),
            note: input.note ?? '押金抵扣',
          }),
        );
        await this.paymentsService.refreshBillTotals(bill.id, manager);
        const transaction = await this.depositService.recordTransaction(
          {
            depositId: deposit.id,
            type: DepositTransactionType.DEDUCT,
            amount: apply,
            method: PaymentMethod.DEPOSIT_DEDUCT,
            paymentId: payment.id,
            operatorId: input.operatorId,
            note: input.note ?? '押金抵扣未结账单',
          },
          manager,
        );
        deductTransactions.push(transaction);
        availableByDeposit.set(
          deposit.id,
          subMoney(availableByDeposit.get(deposit.id) ?? 0, apply),
        );
        billRemaining = subMoney(billRemaining, apply);
        deductedAmount = addMoney(deductedAmount, apply);
      }
    }
    return { deductTransactions, deductedAmount };
  }

  /** 退还全部仍有可用余额的押金（重查以纳入抵扣后的最新余额） */
  private async refundRemainingDeposits(
    leaseId: string,
    input: SettleDepositInput,
    manager: EntityManager,
  ): Promise<{
    refundTransactions: DepositTransaction[];
    refundedAmount: number;
  }> {
    const refundTransactions: DepositTransaction[] = [];
    let refundedAmount = 0;
    const refreshedDeposits = await this.depositService.findByLeaseId(
      leaseId,
      manager,
    );
    for (const deposit of refreshedDeposits) {
      const available = depositAvailable(deposit);
      if (available <= 0) continue;
      const transaction = await this.depositService.recordTransaction(
        {
          depositId: deposit.id,
          type: DepositTransactionType.REFUND,
          amount: available,
          method: input.refundMethod ?? PaymentMethod.BANK_TRANSFER,
          operatorId: input.operatorId,
          note: input.note ?? '退租清算：退还租客',
        },
        manager,
      );
      refundTransactions.push(transaction);
      refundedAmount = addMoney(refundedAmount, available);
    }
    return { refundTransactions, refundedAmount };
  }

  /** 抵扣后仍有尾差的账单改标 SETTLEMENT（快照留痕），返回账单 id 与未结总额 */
  private async markSettlementBills(
    leaseId: string,
    manager: EntityManager,
  ): Promise<{ settlementBillIds: string[]; outstandingAmount: number }> {
    const settlementBillIds: string[] = [];
    let outstandingAmount = 0;
    for (const bill of await this.findOpenBills(leaseId, manager)) {
      const remaining = subMoney(bill.totalAmount, bill.paidAmount);
      if (remaining <= 0) continue;
      if (bill.source !== BillSource.SETTLEMENT) {
        await this.bills(manager).update(bill.id, {
          source: BillSource.SETTLEMENT,
        });
      }
      settlementBillIds.push(bill.id);
      outstandingAmount = addMoney(outstandingAmount, remaining);
    }
    return { settlementBillIds, outstandingAmount };
  }

  /** 押金清算完成事件：本次实际发生扣款/退还的押金各发一条（同事务，ADR-002） */
  private async publishSettledEvents(
    leaseId: string,
    transactions: DepositTransaction[],
    manager: EntityManager,
  ): Promise<void> {
    const settledDepositIds = new Set(
      transactions.map((transaction) => transaction.depositId),
    );
    for (const depositId of settledDepositIds) {
      await this.outbox.record(
        {
          eventType: DomainEventType.DepositSettled,
          aggregateType: AggregateType.Deposit,
          aggregateId: depositId,
          payload: { depositId, leaseId },
        },
        manager,
      );
    }
  }
}
